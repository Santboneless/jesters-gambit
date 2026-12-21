// WebSocket connection with automatic reconnect + session resume.
import { WS_PATH } from '@wizard/shared-types';
import type { ClientMessage, ServerMessage } from '@wizard/shared-types';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting';

const SESSION_KEY = 'wizard.session';
const NAME_KEY = 'wizard.name';

export type StoredSession = { token: string; code: string };

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}
export function saveSession(s: StoredSession | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable: refresh will just lose the session */
  }
}
export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* ignore */
  }
}

export class GameConnection {
  private ws: WebSocket | null = null;
  private retry = 0;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private onMessage: (msg: ServerMessage) => void;
  private onStatus: (s: ConnectionStatus) => void;

  constructor(onMessage: (msg: ServerMessage) => void, onStatus: (s: ConnectionStatus) => void) {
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
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}${WS_PATH}`);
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
