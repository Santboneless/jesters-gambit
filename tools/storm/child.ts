// The real server (server.ts) as a process of its own, for a storm: its clock can run faster, it can be asked how it stands
// (memory after tidying up), and it is stopped softly by a message or hard by killing the process. Started by sockets.ts.
import { appendFileSync } from 'node:fs';
import { insideOf } from './count.ts';
import { RoomManager } from '../../apps/server/src/rooms.ts';
import { watchRooms } from './oracle.ts';

const { PORT, STORM_DIR = '.', STORM_SPEED = '1', STORM_ORACLE = '1' } = process.env;
const speed = Number(STORM_SPEED);
const setIntervalReal = setInterval;
if (speed !== 1) {
  const [later, again, date, from] = [setTimeout, setInterval, Date.now(), performance.now()];
  Date.now = () => Math.round(date + (performance.now() - from) * speed);
  globalThis.setTimeout = ((f: () => void, ms = 0, ...a: unknown[]) => later(f, ms / speed, ...(a as []))) as unknown as typeof setTimeout;
  globalThis.setInterval = ((f: () => void, ms = 0, ...a: unknown[]) => again(f, ms / speed, ...(a as []))) as unknown as typeof setInterval;
}
const tell = (m: object) => { process.send?.(m); };
let mgr: RoomManager | null = null;
let timers = 0;
// Take hold of the rooms as they are opened. Everything else is the server as it is.
const real = RoomManager.prototype.restore;
RoomManager.prototype.restore = function (this: RoomManager, snaps) {
  mgr = this;
  const m = this as unknown as { schedule: (fn: () => void, ms: number) => () => void };
  const before = m.schedule;
  m.schedule = (fn, ms) => {
    let on = true;
    timers++;
    const done = () => { if (on) { on = false; timers--; } };
    const off = before(() => { done(); fn(); }, ms);
    return () => { done(); off(); };
  };
  if (STORM_ORACLE === '1') watchRooms(this, (kind, detail) => tell({ fault: [kind, detail] }));
  return real.call(this, snaps);
};

const { startServer } = await import('../../apps/server/src/server.ts');
const server = await startServer({
  port: Number(PORT), host: '127.0.0.1', webDist: process.env.WEB_DIST ?? STORM_DIR, roomsFile: `${STORM_DIR}/rooms.json`, metricsFile: `${STORM_DIR}/metrics.jsonl`,
  log: (m) => {
    appendFileSync(`${STORM_DIR}/server.log`, `${new Date(Date.now()).toISOString().slice(11, 22)} ${m}\n`);
    if (/^error |could not|damaged|failed/.test(m)) tell({ fault: ['the server reports a mistake', m] });
  },
});
process.on('uncaughtException', (e) => { tell({ fault: ['the server falls over', String(e.stack)] }); setTimeout(() => process.exit(1), 100); });
process.on('message', (m: { ask?: number; stop?: true }) => {
  if (m.stop) void server.close().then(() => process.exit(0));
  if (m.ask === undefined) return;
  for (let i = 0; i < 3; i++) (globalThis as { gc?: () => void }).gc?.();
  const { heapUsed, rss } = process.memoryUsage();
  tell({ ask: m.ask, inside: { ...insideOf(mgr!), timers, heap: Math.round(heapUsed / 1e4) / 100, rss: Math.round(rss / 1e4) / 100 } });
});
process.on('disconnect', () => process.exit(0)); // the storm is gone
// A computer with too much to do: whoever measures times has to know.
let last = performance.now();
setIntervalReal(() => { const t = performance.now(); if (t - last > 90) tell({ lag: t - last - 50 }); last = t; }, 50);
tell({ up: true });
