// Durable rooms (H01): every room is saved to one JSON file shortly after it changes, and loaded
// again when the server starts, so a restart or redeploy doesn't end the games in progress.
// The file holds secrets (game seeds, hands, session tokens): keep it on the server only.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { RoomSnapshot } from './rooms.ts';

const VERSION = 1;
type StoreFile = { version: number; savedAt: string; rooms: RoomSnapshot[] };

export class FileStore {
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Supplies the rooms to save; set before the first change. */
  snapshot: () => RoomSnapshot[] = () => [];

  private readonly path: string;
  private readonly opts: { delayMs?: number; log?: (msg: string) => void };

  constructor(path: string, opts: { delayMs?: number; log?: (msg: string) => void } = {}) {
    this.path = path;
    this.opts = opts;
  }

  /** The saved rooms, or none if there is no file yet. A broken file is set aside, not deleted. */
  load(): RoomSnapshot[] {
    if (!existsSync(this.path)) return [];
    try {
      const data = JSON.parse(readFileSync(this.path, 'utf8')) as StoreFile;
      if (data.version !== VERSION || !Array.isArray(data.rooms)) throw new Error(`unknown format (version ${data.version})`);
      return data.rooms;
    } catch (e) {
      const aside = `${this.path}.bad-${Date.now()}`;
      renameSync(this.path, aside);
      this.opts.log?.(`could not read saved rooms (${(e as Error).message}); moved the file to ${aside}`);
      return [];
    }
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
      this.flush();
      const at = performance.now();
      this.wrote = { at, ms: at - from };
    }, Math.max(0, this.wrote.at + pause - performance.now()));
    this.timer.unref?.();
  }

  /** Write now (also used on shutdown). Writes a temp file first, so a crash never leaves half a file. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const data: StoreFile = { version: VERSION, savedAt: new Date().toISOString(), rooms: this.snapshot() };
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      writeFileSync(`${this.path}.tmp`, JSON.stringify(data));
      renameSync(`${this.path}.tmp`, this.path);
    } catch (e) {
      this.opts.log?.(`could not save rooms: ${(e as Error).message}`);
    }
  }
}
