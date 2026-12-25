// Game server: one port serves both the built web app and the WebSocket endpoint,
// so a single Cloudflare tunnel (or any host) exposes the whole game.
//
//   npm run online                                   # build web app + start server
//   cloudflared tunnel --url http://127.0.0.1:3001   # share the printed https link
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const PORT = Number(process.env.PORT ?? 3001);
// 127.0.0.1 keeps the game off your local network; the tunnel connects locally.
// Set HOST=0.0.0.0 to allow other devices on your Wi-Fi to connect directly.
const HOST = process.env.HOST ?? '127.0.0.1';
const WEB_DIST = resolve(process.env.WEB_DIST ?? fileURLToPath(new URL('../../web/dist/', import.meta.url)));
// Rooms are saved here and reloaded on start (H01). On a host, point it at a persistent volume.
const ROOMS_FILE = resolve(process.env.ROOMS_FILE ?? fileURLToPath(new URL('../data/rooms.json', import.meta.url)));
// Metrics (X03): one JSON line per finished game (no names), for playtest and balance analysis.
const METRICS_FILE = resolve(process.env.METRICS_FILE ?? join(dirname(ROOMS_FILE), 'metrics.jsonl'));
// Ranked play: the wait before bots fill the table, in ms (the browser tests make it short).
const RANKED_BOTS_AFTER_MS = Number(process.env.RANKED_BOTS_AFTER_MS) || undefined;
// The same for the wait before the host can let a bot play for somebody who doesn't move.
const IDLE_AFTER_MS = Number(process.env.IDLE_AFTER_MS) || undefined;

const server = await startServer({
  port: PORT, host: HOST, webDist: WEB_DIST, roomsFile: ROOMS_FILE, metricsFile: METRICS_FILE, rankedBotsAfterMs: RANKED_BOTS_AFTER_MS, idleAfterMs: IDLE_AFTER_MS,
  log: (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`),
});
const local = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
console.log(`\n  Jester's Gambit server running at ${local}`);
if (!existsSync(join(WEB_DIST, 'index.html'))) console.log('  (web app not built yet: run "npm run build:web")');
console.log(`\n  Share with friends:  cloudflared tunnel --url http://127.0.0.1:${PORT}\n`);

const shutdown = () => void server.close().then(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
