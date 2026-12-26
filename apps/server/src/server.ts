// The game server as a part: `startServer` opens a table on a port. `index.ts` is the program for a host or a laptop
// (`npm start`); the desktop version (the `desktop` folder) opens one inside itself for friends on the same Wi-Fi (D-097).
import { appendFileSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { WS_PATH } from '@wizard/shared-types';
import type { ServerMessage } from '@wizard/shared-types';
import { RoomManager } from './rooms.ts';
import type { Client } from './rooms.ts';
import { RatingBook } from './ratings.ts';
import { FileStore, loadRatings, saveRatings } from './store.ts';

/** The server asks every line for a sign of life this often (a ping of the WebSocket itself, a few bytes). */
export const BEAT_MS = 5_000;
/** So many in a row without an answer, and the line is dead: after 15 to 20 s (D-142). */
export const BEATS_UNANSWERED = 3;
/** Every so many beats, 25 s, it also says a word that the page hears and answers. The page and the C# game wait three times as long for it. */
const BEATS_PER_WORD = 5;

/** What the files of the web app are. */
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json',
};

/** Null: an address that can't be read ("//"). Whoever sends one must not end the server for everybody (D-129). */
function pathOf(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? '/', 'http://x').pathname;
  } catch {
    return null;
  }
}

export type ServerOptions = {
  port: number;
  /** 127.0.0.1: only this computer (and a tunnel on it). 0.0.0.0: every device in the network. */
  host: string;
  /** The built web app. */
  webDist: string;
  /** Rooms are saved here and reloaded on start (H01). */
  roomsFile: string;
  /** Ranked play (R01): everyone's rating. Default: ratings.json next to the rooms. */
  ratingsFile?: string;
  /** How long somebody waits for a ranked match before bots fill the table. Default: RANKED_BOTS_AFTER_MS. */
  rankedBotsAfterMs?: number;
  /** How long a player who is there may take before the host can let a bot play for them. Default: IDLE_AFTER_MS. */
  idleAfterMs?: number;
  /** One JSON line per finished game, no names (X03); null: don't write any. */
  metricsFile: string | null;
  log?: (m: string) => void;
  /** Default: BEAT_MS. */
  beatMs?: number;
};
export type GameServer = {
  port: number;
  /** Saves the rooms, says goodbye and lets go of the port. */
  close(): Promise<void>;
};

