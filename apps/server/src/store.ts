// What the server keeps on disk. Rooms (H01): every room is saved to one JSON file shortly after it changes, and loaded
// again when the server starts, so a restart or redeploy doesn't end the games in progress. That file holds secrets
// (game seeds, hands, session tokens): keep it on the server only. Ratings (R01) have a file of their own.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { RatedPlayer } from './ratings.ts';
import type { RoomSnapshot } from './rooms.ts';

type Log = ((msg: string) => void) | undefined;
const VERSION = 1;
type StoreFile = { version: number; savedAt: string; rooms: RoomSnapshot[] };

/** A backup or a virus scanner may have the file open while the server starts: that is not a damaged file, so wait for it, up to 5 s. */
function readPatiently(path: string): string {
  for (let i = 0; ; i++) {
    try {
      return readFileSync(path, 'utf8');
    } catch (e) {
      if (i >= 25 || !['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  }
}

/** The list saved under `key`, or none if there is no file yet. A broken file is set aside, not deleted. */
function loadList<T>(path: string, key: string, log: Log): T[] {
  if (!existsSync(path)) return [];
  try {
    const data = JSON.parse(readPatiently(path)) as Record<string, unknown>;
    if (data.version !== VERSION || !Array.isArray(data[key])) throw new Error(`unknown format (version ${String(data.version)})`);
    return data[key] as T[];
  } catch (e) {
    const aside = `${path}.bad-${Date.now()}`;
    renameSync(path, aside);
    log?.(`could not read saved ${key} (${(e as Error).message}); moved the file to ${aside}`);
    return [];
  }
}

/** Writes a temp file first, so a crash never leaves half a file. False: it didn't work (a virus scanner or a backup has the file open). */
function saveFile(path: string, data: object, what: string, log: Log): boolean {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.tmp`, JSON.stringify(data));
    renameSync(`${path}.tmp`, path);
    return true;
  } catch (e) {
    log?.(`could not save ${what}: ${(e as Error).message}`);
    return false;
  }
}

const isMatch = (h: RatedPlayer['history'][number] | null) => !!h && typeof h.match === 'string' && [h.at, h.place, h.of, h.rating, h.change].every(Number.isFinite);
const isRated = (p: RatedPlayer | null): p is RatedPlayer =>
  !!p && typeof p.id === 'string' && typeof p.name === 'string' && [p.rating, p.best, p.games, p.wins].every(Number.isFinite);

/** Everybody in the file who is whole. One damaged entry neither stops the server nor costs the others their ratings; the file as it was is kept. */
export function loadRatings(path: string, log?: Log): RatedPlayer[] {
  const all = loadList<RatedPlayer | null>(path, 'players', log);
  const good = all.filter(isRated).map((p) => ({ ...p, history: Array.isArray(p.history) ? p.history.filter(isMatch) : [] }));
  const matches = (ps: readonly (RatedPlayer | null)[]) => ps.map((p) => (Array.isArray(p?.history) ? p.history.length : -1)).join();
  if (matches(good) !== matches(all)) {
    const aside = `${path}.bad-${Date.now()}`;
    copyFileSync(path, aside);
    log?.(`damaged ratings: kept ${good.length} of ${all.length} players; the file as it was is ${aside}`);
  }
  return good;
}
/** At once: it happens once per match, and a rating must not get lost. False: it has to be tried again. */
export const saveRatings = (path: string, players: RatedPlayer[], log?: Log): boolean =>
  saveFile(path, { version: VERSION, savedAt: new Date().toISOString(), players }, 'ratings', log);

export class FileStore {
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The last try didn't work: another one, if nothing changes before. */
  private again: ReturnType<typeof setTimeout> | null = null;
  /** Supplies the rooms to save; set before the first change. */
  snapshot: () => RoomSnapshot[] = () => [];

  private readonly path: string;
  private readonly opts: { delayMs?: number; log?: (msg: string) => void };

  constructor(path: string, opts: { delayMs?: number; log?: (msg: string) => void } = {}) {
    this.path = path;
    this.opts = opts;
  }

  load(): RoomSnapshot[] {
    return loadList(this.path, 'rooms', this.opts.log);
  }

  /** Rooms that can't come back (FIX-13) go into a file of their own: the next save is without them. */
  setAside(rooms: RoomSnapshot[]): void {
    if (rooms.length === 0) return;
    const aside = `${this.path}.bad-${Date.now()}`;
    try {
      const data: StoreFile = { version: VERSION, savedAt: new Date().toISOString(), rooms };
      writeFileSync(aside, JSON.stringify(data));
      this.opts.log?.(`put ${rooms.length} damaged room(s) aside in ${aside}`);
      this.flush();
    } catch (e) {
      this.opts.log?.(`could not put ${rooms.length} damaged room(s) aside: ${(e as Error).message}`);
    }
  }

  /** When the last write ended, and how long it took. */
  private wrote = { at: -Infinity, ms: 0 };

  /**
   * Something changed: save it at once, so that a server that is killed loses next to nothing that people have seen (D-129). Many
   * changes in a row are written once: after a write comes a pause of 20 times as long as it took, at most `delayMs`.
   */
  changed(): void {
    if (this.timer) return;
    const pause = Math.min(this.opts.delayMs ?? 300, 20 * this.wrote.ms);
    this.timer = setTimeout(() => {
      const from = performance.now();
      const saved = this.flush();
      const at = performance.now();
      this.wrote = { at, ms: at - from };
      if (saved) return;
      // Another program had the file open, and the next change may be a long time coming.
      this.again = setTimeout(() => this.changed(), 1000);
      this.again.unref?.();
    }, Math.max(0, this.wrote.at + pause - performance.now()));
    this.timer.unref?.();
  }

  /** Write now (also used on shutdown). False: it didn't work. */
  flush(): boolean {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const failed = this.again !== null;
    if (this.again) clearTimeout(this.again);
    this.again = null;
    const data: StoreFile = { version: VERSION, savedAt: new Date().toISOString(), rooms: this.snapshot() };
    return saveFile(this.path, data, 'rooms', failed ? undefined : this.opts.log); // said once, not every second
  }
}
