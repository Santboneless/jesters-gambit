// Sends the robot down the Road: README.md says how.
import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { DIFFICULTIES, ROAD_LEVELS } from '@wizard/game-engine';
import type { RoadLevel } from '@wizard/game-engine';
import { lengthOf } from '../../apps/web/src/road.ts';
import { startServer } from '../server.ts';
import { Walk } from './brain.ts';
import { Hands } from './hands.ts';
import type { Fault, Options } from './hands.ts';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k!, v.join('=') || 'yes']; }));
const [which = 'all', count = '1'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const levels: RoadLevel[] = which === 'all' ? [...DIFFICULTIES] : [which as RoadLevel];
if (levels.some((l) => !ROAD_LEVELS.includes(l))) throw new Error(`which road? ${ROAD_LEVELS.join(', ')} or all (the four that end)`);
/** What a run was like: also for the choice of runs that see everything. */
export type Record = { level: RoadLevel; seed: number; style: string; steps: number; bosses: number; whole: boolean; roads: number; met: Walk['met'] };
const recordOf = (w: Walk): Record => { const bosses = w.saved.last?.bosses ?? 0; return { level: w.level, seed: w.seed, style: w.style, steps: w.n, bosses, whole: bosses === lengthOf(w.level), roads: w.roads, met: w.met }; };

function dry(level: RoadLevel, seed: number): Walk {
  const w = new Walk(seed, level);
  while (!w.over) {
    if (w.n > 5000) throw new Error(`${level} ${seed} does not end`);
    const aside = w.aside();
    if (aside === 'reload' || aside === 'stop') w.cameBack();
    if (!w.over) w.do(w.next());
  }
  return w;
}
/** Runs that together see as much as possible: each time the one with the most that hasn't been seen yet. */
function pick(level: RoadLevel, n: number, from: number, seen: Map<string, number>): number[] {
  const all = Array.from({ length: Number(flags['of'] ?? 400) }, (_, i) => dry(level, from + i)).map((w) => {
    const r = recordOf(w);
    return { seed: r.seed, has: new Set([...r.met.bosses.map((b) => `${b.id} ${b.won ? 'beaten' : 'wins'}`), ...r.met.bosses.filter((b) => b.coin).map(() => 'a draw'), ...r.met.found, ...r.met.used, `${level} ${r.whole ? 'whole' : 'lost'}`, `${level} ${r.whole ? 'whole' : 'lost'} ${r.style}`]) };
  });
  return Array.from({ length: n }, () => {
    const worth = (r: (typeof all)[number]) => [...r.has].reduce((s, h) => s + 1 / (1 + (seen.get(h) ?? 0)) ** 3, 0);
    const best = all.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    all.splice(all.indexOf(best), 1);
    for (const h of best.has) seen.set(h, (seen.get(h) ?? 0) + 1);
    return best.seed;
  });
}

const first = Number(flags['seed'] ?? 1);
const seen = new Map<string, number>();
const jobs = levels.flatMap((level) => (flags['seeds'] ? flags['seeds'].split(',').map(Number) : flags['pick'] ? pick(level, Number(count), first, seen) : Array.from({ length: Number(count) }, (_, i) => first + i)).map((seed) => ({ level, seed })));
const WINDOWS = [[1366, 768], [1366, 625], [1920, 1080], [844, 390]] as const;
const records: Record[] = [];
const faults: Fault[] = [];
const asides: { [what: string]: number } = {};

if (flags['dry']) for (const { level, seed } of jobs) records.push(recordOf(dry(level, seed)));
else {
  const out = flags['out'];
  if (out) mkdirSync(out, { recursive: true });
  const server = flags['url'] ? null : await startServer(Number(process.env['E2E_PORT'] ?? 3199));
  const url = flags['url'] ?? server!.url;
  const todo = [...jobs];
  const one = async () => {
    const browser: Browser = await chromium.launch({ args: ['--mute-audio'], headless: !flags['show'] });
    for (let job = todo.shift(); job; job = todo.shift()) {
      const { level, seed } = job;
      const [width, height] = flags['window'] ? (flags['window'].split('x').map(Number) as [number, number]) : WINDOWS[seed % WINDOWS.length]!;
      const options: Options = { url, window: { width, height }, touch: height < 500, look: (flags['look'] as Options['look']) ?? (seed % 3 ? 'medieval' : 'clockwork'), say: (l) => console.log(l), motion: !!flags['motion'], ...(out ? { out } : {}), ...(flags['until'] ? { until: Number(flags['until']) } : {}), ...(flags['speed'] ? { speed: Number(flags['speed']) } : {}) };
      const hands = new Hands(new Walk(seed, level), options);
      const since = Date.now();
      try {
        await hands.open(browser);
        await hands.go();
      } catch (e) { console.log(`! ${level} ${seed}: ${(e as Error).stack}`); faults.push({ level, seed, step: hands.walk.n, what: 'the robot fell over', more: String(e), look: '', window: '', did: '' }); }
      if (flags['until'] && flags['show']) await new Promise(() => {}); // the page stays open to be looked at
      const r = recordOf(hands.walk);
      records.push(r);
      faults.push(...hands.faults);
      for (const [k, n] of Object.entries(hands.asides)) asides[k] = (asides[k] ?? 0) + n!;
      console.log(`${level} ${seed} (${r.style}, ${width}x${height}): ${r.bosses} of ${lengthOf(level)} bosses${r.whole ? ', the whole road' : ''}, ${r.steps} steps, ${Math.round((Date.now() - since) / 1000)} s, ${hands.faults.length} faults`);
      await hands.close();
    }
    await browser.close();
  };
  await Promise.all(Array.from({ length: Math.min(2, Number(flags['browsers'] ?? 2)) }, one));
  await server?.stop();
  if (out) writeFileSync(`${out}/report.json`, JSON.stringify({ records, faults, asides }, null, 1));
}

const tally = (all: string[]) => { const m = new Map<string, number>(); for (const x of all) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '); };
console.log(`\n${records.length} runs, ${records.reduce((n, r) => n + r.steps, 0)} steps`);
for (const level of levels) { const rs = records.filter((r) => r.level === level); console.log(`${level}: ${rs.filter((r) => r.whole).length} whole, bosses beaten ${rs.map((r) => `${r.bosses} (${r.seed})`).join(', ')}`); }
console.log(`Bosses met: ${tally(records.flatMap((r) => r.met.bosses.map((b) => b.id)))}`);
console.log(`Bosses who ended a run: ${tally(records.flatMap((r) => r.met.bosses.filter((b) => !b.won).map((b) => b.id)))}`);
console.log(`Draws: ${records.flatMap((r) => r.met.bosses.filter((b) => b.coin)).length}. Started over: ${records.filter((r) => r.roads > 1).length}`);
console.log(`Keepsakes taken: ${tally(records.flatMap((r) => r.met.found))}`);
console.log(`Used: ${tally(records.flatMap((r) => r.met.used))}`);
if (!flags['dry']) console.log(`On the way: ${Object.entries(asides).map(([k, n]) => `${k} ${n}`).join(', ')}\nFaults: ${faults.length}`);
process.exitCode = faults.length ? 1 : 0;