/** Starts listening. Fails if the port is taken. */
export function startServer(options: ServerOptions): Promise<GameServer> {
  const log = options.log ?? (() => {});
  const webDist = resolve(options.webDist);
  const store = new FileStore(options.roomsFile, { log });
  const ratingsFile = options.ratingsFile ?? join(dirname(options.roomsFile), 'ratings.json');
  const ratings = new RatingBook({ players: loadRatings(ratingsFile, log), save: () => saveBook() });
  /** Everybody has seen the new ratings: if the file can't be written just now, again every second until it can. */
  let unsaved: ReturnType<typeof setTimeout> | null = null;
  const saveBook = () => {
    const again = unsaved !== null;
    if (unsaved) clearTimeout(unsaved);
    unsaved = null;
    if (saveRatings(ratingsFile, ratings.all(), again ? undefined : log)) return;
    unsaved = setTimeout(saveBook, 1000);
    unsaved.unref();
  };
  /** A mistake in one room must not end the games of all the others: nobody else catches what a timer throws. */
  const guarded = (what: string, fn: () => void) => () => {
    try {
      fn();
    } catch (e) {
      log(`error in ${what}: ${(e as Error).stack ?? String(e)}`);
    }
  };
  const rooms = new RoomManager({
    log,
    schedule: (fn, ms) => {
      const t = setTimeout(guarded('a timer', fn), ms);
      return () => clearTimeout(t);
    },
    ratings,
    rankedBotsAfterMs: options.rankedBotsAfterMs,
    idleAfterMs: options.idleAfterMs,
    onChange: () => store.changed(),
    onGameOver: (record) => {
      // Before anybody sees the end: a game that ends twice can have two winners.
      store.flush();
      if (!options.metricsFile) return;
      try {
        mkdirSync(dirname(options.metricsFile), { recursive: true });
        appendFileSync(options.metricsFile, JSON.stringify(record) + '\n');
      } catch (e) {
        log(`could not write metrics: ${(e as Error).message}`);
      }
    },
  });
  store.snapshot = () => rooms.snapshot();
  store.setAside(rooms.restore(store.load()));

  // ---- static files -------------------------------------------------------------

  function serveStatic(req: IncomingMessage, res: ServerResponse): void {
    const asked = pathOf(req);
    if (asked === null) {
      res.writeHead(400).end();
      return;
    }
    if (asked === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.roomCount }));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(asked);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let path = normalize(join(webDist, decoded));
    if (!path.startsWith(webDist + sep) && path !== webDist) {
      res.writeHead(403).end();
      return;
    }
    if (!existsSync(path) || statSync(path).isDirectory()) {
      // Single-page app: unknown paths without an extension get index.html.
      path = extname(path) ? '' : join(webDist, 'index.html');
    }
    if (!path || !existsSync(path)) {
      if (!existsSync(join(webDist, 'index.html'))) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Web app not built yet. Run "npm run build:web" (or "npm run online") and reload.');
        return;
      }
      res.writeHead(404).end();
      return;
    }
    const isHtml = path.endsWith('.html');
    // Vite's /assets/ files have content hashes in their names and never change; other files (sounds) might.
    const hashed = path.startsWith(join(webDist, 'assets') + sep);
    res.writeHead(200, {
      'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
      'cache-control': isHtml ? 'no-cache' : hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(path).on('error', () => res.destroy()).pipe(res);
  }

  // ---- WebSocket ----------------------------------------------------------------

  const http = createServer(serveStatic);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  /** How many beats in a row each line has left unanswered. */
  const unanswered = new WeakMap<WebSocket, number>();

  http.on('upgrade', (req, socket, head) => {
    if (pathOf(req) !== WS_PATH) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    unanswered.set(ws, 0);
    const client: Client = {
      send(msg: ServerMessage) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    ws.on('pong', () => unanswered.set(ws, 0));
    ws.on('message', (data, isBinary) => {
      unanswered.set(ws, 0);
      if (isBinary) return;
      try {
        rooms.handle(client, data.toString());
      } catch (e) {
        log(`error handling message: ${(e as Error).stack ?? String(e)}`);
        client.send({ t: 'error', code: 'BAD_MESSAGE', message: 'server error' });
      }
    });
    ws.on('close', () => rooms.disconnect(client));
    ws.on('error', () => ws.terminate());
  });

  // Heartbeat: drop dead connections, and send a small message so tunnels keep the socket open.
  // Counted in beats, not by the clock: after a sleep of this computer nobody is thrown out.
  let beats = 0;
  const heartbeat = setInterval(() => {
    const word = ++beats % BEATS_PER_WORD === 0;
    for (const ws of wss.clients) {
      const silent = unanswered.get(ws) ?? 0;
      if (silent >= BEATS_UNANSWERED) {
        ws.terminate();
        continue;
      }
      unanswered.set(ws, silent + 1);
      ws.ping();
      if (word && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'ping' } satisfies ServerMessage));
    }
  }, options.beatMs ?? BEAT_MS);

  const sweeper = setInterval(guarded('the sweeper', () => rooms.sweep()), 10_000);

  const close = () => new Promise<void>((done) => {
    store.flush();
    if (unsaved) saveBook();
    if (unsaved) clearTimeout(unsaved);
    clearInterval(heartbeat);
    clearInterval(sweeper);
    for (const ws of wss.clients) ws.close(1001, 'server shutting down');
    http.close(() => done());
    setTimeout(done, 1000).unref();
  });

  return new Promise((ready, failed) => {
    http.once('error', (e) => {
      clearInterval(heartbeat);
      clearInterval(sweeper);
      failed(e);
    });
    http.listen(options.port, options.host, () => ready({ port: (http.address() as AddressInfo).port, close }));
  });
}
