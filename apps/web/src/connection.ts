// WebSocket connection with automatic reconnect + session resume.
import { WS_PATH } from '@wizard/shared-types';
import type { ClientMessage, ServerMessage } from '@wizard/shared-types';
import { desktop, storage } from './platform.ts';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting';

const SESSION_KEY = 'wizard.session';
const NAME_KEY = 'wizard.name';

export type StoredSession = { token: string; code: string };

export function loadSession(): StoredSession | null {
  try {
    const raw = storage.get(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}
export function saveSession(s: StoredSession | null): void {
  if (s) storage.set(SESSION_KEY, JSON.stringify(s));
  else storage.remove(SESSION_KEY);
}
export const loadName = (): string => storage.get(NAME_KEY) ?? '';
export const saveName = (name: string): void => storage.set(NAME_KEY, name);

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

export class GameConnection {
  private ws: WebSocket | null = null;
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
    window.addEventListener('error', this.onError);
    window.addEventListener('unhandledrejection', this.onRejection);
  }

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

  close(): void {
    this.stopped = true;
    window.removeEventListener('error', this.onError);
    window.removeEventListener('unhandledrejection', this.onRejection);
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
  }

  private connect(): void {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    this.onStatus(this.retry === 0 ? 'connecting' : 'reconnecting');

    ws.onopen = () => {
      this.retry = 0;
      this.onStatus('open');
      const session = loadSession();
      if (session) this.send({ t: 'resume', token: session.token });
    };
    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return; // ignore malformed
      }
      // Keep-alive (B1): answer the server's ping, so free hosts that only count inbound
      // messages (Render) see an open game as activity and don't put the server to sleep.
      if (msg.t === 'ping') this.send({ t: 'pong' });
      this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.stopped) return;
      this.onStatus('reconnecting');
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }
}
