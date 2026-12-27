// WebSocket connection with automatic reconnect + session resume.
import { WS_PATH } from '@wizard/shared-types';
import type { ClientMessage, ServerMessage } from '@wizard/shared-types';
import { desktop, storage, tabStorage } from './platform.ts';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting';

const SESSION_KEY = 'wizard.session';
const NAME_KEY = 'wizard.name';

export type StoredSession = { token: string; code: string };

// Every tab keeps its own seat (D-129). The browser remembers the last one of all tabs, for a tab that is new.
const read = (from: { get(key: string): string | null }): StoredSession | null => {
  try {
    const s = JSON.parse(from.get(SESSION_KEY) ?? 'null') as Partial<StoredSession> | null;
    // Without both there is no way back, and nobody waits for one.
    return s && typeof s.token === 'string' && s.token && typeof s.code === 'string' ? { token: s.token, code: s.code } : null;
  } catch {
    return null;
  }
};
export const loadSession = (): StoredSession | null => read(tabStorage) ?? read(storage);
export function saveSession(s: StoredSession | null): void {
  if (s) {
    // Coming back to it after a lost line or a reload doesn't make it the last one again.
    if (read(tabStorage)?.token !== s.token || !read(storage)) storage.set(SESSION_KEY, JSON.stringify(s));
    tabStorage.set(SESSION_KEY, JSON.stringify(s));
    return;
  }
  // The seat of another tab stays.
  const mine = loadSession();
  tabStorage.remove(SESSION_KEY);
  if (read(storage)?.token === mine?.token) storage.remove(SESSION_KEY);
}
/** The room in the address of the page, so that a reload or a shared address leads to it. The program has no address. */
export const roomFromUrl = (): string => new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
/** The address invites to another room than the one with your seat: you choose, and nobody sits down by themselves (D-142). */
export function seatElsewhere(): StoredSession | null {
  const [seat, room] = [loadSession(), roomFromUrl()];
  return seat && /^[A-Z0-9]{4}$/.test(room) && room !== seat.code ? seat : null;
}
export const loadName = (): string => storage.get(NAME_KEY) ?? '';
export const saveName = (name: string): void => {
  storage.set(NAME_KEY, name);
  window.dispatchEvent(new Event(NAME_KEY));
};
/** It was changed in Settings, which lie over a page that shows it as well. */
export const onNameSaved = (then: (name: string) => void): (() => void) => {
  const tell = () => then(loadName());
  window.addEventListener(NAME_KEY, tell);
  return () => window.removeEventListener(NAME_KEY, tell);
};

// ---- which game server ---------------------------------------------------------------------------
/** A game server: its address, and the start of the links that lead friends to it. `own`: it runs in this program. */
export type GameServer = { origin: string; link: string; own: boolean };
const SERVER_KEY = 'jg-server';
/** The address the program knows from the start (set VITE_GAME_SERVER when you build it), if there is one. */
const HOME_SERVER = (import.meta.env?.VITE_GAME_SERVER as string | undefined)?.replace(/\/+$/, '') || null;

/** The table on this computer stays open while you do something else in the program. */
let ownTable: GameServer | null = null;
const remote = (origin: string): GameServer => ({ origin, link: `${origin}/`, own: false });
/** A page in a browser talks to the server it came from. The program: to the one used last, or to none yet. */
export function firstServer(): GameServer | null {
  if (!desktop) return { origin: location.origin, link: `${location.origin}${location.pathname}`, own: false };
  if (ownTable) return ownTable;
  // None, but a saved seat: the program was closed in the middle of a game at its own table. Opening the table again leads back to it.
  const last = storage.get(SERVER_KEY) ?? HOME_SERVER;
  return last ? remote(last) : null;
}
export function rememberServer(s: GameServer | null): void {
  if (!desktop) return;
  ownTable = s?.own ? s : null;
  if (s && !s.own) storage.set(SERVER_KEY, s.origin);
  else storage.remove(SERVER_KEY);
}
/** Reads what somebody was sent: a whole invite link, or only the address of a server ("192.168.1.20:3001" too). */
export function readLink(text: string): { server: GameServer; code: string } | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const local = /^(localhost|[\d.]+)(:|\/|$)/.test(t);
    const url = new URL(/^https?:\/\//i.test(t) ? t : `${local ? 'http' : 'https'}://${t}`);
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return { server: remote(url.origin), code: (url.searchParams.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) };
  } catch {
    return null;
  }
}

