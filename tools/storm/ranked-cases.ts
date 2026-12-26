// Single moments of ranked play that a storm hits only by luck (TEST-28), each against a server of its own on this computer:
// a stop just before and after the ratings are saved, a ratings file that is damaged, half or locked, a line that comes and
// goes, a crowd in the search. Every case says what it saw.
//
//   node tools/storm/ranked-cases.ts [part of a name] [port=8010]
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { Ledger, Line, Server, WARP, finishOf, pause, random } from './ranked.ts';

type Any = Record<string, any>;
const [WANT = '', PORT = '8010'] = process.argv.slice(2);
let port = Number(PORT);
const rnd = random(7);
const cases: [string, (s: Server, ok: (what: string, is: boolean, more?: unknown) => void) => Promise<void>][] = [];
const add = (name: string, fn: (typeof cases)[number][1]) => cases.push([name, fn]);

async function crowd(s: Server, n: number, name = (i: number) => `P${i}`): Promise<Line[]> {
  const ls = Array.from({ length: n }, (_, i) => new Line(s.port, name(i)));
  await Promise.all(ls.map((l) => l.connect()));
  return ls;
}
async function table(s: Server, n: number): Promise<Line[]> {
  const ls = await crowd(s, n);
  ls.forEach((l) => l.find());
  await Promise.all(ls.map((l) => l.until(() => l.view !== null, 130_000)));
  return ls;
}
const resume = async (l: Line) => {
  l.view = l.room = null;
  await l.connect();
  l.send({ t: 'resume', token: l.token });
  await l.until(() => l.view !== null);
};
/** The match ends after its first round, with these points on top. */
async function shorten(s: Server, ls: Line[], points: number[]): Promise<void> {
  await pause(2000);
  await s.kill();
  const saved = JSON.parse(readFileSync(s.rooms, 'utf8'));
  for (const r of saved.rooms) {
    r.game.config.rounds = 1;
    ls.forEach((l, i) => { if (l.me in r.game.scores) r.game.scores[l.me] = points[i] ?? 0; });
  }
  writeFileSync(s.rooms, JSON.stringify(saved));
  await s.start();
  await Promise.all(ls.map(resume));
}
/** Those who are there play on until `end`. */
async function play(ls: Line[], end: () => boolean, ms = 300_000): Promise<boolean> {
  const until = performance.now() * WARP + ms;
  while (!end() && performance.now() * WARP < until) {
    const l = ls.find((x) => x.open && x.myTurn);
    if (!l) { await pause(300); continue; }
    const at = l.game!.step;
    l.move(rnd);
    await l.until(() => l.game?.step !== at || !l.open, 3000);
  }
  return end();
}
const results = (l: Line): Any[] | null => l.room?.ranked?.results ?? null;
const settled = (l: Line) => () => !!results(l);

for (const how of ['kill-before', 'kill-after']) {
  add(`${how}: the server stops ${how === 'kill-before' ? 'just before' : 'right after'} the ratings are saved, and somebody has left`, async (s, ok) => {
    const ls = await table(s, 3);
    await shorten(s, ls, [500, 300, 100]); // the one who leaves has by far the most points
    const [gone, ...rest] = ls as [Line, Line, Line];
    gone.send({ t: 'leave' });
    writeFileSync(s.flag, how);
    let dead = false;
    void s.gone().then(() => (dead = true));
    await play(rest, () => dead);
    ok('the server has stopped at that moment', dead);
    rmSync(s.flag);
    await s.kill();
    await s.start();
    await Promise.all(rest.map(resume));
    const l = rest[0];
    await l.until(settled(l));
    const mine = results(l)!.find((r) => r.playerId === gone.me)!;
    ok('whoever left is last', mine.absent && mine.place === 3, results(l));
    const ledger = new Ledger();
    const keys = new Map(ls.map((x) => [x.me, x.key]));
    // `gone.me` stays from before.
    ledger.settle('m', finishOf(l, keys, new Set([gone.me])), l.view!.duel?.winner ?? null, results(l));
    for (const x of ls) { await x.connect(); ledger.compare(x.name, x.key, (await x.rank())!.me); }
    ok('the ratings are as expected, once', ledger.faults.length === 0, ledger.faults);
  });
}

add('locked: the ratings cannot be saved for a while, then the server is restarted', async (s, ok) => {
  const ls = await table(s, 3);
  await shorten(s, ls, [500, 300, 100]);
  writeFileSync(s.flag, 'locked');
  ok('the match ended', await play(ls, settled(ls[0]!)));
  const told = results(ls[0]!)!.find((r) => r.playerId === ls[0]!.me)!.after;
  await pause(3000);
  rmSync(s.flag);
  await pause(25_000);
  await s.kill();
  await s.start();
  await ls[0]!.connect();
  const now = (await ls[0]!.rank())!.me;
  ok('the rating that everybody saw is still there', now.rating === told && now.games === 1, { told, now });
});

