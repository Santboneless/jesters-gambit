// Jester's Gambit as a program of its own (D-097): one window with the same web app as online, read from the program's own
// files, so it needs no internet and no server. What a page in a browser can't do is here: the save file, full screen that
// Esc doesn't end, and a table for friends on the same Wi-Fi. docs/DESKTOP.md has the overview.
import { app, BrowserWindow, ipcMain, Menu, net, protocol, screen, session, shell } from 'electron';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SaveFile } from './save.ts';
import { Table } from './table.ts';

// ---- where things are ----------------------------------------------------------------------------
// One folder that never moves (Windows: %APPDATA%\JestersGambit). save.json in it is the player's; what the browser engine
// keeps for itself is in a folder of its own beside it.
const HOME = process.env.JG_HOME ?? join(app.getPath('appData'), 'JestersGambit');
app.setPath('userData', HOME);
app.setPath('sessionData', join(HOME, 'browser'));
mkdirSync(HOME, { recursive: true });
const WEB = app.isPackaged ? join(process.resourcesPath, 'web') : join(__dirname, '..', 'web');
const LOG = join(HOME, 'game.log');
const log = (m: string): void => {
  try {
    if (existsSync(LOG) && statSync(LOG).size > 500_000) renameSync(LOG, `${LOG}.old`);
    appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`);
  } catch { /* a full disk must not stop the game */ }
};

if (!app.requestSingleInstanceLock()) app.exit(0); // the window that is open comes to the front instead

app.commandLine.appendSwitch('disable-component-update'); // nothing goes over the internet that the player didn't ask for

const save = new SaveFile(join(HOME, 'save.json'), log);
const table = new Table(WEB, join(HOME, 'table'), log);

// ---- the page --------------------------------------------------------------------------------------
// The web app has an address of its own, jg://game/, which only reads from its folder.
const ADDRESS = 'jg://game/';
protocol.registerSchemesAsPrivileged([{ scheme: 'jg', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// Nothing from other websites. Only a game server may be somewhere else.
const RULES = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self' ws: wss: data: blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";

async function answer(request: Request): Promise<Response> {
  const path = normalize(join(WEB, decodeURIComponent(new URL(request.url).pathname)));
  if (path !== WEB && !path.startsWith(WEB + sep)) return new Response('', { status: 403 });
  const file = existsSync(path) && statSync(path).isFile() ? path : extname(path) ? null : join(WEB, 'index.html');
  if (!file) return new Response('', { status: 404 });
  const found = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers(found.headers);
  headers.set('content-security-policy', RULES);
  headers.set('x-content-type-options', 'nosniff');
  return new Response(found.body, { status: 200, headers });
}

// ---- the window ------------------------------------------------------------------------------------
type Place = { x?: number; y?: number; width: number; height: number; maximized: boolean; fullScreen: boolean };
const PLACE = join(HOME, 'window.json');
function lastPlace(): Place {
  const first: Place = { width: 1366, height: 800, maximized: true, fullScreen: false };
  try {
    const p = { ...first, ...(JSON.parse(readFileSync(PLACE, 'utf8')) as Place) };
    // A screen that isn't there any more: in the middle of the one that is.
    const seen = screen.getAllDisplays().some(({ workArea: a }) => p.x !== undefined && p.y !== undefined && p.x < a.x + a.width - 80 && p.x + p.width > a.x + 80 && p.y >= a.y - 10 && p.y < a.y + a.height - 80);
    return seen ? p : { ...p, x: undefined, y: undefined };
  } catch {
    return first;
  }
}

let win: BrowserWindow | null = null;
function openWindow(): void {
  const p = lastPlace();
  const w = new BrowserWindow({
    x: p.x, y: p.y, width: p.width, height: p.height, minWidth: 800, minHeight: 560,
    title: "Jester's Gambit", backgroundColor: '#0d0a1f', show: false, fullscreen: p.fullScreen, autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon: join(WEB, '..', 'icon.png') } : {}),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win = w;
  if (p.maximized && !p.fullScreen) w.maximize();
  w.once('ready-to-show', () => w.show());
  w.on('page-title-updated', (e) => { if (!w.webContents.getTitle()) e.preventDefault(); });

  const tell = () => w.webContents.send('jg:full', w.isFullScreen());
  w.on('enter-full-screen', tell);
  w.on('leave-full-screen', tell);
  w.on('close', () => {
    const b = w.getNormalBounds();
    const now: Place = { ...b, maximized: w.isMaximized(), fullScreen: w.isFullScreen() };
    try { writeFileSync(PLACE, JSON.stringify(now)); } catch { /* next time in the usual place */ }
  });
  w.on('closed', () => { win = null; });

  const page = w.webContents;
  page.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return;
    if (key.key === 'F11' || (key.key === 'Enter' && key.alt)) {
      e.preventDefault();
      w.setFullScreen(!w.isFullScreen());
    }
    if (key.key === 'F12' && !app.isPackaged) page.toggleDevTools();
  });
  // Links open in the player's browser; this window never leaves the game.
  page.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // Cut, copy and paste with the right mouse button, for the invite link and names.
  page.on('context-menu', (_e, at) => {
    if (at.isEditable) Menu.buildFromTemplate([{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }]).popup({ window: w });
  });
  page.on('will-navigate', (e, url) => { if (!url.startsWith(ADDRESS)) e.preventDefault(); });
  page.on('console-message', (e) => { if (e.level === 'error') log(`page: ${e.message}`); });
  page.on('render-process-gone', (_e, why) => {
    log(`the page stopped: ${why.reason}`);
    if (why.reason !== 'clean-exit' && !w.isDestroyed()) w.reload();
  });
  void w.loadURL(ADDRESS);
}

// ---- what the page may ask for (preload.ts) --------------------------------------------------------
// Only our own window may ask, and it never leaves the game (will-navigate above).
const mine = (e: { sender: Electron.WebContents }) => !!win && e.sender === win.webContents;
ipcMain.on('jg:start', (e) => {
  e.returnValue = mine(e) ? { version: app.getVersion(), saved: save.entries, fullScreen: win?.isFullScreen() ?? false } : null;
});
ipcMain.on('jg:save', (e, key: unknown, value: unknown) => {
  if (mine(e) && typeof key === 'string' && key.length < 100 && (value === null || (typeof value === 'string' && value.length < 200_000))) save.set(key, value);
});
ipcMain.on('jg:full', (e, on: unknown) => { if (mine(e)) win?.setFullScreen(!!on); });
ipcMain.on('jg:quit', (e) => { if (mine(e)) app.quit(); });
ipcMain.handle('jg:open-table', (e) => (mine(e) ? table.open() : Promise.reject(new Error('not allowed'))));
ipcMain.handle('jg:close-table', (e) => (mine(e) ? table.close() : undefined));

// ---- start and end ---------------------------------------------------------------------------------
app.on('second-instance', () => {
  if (win?.isMinimized()) win.restore();
  win?.focus();
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', (e) => {
  // The windows are closed by now. The table says goodbye to the friends first, and keeps the rooms for next time.
  e.preventDefault();
  save.flush();
  void table.close().finally(() => setImmediate(() => app.exit(0)));
});
process.on('uncaughtException', (e) => log(`uncaught: ${e.stack ?? e.message}`));
process.on('unhandledRejection', (e) => log(`unhandled: ${String(e)}`));

void app.whenReady().then(() => {
  log(`version ${app.getVersion()} on ${process.platform} ${process.getSystemVersion()}`);
  Menu.setApplicationMenu(null);
  protocol.handle('jg', answer);
  const allowed = new Set(['clipboard-sanitized-write', 'fullscreen', 'local-network', 'local-network-access', 'loopback-network']);
  // The browser engine would fetch a dictionary for its spelling check. Nothing here is checked.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_page, what, reply) => {
    if (!allowed.has(what)) log(`refused: ${what}`);
    reply(allowed.has(what));
  });
  openWindow();
});
