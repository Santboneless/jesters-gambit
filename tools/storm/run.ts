// node tools/storm/run.ts [memory|sockets] [seed=1] [minutes=60] [speed=1] [restart=5]
//   memory   the rooms without a network: an hour in about a minute, the same every time
//   sockets  the real server in its own process (port STORM_PORT, or E2E_PORT, or 7500); `speed` 12: an hour in five minutes
// `minutes` and `restart` (0: never) are game time. Ends with 1 if anything was wrong.
import { memoryWorld } from './world.ts';
import type { World } from './world.ts';
import { Storm } from './storm.ts';

const [how = 'memory', ...rest] = process.argv.slice(2);
const arg = (name: string, or: number) => Number(rest.find((x) => x.startsWith(`${name}=`))?.split('=')[1] ?? or);
const seed = arg('seed', 1);
const minutes = arg('minutes', 60);
const restart = arg('restart', 5);
const quiet = rest.includes('quiet');
let storm: Storm;
const fault = (kind: string, detail: string) => storm.fault(kind, detail, 'server');
const log = process.env.STORM_LOG ? (m: string) => console.log(`${(world.now() / 1000).toFixed(1)} ${m}`) : undefined;
const world: World = how === 'memory' ? memoryWorld({ seed, fault, log }) : await (await import('./sockets.ts')).socketWorld({ seed, fault, log, speed: arg('speed', 12), port: Number(process.env.STORM_PORT ?? process.env.E2E_PORT ?? 7500) });
storm = new Storm(world, {
  seed, tables: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 4, 5].slice(0, arg('tables', 12)), ms: minutes * 60_000, restartEvery: restart * 60_000,
  wild: { every: arg('every', 20) * 1000, away: arg('away', 50) * 1000, sleep: arg('sleep', 0.02) },
  onFault: (f) => { if (!quiet) console.log(`! ${(f.at / 1000).toFixed(1)} s, table ${f.table}: ${f.kind}: ${f.detail}`); },
});
const started = performance.now();
const every = setInterval(() => void world.inside().then((i) => console.log(`${Math.round(world.now() / 60_000)} min ${JSON.stringify(i)}`)), 60_000);
await storm.run();
const full = await world.inside();
// Lobbies and games that nobody comes back to close after half an hour.
await world.run(world.now() + 31.5 * 60_000);
const empty = await world.inside();
clearInterval(every);
for (const k of ['rooms', 'tokens', 'lines', 'seated', 'queue', 'timers'] as const) if (empty[k] > 0) storm.fault('something is left when everybody is gone', `${k}: ${empty[k]}`);
await world.end();
console.log(JSON.stringify({ how, seed, minutes, realSeconds: Math.round((performance.now() - started) / 1000), atTheEnd: full, halfAnHourLater: empty, ...storm.report() }, null, 1));
process.exit(storm.kinds.size ? 1 : 0);