const damaged: [string, (good: string) => string][] = [
  ['half', (g) => g.slice(0, g.length / 2)],
  ['empty', () => ''],
  ['zeros', (g) => '\0'.repeat(g.length)],
  ['one row null', (g) => { const d = JSON.parse(g); d.players.unshift(null); return JSON.stringify(d); }],
  ['one rating missing', (g) => { const d = JSON.parse(g); delete d.players[0].rating; return JSON.stringify(d); }],
  ['one rating as text', (g) => { const d = JSON.parse(g); d.players[0].rating = 'many'; return JSON.stringify(d); }],
  ['one history missing', (g) => { const d = JSON.parse(g); delete d.players[0].history; return JSON.stringify(d); }],
];
for (const [name, damage] of damaged) {
  add(`damaged file, ${name}: the server starts, the others keep their ratings, nothing is thrown away`, async (s, ok) => {
    const ls = await table(s, 3);
    await shorten(s, ls, [500, 300, 100]);
    await play(ls, settled(ls[0]!));
    const after = new Map(results(ls[0]!)!.map((r) => [r.playerId, r.after]));
    const good = readFileSync(s.ratings, 'utf8');
    await s.kill();
    const bad = damage(good);
    writeFileSync(s.ratings, bad);
    let started = true;
    await s.start().catch(() => (started = false));
    ok('the server starts', started, started ? undefined : s.log.slice(-600));
    if (!started) return;
    const whole = name.startsWith('one');
    const now = await Promise.all(ls.map(async (l) => { await l.connect(); return (await l.rank())?.me; }));
    ok('everybody gets an answer with a number', now.every((m) => Number.isFinite(m?.rating)), now.map((m) => m?.rating ?? null));
    if (whole) ok('at least two of three have their rating', ls.filter((l, i) => now[i]?.rating === after.get(l.me) && now[i]?.games === 1).length >= 2, now.map((m) => m && [m.rating, m.games]));
    const kept = readdirSync(s.dir).filter((f) => f.startsWith('ratings.json.bad'));
    ok('the damaged file is kept beside it', kept.some((f) => readFileSync(`${s.dir}/${f}`, 'utf8') === bad), readdirSync(s.dir));
    const again = await crowd(s, 3);
    again.forEach((l) => l.find());
    ok('there are new matches', (await Promise.all(again.map((l) => l.until(() => l.view !== null, 60_000)))).every(Boolean));
  });
}

add('held by another program while the server starts (Windows)', async (s, ok) => {
  if (process.platform !== 'win32') return;
  const ls = await table(s, 3);
  await shorten(s, ls, [500, 300, 100]);
  await play(ls, settled(ls[0]!));
  const told = results(ls[0]!)!.find((r) => r.playerId === ls[0]!.me)!.after;
  await s.kill();
  const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${s.ratings}','Open','Read','${process.env.SHARE ?? 'None'}'); 'held'; Start-Sleep -Seconds 4; $f.Close()`], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((r) => holder.stdout.once('data', () => r()));
  let started = true;
  await s.start().catch(() => (started = false));
  const first = s.log.split('\n').filter((l) => /ratings|EBUSY|EPERM/.test(l)).slice(0, 3);
  await new Promise((r) => (holder.exitCode === null ? holder.once('exit', r) : r(0)));
  if (!started) { await s.kill(); await s.start(); }
  await ls[0]!.connect();
  const now = (await ls[0]!.rank())!.me;
  ok('the ratings are there as soon as the file is free', now.rating === told, { startedWhileHeld: started, told, now: now.rating, first });
});

add('a line that comes and goes: one player reloads again and again in their own turn', async (s, ok) => {
  const ls = await table(s, 3);
  const slow = (await (async () => { await ls[0]!.until(() => ls.some((l) => l.myTurn)); return ls.find((l) => l.myTurn)!; })());
  const other = ls.find((l) => l !== slow)!;
  const step = other.game!.step;
  const from = performance.now() * WARP;
  const took = () => performance.now() * WARP - from;
  while (other.game!.step === step && took() < 400_000) { slow.cut(); await pause(1000); await resume(slow); await pause(8000); }
  ok('the others wait no longer than 75 s for one turn', took() < 75_000, `${Math.round(took() / 1000)} s`);
});
add('the same with the seat given up and taken back (leave, Back to your match)', async (s, ok) => {
  const ls = await table(s, 3);
  await ls[0]!.until(() => ls.some((l) => l.myTurn));
  const slow = ls.find((l) => l.myTurn)!;
  const other = ls.find((l) => l !== slow)!;
  const step = other.game!.step;
  const from = performance.now() * WARP;
  const took = () => performance.now() * WARP - from;
  while (other.game!.step === step && took() < 400_000) { slow.send({ t: 'leave' }); await slow.until(() => !slow.token); await pause(5000); slow.find(); await slow.until(() => slow.view !== null); await pause(5000); }
  ok('the others wait no longer than 75 s for one turn', took() < 75_000, `${Math.round(took() / 1000)} s`);
});

