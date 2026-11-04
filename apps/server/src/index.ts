// Game server: one port serves both the built web app and the WebSocket endpoint,
// so a single Cloudflare tunnel (or any host) exposes the whole game.
//
//   npm run online                                   # build web app + start server
//   cloudflared tunnel --url http://127.0.0.1:3001   # share the printed https link
import { appendFileSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { WS_PATH } from '@wizard/shared-types';
import type { ServerMessage } from '@wizard/shared-types';
import { RoomManager } from './rooms.ts';
import type { Client } from './rooms.ts';
import { FileStore } from './store.ts';

const PORT = Number(process.env.PORT ?? 3001);
// 127.0.0.1 keeps the game off your local network; the tunnel connects locally.
// Set HOST=0.0.0.0 to allow other devices on your Wi-Fi to connect directly.
const HOST = process.env.HOST ?? '127.0.0.1';
const WEB_DIST = resolve(process.env.WEB_DIST ?? fileURLToPath(new URL('../../web/dist/', import.meta.url)));
const HEARTBEAT_MS = 25_000;
// Rooms are saved here and reloaded on start (H01). On a host, point it at a persistent volume.
const ROOMS_FILE = resolve(process.env.ROOMS_FILE ?? fileURLToPath(new URL('../data/rooms.json', import.meta.url)));
// Metrics (X03): one JSON line per finished game (no names), for playtest and balance analysis.
const METRICS_FILE = resolve(process.env.METRICS_FILE ?? join(dirname(ROOMS_FILE), 'metrics.jsonl'));

const log = (m: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const store = new FileStore(ROOMS_FILE, { log });
const rooms = new RoomManager({
  log,
  onChange: () => store.changed(),
  onGameOver: (record) => {
    try {
      mkdirSync(dirname(METRICS_FILE), { recursive: true });
      appendFileSync(METRICS_FILE, JSON.stringify(record) + '\n');
    } catch (e) {
      log(`could not write metrics: ${(e as Error).message}`);
    }
  },
});
store.snapshot = () => rooms.snapshot();
rooms.restore(store.load());

// ---- static files -------------------------------------------------------------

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

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/health') {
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
    decoded = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  let path = normalize(join(WEB_DIST, decoded));
  if (!path.startsWith(WEB_DIST + sep) && path !== WEB_DIST) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(path) || statSync(path).isDirectory()) {
    // Single-page app: unknown paths without an extension get index.html.
    path = extname(path) ? '' : join(WEB_DIST, 'index.html');
  }
  if (!path || !existsSync(path)) {
    if (!existsSync(join(WEB_DIST, 'index.html'))) {
      res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Web app not built yet. Run "npm run build:web" (or "npm run online") and reload.');
      return;
    }
    res.writeHead(404).end();
    return;
  }
  const isHtml = path.endsWith('.html');
  // Vite's /assets/ files have content hashes in their names and never change; other files (sounds) might.
  const hashed = path.startsWith(join(WEB_DIST, 'assets') + sep);
  res.writeHead(200, {
    'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
    'cache-control': isHtml ? 'no-cache' : hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(path).pipe(res);
}

// ---- WebSocket ----------------------------------------------------------------

const http = createServer(serveStatic);
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
const alive = new WeakMap<WebSocket, boolean>();

http.on('upgrade', (req, socket, head) => {
  if (new URL(req.url ?? '/', 'http://x').pathname !== WS_PATH) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws: WebSocket) => {
  alive.set(ws, true);
  const client: Client = {
    send(msg: ServerMessage) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
  };
  ws.on('pong', () => alive.set(ws, true));
  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    try {
      rooms.handle(client, data.toString());
    } catch (e) {
      console.error('error handling message', e);
      client.send({ t: 'error', code: 'BAD_MESSAGE', message: 'server error' });
    }
  });
  ws.on('close', () => rooms.disconnect(client));
  ws.on('error', () => ws.terminate());
});

// Heartbeat: drop dead connections, and send a small message so tunnels keep the socket open.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (alive.get(ws) === false) {
      ws.terminate();
      continue;
    }
    alive.set(ws, false);
    ws.ping();
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'ping' } satisfies ServerMessage));
  }
}, HEARTBEAT_MS);

const sweeper = setInterval(() => rooms.sweep(), 10_000);

http.listen(PORT, HOST, () => {
  const local = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
  console.log(`\n  Jester's Gambit server running at ${local}`);
  if (!existsSync(join(WEB_DIST, 'index.html'))) console.log('  (web app not built yet: run "npm run build:web")');
  console.log(`\n  Share with friends:  cloudflared tunnel --url http://127.0.0.1:${PORT}\n`);
});

function shutdown(): void {
  store.flush();
  clearInterval(heartbeat);
  clearInterval(sweeper);
  for (const ws of wss.clients) ws.close(1001, 'server shutting down');
  http.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
