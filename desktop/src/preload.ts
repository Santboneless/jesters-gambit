// The bridge between the page and the program: exactly what apps/web/src/platform.ts describes, and nothing else.
import { contextBridge, ipcRenderer } from 'electron';

const start = ipcRenderer.sendSync('jg:start') as { version: string; saved: Record<string, string>; fullScreen: boolean };
let full = start.fullScreen;
const watchers = new Set<(on: boolean) => void>();
ipcRenderer.on('jg:full', (_e, on: boolean) => {
  full = on;
  for (const w of watchers) w(on);
});

contextBridge.exposeInMainWorld('jgDesktop', {
  version: start.version,
  saved: start.saved,
  save: (key: string, value: string | null) => ipcRenderer.send('jg:save', key, value),
  quit: () => ipcRenderer.send('jg:quit'),
  fullScreen: {
    now: () => full,
    set: (on: boolean) => ipcRenderer.send('jg:full', on),
    onChange: (cb: (on: boolean) => void) => {
      watchers.add(cb);
      return () => { watchers.delete(cb); };
    },
  },
  openTable: () => ipcRenderer.invoke('jg:open-table'),
  closeTable: () => ipcRenderer.invoke('jg:close-table'),
});