add('the search: 1 to 40 at once all get a table, in time', async (s, ok) => {
  const seen: string[] = [];
  let bad = 0;
  for (const n of [1, 2, 3, 4, 5, 6, 7, 9, 11, 17, 23, 40]) {
    const ls = await crowd(s, n);
    const from = performance.now() * WARP;
    ls.forEach((l) => l.find());
    const took = await Promise.all(ls.map(async (l) => ((await l.until(() => l.view !== null, 200_000)) ? performance.now() * WARP - from : Infinity)));
    const max = Math.max(...took);
    if (max > 124_000 || (n >= 3 && n % 4 === 0 && max > 3000)) bad += 1;
    const tables = new Map<string, Line[]>();
    for (const l of ls) tables.set(l.code, [...(tables.get(l.code) ?? []), l]);
    for (const t of tables.values()) if (new Set(t.map((l) => l.me)).size !== t.length || new Set(t[0]!.room!.players.map((p: Any) => p.name)).size !== t[0]!.room!.players.length) bad += 1;
    seen.push(`${n}: ${[...tables.values()].map((t) => `${t.length}${t[0]!.room!.players.some((p: Any) => p.bot) ? '+bots' : ''}`).join(' ')}, ${Math.round(max / 1000)} s`);
    ls.forEach((l) => l.send({ t: 'leave' }));
    await pause(500);
    ls.forEach((l) => l.cut());
  }
  ok('everybody within two minutes', bad === 0, seen);
});

add('the search with a line that is lost every 100 s, alone', async (s, ok) => {
  const [l] = (await crowd(s, 1)) as [Line];
  const from = performance.now() * WARP;
  l.find();
  for (let i = 0; i < 6 && !l.view; i++) { await l.until(() => l.view !== null, 100_000); if (l.view) break; l.cut(); await pause(1000); await l.connect(); l.find(); }
  const took = Math.round((performance.now() * WARP - from) / 1000);
  ok('a table within three minutes', !!l.view && took < 180, `${took} s, table: ${!!l.view}`);
});
add('the search and a server that is restarted: whoever looks again gets a table', async (s, ok) => {
  const ls = await crowd(s, 2);
  ls.forEach((l) => l.find());
  await pause(60_000);
  await s.kill('SIGKILL');
  await s.start();
  await Promise.all(ls.map(async (l) => { await l.connect(); l.find(); }));
  const from = performance.now() * WARP;
  const got = await Promise.all(ls.map((l) => l.until(() => l.view !== null, 200_000)));
  ok('both have a table', got.every(Boolean), `${Math.round((performance.now() * WARP - from) / 1000)} s after the restart`);
});
add('the search: join and leave 30 times in a row, then once more', async (s, ok) => {
  const ls = await crowd(s, 3);
  for (let i = 0; i < 30; i++) { ls[0]!.find(); ls[0]!.send({ t: 'unqueue' }); }
  await pause(500);
  ok('not in the search any more', ls[0]!.queue === null);
  ls.forEach((l) => l.find());
  ok('a table for three', (await Promise.all(ls.map((l) => l.until(() => l.view !== null, 20_000)))).every(Boolean));
});
add('two tabs of one browser: the newer one waits, and both sit in one seat', async (s, ok) => {
  const ls = await crowd(s, 3);
  const twin = new Line(s.port, 'P0', ls[0]!.key);
  await twin.connect();
  ls[0]!.find(); await ls[0]!.until(() => ls[0]!.queue !== null);
  twin.find(); await twin.until(() => twin.queue !== null);
  ok('the older one is told', ls[0]!.queue === null);
  ls[1]!.find(); ls[2]!.find();
  await twin.until(() => twin.view !== null, 30_000);
  ls[0]!.find();
  await ls[0]!.until(() => ls[0]!.view !== null);
  ok('the same seat', ls[0]!.me === twin.me && twin.room!.players.length === 3);
});

let failed = 0;
for (const [name, fn] of cases.filter(([n]) => n.includes(WANT))) {
  const s = new Server(port++);
  const lines: string[] = [];
  let good = true;
  try {
    await s.start();
    await fn(s, (what, is, more) => { good &&= is; lines.push(`   ${is ? 'yes' : 'NO '} ${what}${more === undefined ? '' : `: ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); });
  } catch (e) {
    good = false;
    lines.push(`   ${(e as Error).stack}`);
  }
  await s.kill();
  if (!good) failed += 1;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${name}\n${lines.join('\n')}`);
}
process.exit(failed ? 1 : 0);
