// Where the game runs (D-097): in a browser tab, or as a program of its own (the `desktop` folder). Everything that differs
// between the two goes through this file: saves, full screen, quitting, and opening a table for friends. A Steam version
// would add its own things in the same place.

/** A table server running inside the program: the address for this window, and the links friends can use. */
export type OwnTable = { origin: string; links: string[] };

/** What the program offers the page (desktop/src/preload.ts). */
export type DesktopBridge = {
  version: string;
  /** Everything that was saved, as it was at the start. */
  saved: Record<string, string>;
  /** Writes one entry to the save file; null removes it. */
  save(key: string, value: string | null): void;
  quit(): void;
  fullScreen: { now(): boolean; set(on: boolean): void; onChange(cb: (on: boolean) => void): () => void };
  /** Opens a table on this computer (or says where the open one is). */
  openTable(): Promise<OwnTable>;
  closeTable(): Promise<void>;
};

export const desktop: DesktopBridge | null = typeof window === 'undefined' ? null : ((window as unknown as { jgDesktop?: DesktopBridge }).jgDesktop ?? null);

/** In the program: the save file, kept in memory. In a browser: the browser's storage (it can be missing, in a private window). */
const file = desktop && new Map(Object.entries(desktop.saved));
/** What the browser would not take (storage full or forbidden) lasts as long as the page, unless another tab writes something newer over `was`. */
const unsaved = new Map<string, { value: string; was: string | null }>();
const read = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
export const storage = {
  get(key: string): string | null {
    if (file) return file.get(key) ?? null;
    const there = read(key);
    const here = unsaved.get(key);
    return here && here.was === there ? here.value : there;
  },
  set(key: string, value: string): void {
    if (file) {
      if (file.get(key) === value) return;
      file.set(key, value);
      desktop!.save(key, value);
      return;
    }
    try {
      localStorage.setItem(key, value);
      unsaved.delete(key);
    } catch {
      unsaved.set(key, { value, was: read(key) });
    }
  },
  /** Is it really written down? If not, it is gone with the page. */
  keeps: (key: string): boolean => !unsaved.has(key),
  /** Has anything not been written down? Then the browser saves nothing here (or has no room left). */
  full: (): boolean => unsaved.size > 0,
  remove(key: string): void {
    if (file) {
      if (file.delete(key)) desktop!.save(key, null);
      return;
    }
    unsaved.delete(key);
    try { localStorage.removeItem(key); } catch { /* nothing was saved */ }
  },
};

/** The same for this tab alone: it is gone when the tab is closed, and a second tab has its own. */
export const tabStorage = {
  get(key: string): string | null { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string): void { try { sessionStorage.setItem(key, value); } catch { /* until the page is loaded again */ } },
  remove(key: string): void { try { sessionStorage.removeItem(key); } catch { /* nothing was saved */ } },
};

/** Full screen, asked of the program or of the browser. */
export const fullScreen = {
  possible: (): boolean => !!desktop || document.fullscreenEnabled,
  now: (): boolean => (desktop ? desktop.fullScreen.now() : !!document.fullscreenElement),
  set(on: boolean): void {
    if (desktop) return desktop.fullScreen.set(on);
    if (!on) return void document.exitFullscreen().catch(() => {});
    // Esc opens the game's Menu; to leave full screen it is held down (Chrome and Edge; elsewhere it leaves at once).
    const keyboard = (navigator as { keyboard?: { lock?(keys: string[]): Promise<void> } }).keyboard;
    document.documentElement.requestFullscreen().then(() => keyboard?.lock?.(['Escape'])).catch(() => {});
  },
  onChange(cb: () => void): () => void {
    if (desktop) return desktop.fullScreen.onChange(cb);
    document.addEventListener('fullscreenchange', cb);
    return () => document.removeEventListener('fullscreenchange', cb);
  },
};
