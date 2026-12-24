// The save file: one small JSON file with everything a player would miss (progress, stars, lessons, name, sound, theme).
// The page asks for it once, at the start, and sends every change; it is written a moment later. One file in one fixed
// place is also what Steam's cloud can copy from computer to computer.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const VERSION = 1;
type File = { version: number; savedAt: string; entries: Record<string, string> };

function read(path: string): Record<string, string> {
  const data = JSON.parse(readFileSync(path, 'utf8')) as File;
  if (typeof data.version !== 'number' || data.version > VERSION || typeof data.entries !== 'object' || !data.entries) throw new Error('not a save file of this version');
  return Object.fromEntries(Object.entries(data.entries).filter(([, v]) => typeof v === 'string'));
}

export class SaveFile {
  readonly entries: Record<string, string>;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly path: string;
  private readonly log: (m: string) => void;

  constructor(path: string, log: (m: string) => void = () => {}) {
    this.path = path;
    this.log = log;
    this.entries = this.load();
  }

  /** The file; if it is damaged, last time's copy. The damaged one is set aside, not deleted. */
  private load(): Record<string, string> {
    if (existsSync(this.path)) {
      try {
        const entries = read(this.path);
        copyFileSync(this.path, `${this.path}.backup`);
        return entries;
      } catch (e) {
        const aside = `${this.path}.broken-${Date.now()}`;
        renameSync(this.path, aside);
        this.log(`the save file could not be read (${(e as Error).message}); it is now ${aside}`);
      }
    }
    try {
      return read(`${this.path}.backup`);
    } catch {
      return {};
    }
  }

  set(key: string, value: string | null): void {
    if (value === null) delete this.entries[key];
    else this.entries[key] = value;
    this.timer ??= setTimeout(() => this.flush(), 200);
  }

  /** Writes now, first into a second file: a crash in the middle leaves the old one whole. */
  flush(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      const data: File = { version: VERSION, savedAt: new Date().toISOString(), entries: this.entries };
      writeFileSync(`${this.path}.new`, JSON.stringify(data, null, 1));
      renameSync(`${this.path}.new`, this.path);
    } catch (e) {
      this.log(`could not save: ${(e as Error).message}`);
    }
  }
}