/** The server says something every 25 seconds. After this long without a word the line is dead, even if nobody has said so (as in Connection.cs). */
const SILENCE_MS = 75_000;
/** A free server that sleeps takes up to a minute to wake up. */
const PATIENCE_MS = 90_000;

export class GameConnection {
  private ws: WebSocket | null = null;
  /** What leads back to the seat of this tab. */
  private token: string | null = seatElsewhere() ? null : (loadSession()?.token ?? null);
  /** When something came last, or the try began. */
  private heardAt = 0;
  private retry = 0;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private readonly url: string;
  private onMessage: (msg: ServerMessage) => void;
  private onStatus: (s: ConnectionStatus) => void;

  constructor(origin: string, onMessage: (msg: ServerMessage) => void, onStatus: (s: ConnectionStatus) => void) {
    this.url = `${origin.replace(/^http/, 'ws')}${WS_PATH}`; // http → ws, https → wss
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.connect();
    // Asked by the clock on the wall, not by a timer of 75 seconds: that one stands still while a laptop sleeps.
    this.watch = setInterval(() => {
      const quiet = Date.now() - this.heardAt;
      if (this.ws?.readyState === WebSocket.OPEN ? quiet > SILENCE_MS : this.ws?.readyState === WebSocket.CONNECTING && quiet > PATIENCE_MS) this.lost();
    }, 5000);
    window.addEventListener('error', this.onError);
    window.addEventListener('unhandledrejection', this.onRejection);
  }

  private readonly watch: ReturnType<typeof setInterval>;

  // Error reporting (O02): uncaught errors go to the server log (the message only, no page data).
  private reported = 0;
  private report(message: string): void {
    if (this.reported++ < 5) this.send({ t: 'report', message: message.slice(0, 300) });
  }
  private onError = (e: ErrorEvent) => this.report(`${e.message} (${e.filename?.split('/').pop() ?? '?'}:${e.lineno})`);
  private onRejection = (e: PromiseRejectionEvent) => this.report(`unhandled: ${String((e.reason as Error)?.message ?? e.reason)}`);

  send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  /** The seat is given up: the next line doesn't lead back to it. */
  forget(): void {
    this.token = null;
  }

  close(): void {
    this.stopped = true;
    clearInterval(this.watch);
    window.removeEventListener('error', this.onError);
    window.removeEventListener('unhandledrejection', this.onRejection);
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
  }

  private connect(): void {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    this.heardAt = Date.now();
    this.onStatus(this.retry === 0 ? 'connecting' : 'reconnecting');

    ws.onopen = () => {
      this.retry = 0;
      this.heardAt = Date.now();
      this.onStatus('open');
      if (this.token) this.send({ t: 'resume', token: this.token });
    };
    ws.onmessage = (ev) => {
      this.heardAt = Date.now();
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return; // ignore malformed
      }
      // Keep-alive (B1): answer the server's ping, so free hosts that only count inbound
      // messages (Render) see an open game as activity and don't put the server to sleep.
      if (msg.t === 'ping') this.send({ t: 'pong' });
      if (msg.t === 'joined') this.token = msg.token;
      if (msg.t === 'left') this.token = null;
      this.onMessage(msg);
    };
    ws.onclose = () => this.lost();
  }

  private lost(): void {
    if (this.stopped) return;
    const ws = this.ws;
    if (ws) {
      // A dead line may take minutes to close: nobody waits for that, and nothing it still says counts.
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
    }
    this.ws = null;
    this.onStatus('reconnecting');
    const delay = Math.min(5000, 500 * 2 ** this.retry++);
    this.timer = setTimeout(() => this.connect(), delay);
  }
}
