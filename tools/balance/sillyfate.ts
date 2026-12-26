// Silly moves in Sealed Fate (TEST-30), found like those of the classic game (silly.ts): plain rules say what looks odd, and a
// judge that remembers every card and who could not follow says what it cost, in penalty points.
//
//   node tools/balance/sillyfate.ts run [games=2000] [players=3,4,5] [out.json] [shard/shards]
//   node tools/balance/sillyfate.ts sum out*.json
//   node tools/balance/sillyfate.ts show <players> <seed> <decision>
//
// `black`: wins a trick for certain that it has no seal for (a black seal, 3 points) though another card would have lost it.
// `white`: gives back a coloured seal (2 points if it stays) and keeps a white one (4), and that cost something.
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import {
  EXTREME_COLOURS, EXTREME_PENALTY, EXTREME_TRUMP, applyExtremeAction, chooseExtremeBotMove, createExtremeConfig, createExtremeGame, createRng, extremeCurrentPlayer, getExtremeView,
  roundSeed, sortHand, trickWinnerIndex, viewSealSources,
} from '@wizard/game-engine';
import type { Card, ExtremeBotMove, ExtremeState, ExtremeView, PlayedCard } from '@wizard/game-engine';
import { SUIT_NAMES, say } from './silly.ts';

const code = (c: Card) => (c.kind === 'number' ? EXTREME_COLOURS.indexOf(c.suit) * 16 + c.rank : 0);
const beats = (c: number, best: number) => (c >> 4 === best >> 4 ? c > best : c >> 4 === 0);
const winnerAt = (t: number[]) => { let a = 0; for (let i = 1; i < t.length; i++) if (beats(t[i]!, t[a]!)) a = i; return a; };

type World = { hands: number[][]; seals: number[][]; white: number[]; black: number[]; blackLeft: number; magician: number; trick: number[]; lead: number };
export type FateMoment = { s: ExtremeState; v: ExtremeView; id: string; move: ExtremeBotMove; ms: number; at: number; tricks: PlayedCard[][] };

export function walk(players: number, seed: number, visit: (m: FateMoment) => void, stop = Infinity): ExtremeState {
  let s = createExtremeGame({ players: Array.from({ length: players }, (_, i) => ({ id: `s${i}`, name: `S${i}` })), config: createExtremeConfig(players), seed });
  const rng = createRng(seed * 31 + 7);
  let tricks: PlayedCard[][] = [];
  for (let at = 0; s.phase !== 'gameOver'; ) {
    if (s.phase === 'roundOver') { const r = applyExtremeAction(s, { type: 'startNextRound' }); if (!r.ok) throw new Error(r.error.message); s = r.state; tricks = []; continue; }
    const id = extremeCurrentPlayer(s)!;
    const v = getExtremeView(s, id);
    const t = performance.now();
    const move = chooseExtremeBotMove(v, rng);
    const ms = performance.now() - t;
    const r = move && applyExtremeAction(s, { ...move, playerId: id });
    if (!move || !r || !r.ok) throw new Error(`ILLEGAL Sealed Fate ${players} seed ${seed} decision ${at}: ${JSON.stringify(move)} ${r && !r.ok ? r.error.message : ''}`);
    visit({ s, v, id, move, ms, at, tricks });
    if (at++ >= stop) break;
    if (move.type === 'play' && s.currentTrick.length === players - 1) tricks = [...tricks, [...s.currentTrick, { playerId: id, card: v.hand.find((c) => c.id === move.cardId)! }]];
    s = r.state;
  }
  return s;
}

export class FateJudge {
  private readonly v: ExtremeView;
  private readonly me: number;
  private readonly n: number;
  private readonly mine: number[];
  private readonly pool: number[] = [];
  private readonly voids: Set<number>[];
  private readonly rng: () => number;
  constructor(m: FateMoment, rng: () => number) {
    const v = (this.v = m.v);
    this.rng = rng;
    this.n = v.players.length;
    this.me = v.players.findIndex((p) => p.id === v.you);
    this.mine = v.hand.map(code);
    const out = new Set([...this.mine, ...[...m.tricks.flat(), ...v.currentTrick].map((p) => code(p.card))]);
    for (let c = 0; c < 5; c++) for (let r = 1; r <= v.config.maxRank; r++) if (!out.has(c * 16 + r)) this.pool.push(c * 16 + r);
    this.voids = v.players.map(() => new Set());
    for (const t of [...m.tricks, v.currentTrick]) for (const p of t.slice(1)) if (code(p.card) >> 4 !== code(t[0]!.card) >> 4) this.voids[v.players.findIndex((q) => q.id === p.playerId)]!.add(code(t[0]!.card) >> 4);
  }

  /** Every card that is out lies with somebody, so the hands must fit exactly: shuffled, then repaired by swapping. */
  deal(): number[][] {
    const { pool, rng } = this;
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j]!, pool[i]!]; }
    const owner = this.v.players.flatMap((p, s) => (s === this.me ? [] : Array.from({ length: p.handCount }, () => s)));
    const ok = (i: number, c: number) => !this.voids[owner[i]!]!.has(c >> 4);
    for (let round = 0; round < 4; round++) for (let i = 0; i < owner.length; i++) for (let k = 0; !ok(i, pool[i]!) && k < 80; k++) {
      const j = Math.floor(rng() * owner.length);
      if (ok(i, pool[j]!) && (ok(j, pool[i]!) || k > 60)) [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const hands: number[][] = this.v.players.map(() => []);
    owner.forEach((s, i) => hands[s]!.push(pool[i]!));
    hands[this.me] = this.mine.slice();
    return hands;
  }

  world(hands: number[][]): World {
    const { v, me } = this;
    const lead = v.currentTrick.length ? v.players.findIndex((p) => p.id === v.currentTrick[0]!.playerId) : v.phase === 'predict' ? (v.players.findIndex((p) => p.isDealer) + 1) % this.n : me;
    const w: World = { hands: hands.map((h) => h.slice()), seals: v.players.map((p) => EXTREME_COLOURS.map((c) => p.seals.colours[c] ?? 0)), white: v.players.map((p) => p.seals.white), black: v.players.map((p) => p.seals.black), blackLeft: v.blackLeft, magician: v.players.findIndex((p) => p.id === v.magician), trick: v.currentTrick.map((p) => code(p.card)), lead };
    // Who has not predicted yet takes about what the hand is worth.
    if (v.phase === 'predict') v.players.forEach((p, s) => { if (s !== me && !p.predicted) for (const c of hands[s]!) if ((c & 15) >= (c >> 4 === 0 ? v.config.maxRank - 4 : v.config.maxRank - 1)) w.seals[s]![c >> 4]!++; });
    return w;
  }

  /** To the end of the round. `way` 0: as the bots imagine it; 1: high cards are led only for a seal, middling ones are kept back. */
  play(w: World, first: number, way: 0 | 1): number {
    const { n, me, v } = this;
    const high = v.config.maxRank - 2;
    while (w.trick.length || w.hands[w.lead]!.length) {
      while (w.trick.length < n) {
        const seat = (w.lead + w.trick.length) % n;
        const h = w.hands[seat]!;
        let c = first;
        first = -1;
        if (c < 0) {
          const led = w.trick.length ? w.trick[0]! >> 4 : -1;
          const legal = led >= 0 && h.some((x) => x >> 4 === led) ? h.filter((x) => x >> 4 === led) : h;
          const best = w.trick.length ? w.trick[winnerAt(w.trick)]! : -1;
          const seals = w.seals[seat]!;
          const wanted = (x: number) => seat !== w.magician && (seals[led < 0 ? x >> 4 : led]! > 0 || (x >> 4 === 0 && seals[0]! > 0) || (way === 1 && w.white[seat]! > 0));
          const wins = legal.filter((x) => (best < 0 || beats(x, best)) && wanted(x));
          const loses = legal.filter((x) => best >= 0 && !beats(x, best));
          const lo = (xs: number[]) => xs.reduce((a, b) => ((b & 15) < (a & 15) ? b : a));
          const hi = (xs: number[]) => xs.reduce((a, b) => ((b & 15) > (a & 15) ? b : a));
          const last = w.trick.length === n - 1;
          if (way === 0) c = wins.length ? (last ? lo(wins) : hi(wins)) : loses.length ? hi(loses) : lo(legal);
          else {
            const good = wins.filter((x) => (x & 15) >= high || (x >> 4 === 0 && led > 0));
            c = last && wins.length ? lo(wins) : good.length ? hi(good) : loses.length ? hi(loses) : lo(legal);
          }
        }
        h.splice(h.indexOf(c), 1);
        w.trick.push(c);
      }
      const at = winnerAt(w.trick);
      const who = (w.lead + at) % n;
      const led = w.trick[0]! >> 4;
      const trumped = w.trick[at]! >> 4 === 0;
      this.settle(w, who, led, trumped);
      w.lead = who;
      w.trick = [];
    }
    if (w.magician === me) return Math.max(0, v.config.magicianStart - w.black.reduce((a, b, s) => a + (s === me ? 0 : b), 0));
    return w.seals[me]!.reduce((a, b) => a + b, 0) * EXTREME_PENALTY.colour + w.black[me]! * EXTREME_PENALTY.black + w.white[me]! * EXTREME_PENALTY.white;
  }
  private settle(w: World, who: number, led: number, trumped: boolean): void {
    if (who === w.magician) return;
    const seals = w.seals[who]!;
    if (seals[led]! > 0) seals[led]!--;
    else if (trumped && seals[0]! > 0) seals[0]!--;
    else if (w.white[who]! > 0) w.white[who]!--;
    else if (w.blackLeft > 0) { w.black[who]!++; w.blackLeft--; }
  }

  /** Penalty points of every option: a change to the world, and the card to play first (or −1). */
  options(list: { change?: (w: World) => void; card?: number }[], chosen: number, worlds: number) {
    const x = list.map(() => [new Float64Array(worlds), new Float64Array(worlds)] as const);
    for (let k = 0; k < worlds; k++) {
      const hands = this.deal();
      list.forEach((o, i) => { for (const way of [0, 1] as const) { const w = this.world(hands); o.change?.(w); x[i]![way][k] = this.play(w, o.card ?? -1, way); } });
    }
    const half = worlds >> 1;
    const both = (i: number, k: number) => (x[i]![0][k]! + x[i]![1][k]!) / 2;
    const mean = (i: number, a: number, b: number) => { let t = 0; for (let k = a; k < b; k++) t += both(i, k); return t / (b - a); };
    const low = (a: number, b: number) => { let best = chosen; for (let i = 0; i < list.length; i++) if (mean(i, a, b) < mean(best, a, b) - 1e-9) best = i; return best; };
    const pick = [low(half, worlds), low(0, half)];
    const d: number[] = []; const each: [number, number] = [0, 0];
    for (let k = 0; k < worlds; k++) { const b = pick[k < half ? 0 : 1]!; d.push(both(chosen, k) - both(b, k)); for (const w of [0, 1] as const) each[w] += (x[chosen]![w][k]! - x[b]![w][k]!) / worlds; }
    const cost = d.reduce((a, b) => a + b, 0) / worlds;
    return { cost, se: Math.sqrt(d.reduce((a, b) => a + (b - cost) ** 2, 0)) / worlds, each, best: low(0, worlds), mean: list.map((_, i) => mean(i, 0, worlds)) };
  }
}

const sealText = (q: Record<string, number>) => Object.entries(q).filter(([, x]) => x).map(([c, x]) => `${x} ${SUIT_NAMES[c]}`).join(', ') || 'no seals';
export function judge(m: FateMoment, worlds: number, rng: () => number) {
  const { v, move } = m;
  const j = new FateJudge(m, rng);
  const me = v.players.findIndex((p) => p.id === v.you);
  if (move.type === 'play') {
    if (v.legalCardIds.length < 2) return null;
    const cards = v.legalCardIds.map((id) => v.hand.find((c) => c.id === id)!);
    const r = j.options(cards.map((c) => ({ card: code(c) })), v.legalCardIds.indexOf(move.cardId), worlds);
    return { ...r, names: cards.map(say), did: v.legalCardIds.indexOf(move.cardId) };
  }
  if (move.type === 'returnSeal') {
    // The trick is over: the winner leads the next one.
    const change = (o: string) => (w: World) => { w.lead = me; if (o === 'white') w.white[me]!--; else w.seals[me]![EXTREME_COLOURS.indexOf(o as never)]!--; };
    const r = j.options(v.returnOptions.map((o) => ({ change: change(o) })), v.returnOptions.indexOf(move.seal), worlds);
    return { ...r, names: v.returnOptions.map((o) => (o === 'white' ? 'white seal' : `${SUIT_NAMES[o]} seal`)), did: v.returnOptions.indexOf(move.seal) };
  }
  const base = move.type === 'predict' ? EXTREME_COLOURS.map((c) => move.seals[c] ?? 0) : null;
  // What was chosen, one more or fewer of every colour, two of the bigger steps, and the doomsayer.
  const start = base ?? EXTREME_COLOURS.map((c, i) => Math.min(v.pool[c] ?? 0, v.hand.map(code).filter((x) => x >> 4 === i && (x & 15) >= (i === 0 ? v.config.maxRank - 4 : v.config.maxRank - 1)).length));
  const sets = [start];
  for (let c = 0; c < 5; c++) for (const d of [-1, 1]) { sets.push(start.map((x, i) => (i === c ? x + d : x))); for (let e = 0; e < 5; e++) if (e !== c) sets.push(start.map((x, i) => (i === c ? x + d : i === e ? x + 1 : x))); }
  const asWant = (q: number[]) => Object.fromEntries(EXTREME_COLOURS.map((c, i) => [c, q[i]!]));
  const fits = sets.filter((q, i) => i === 0 || (q.every((x) => x >= 0) && viewSealSources(v, asWant(q))));
  const list: { change: (w: World) => void }[] = fits.map((q) => ({ change: (w: World) => { w.seals[me] = q.slice(); for (const t of viewSealSources(v, asWant(q)) ?? []) { const s = v.players.findIndex((p) => p.id === t.from); w.seals[s]![EXTREME_COLOURS.indexOf(t.colour as never)]!--; w.white[s]!++; } } }));
  const names = fits.map((q) => sealText(asWant(q)));
  if (!v.magician) { list.push({ change: (w) => { w.magician = me; w.seals[me] = [0, 0, 0, 0, 0]; } }); names.push('doomsayer'); }
  const did = move.type === 'takeMagician' ? names.length - 1 : 0;
  return { ...j.options(list, did, worlds), names, did };
}

export function frown(m: FateMoment): string | null {
  const { v, move } = m;
  if (move.type === 'returnSeal') return v.returnOptions.includes('white') && move.seal !== 'white' ? 'white' : null;
  if (move.type !== 'play' || v.currentTrick.length !== v.players.length - 1 || v.magician === v.you) return null;
  const takes = (id: string) => { const card = v.hand.find((c) => c.id === id)!; return trickWinnerIndex([...v.currentTrick, { playerId: v.you!, card }], EXTREME_TRUMP) === v.players.length - 1; };
  if (!takes(move.cardId) || v.blackLeft === 0 || v.legalCardIds.every(takes)) return null;
  const mine = v.players.find((p) => p.id === v.you)!.seals;
  const led = (v.currentTrick[0]!.card as Card & { suit: string }).suit;
  const won = v.hand.find((c) => c.id === move.cardId) as Card & { suit: string };
  return mine.white || mine.colours[led] || (won.suit === EXTREME_TRUMP && mine.colours[EXTREME_TRUMP]) ? null : 'black';
}

type FateFound = { players: number; seed: number; at: number; round: number; left: number; kind: string; did: string; better: string; cost: number; se: number; hand: string; trick: string; seals: string };
type FateReport = { players: number; games: number; decisions: number; frowns: Record<string, number>; judged: Record<string, number>; silly: Record<string, number>; sample: Record<string, { n: number; cost: number; bad: number }>; found: FateFound[]; time: Record<string, { n: number; ms: number; max: number }>; slow: { ms: number; seed: number; at: number; phase: string }[]; secrets: { tried: number; view: number; move: number }; whiteLast: { n: number; white: number }; penalty: number; seats: number; doom: { n: number; penalty: number } };

const text = (m: FateMoment) => {
  const { v } = m;
  const me = v.players.findIndex((p) => p.id === v.you);
  return { hand: sortHand(v.hand).map(say).join(', '), trick: v.currentTrick.map((p) => `${p.playerId}: ${say(p.card)}`).join(', ') || '(leads)', seals: v.players.map((_, k) => { const p = v.players[(me + k) % v.players.length]!; return `${p.id}${k ? '' : ' (me)'}${v.magician === p.id ? ' DOOMSAYER' : ''} ${sealText(p.seals.colours)}${p.seals.white ? `, ${p.seals.white} white` : ''}${p.seals.black ? `, ${p.seals.black} black` : ''}`; }).join(' | ') };
};

export function collect(players: number, games: number, shard = 0, shards = 1): FateReport {
  const rep: FateReport = { players, games: 0, decisions: 0, frowns: {}, judged: {}, silly: {}, sample: {}, found: [], time: {}, slow: [], secrets: { tried: 0, view: 0, move: 0 }, whiteLast: { n: 0, white: 0 }, penalty: 0, seats: 0, doom: { n: 0, penalty: 0 } };
  for (let seed = 1 + shard; seed <= games; seed += shards) {
    rep.games++;
    const dice = createRng(roundSeed(seed, 0x51117));
    const end = walk(players, seed, (m) => {
      rep.decisions++;
      const { type } = m.move;
      const time = (rep.time[type] ??= { n: 0, ms: 0, max: 0 });
      time.n++; time.ms += m.ms; time.max = Math.max(time.max, m.ms);
      rep.slow.push({ ms: m.ms, seed, at: m.at, phase: m.s.phase });
      if (rep.slow.length > 1000) rep.slow = rep.slow.sort((a, b) => b.ms - a.ms).slice(0, 100);
      if (dice() < 0.003) {
        // Other hidden cards, another deck: nothing may change.
        rep.secrets.tried++;
        const hands = new FateJudge(m, dice).deal();
        const s = structuredClone(m.s);
        const all = new Map(Object.values(s.hands).flat().map((c) => [code(c), c]));
        s.players.forEach((p, i) => { if (p.id !== m.id) s.hands[p.id] = hands[i]!.map((c) => all.get(c)!); });
        s.seed ^= 0x5eed;
        const twin = getExtremeView(s, m.id);
        if (!isDeepStrictEqual(twin, m.v)) rep.secrets.view++;
        if (!isDeepStrictEqual(chooseExtremeBotMove(twin, createRng(5)), chooseExtremeBotMove(m.v, createRng(5)))) rep.secrets.move++;
      }
      const why = frown(m);
      if (why) rep.frowns[why] = (rep.frowns[why] ?? 0) + 1;
      if (m.move.type === 'returnSeal' && m.v.hand.length === 0 && m.v.returnOptions.includes('white')) { rep.whiteLast.n++; if (m.move.seal !== 'white') rep.whiteLast.white++; }
      const sampled = dice() < (type === 'play' ? 0.006 : type === 'returnSeal' ? 0.06 : 0.03);
      if (!sampled && !why) return;
      const j = judge(m, type === 'play' ? 120 : 100, dice);
      if (!j) return;
      const bad = j.cost >= 1 && j.cost >= 3 * j.se && j.each[0] > 0 && j.each[1] > 0;
      if (sampled) { const x = (rep.sample[type] ??= { n: 0, cost: 0, bad: 0 }); x.n++; x.cost += j.cost; if (bad) x.bad++; }
      if (why) { rep.judged[why] = (rep.judged[why] ?? 0) + 1; if (bad) rep.silly[why] = (rep.silly[why] ?? 0) + 1; }
      if (bad) rep.found.push({ players, seed, at: m.at, round: m.s.round, left: m.v.hand.length, kind: why ?? type, did: j.names[j.did]!, better: j.names[j.best]!, cost: j.cost, se: j.se, ...text(m) });
    });
    for (const h of end.history) for (const p of end.players) { rep.seats++; rep.penalty += h.penalty[p.id]!; if (h.magician === p.id) { rep.doom.n++; rep.doom.penalty += h.penalty[p.id]!; } }
  }
  rep.slow = rep.slow.sort((a, b) => b.ms - a.ms).slice(0, 100);
  rep.found = rep.found.sort((a, b) => b.cost - a.cost).slice(0, 1000);
  return rep;
}

if (process.argv[1]?.endsWith('sillyfate.ts')) {
  const [what, ...a] = process.argv.slice(2);
  if (what === 'show') {
    let hit: FateMoment | null = null;
    walk(Number(a[0]), Number(a[1]), (m) => { if (m.at === Number(a[2])) hit = m; }, Number(a[2]));
    const m = hit! as FateMoment;
    const j = judge(m, 2000, createRng(4242));
    const t = text(m);
    console.log(`round ${m.s.round}, ${m.s.phase}, trick ${m.tricks.length + 1} of 15\n  hand ${t.hand}\n  trick ${t.trick}\n  seals ${t.seals}`);
    if (m.s.phase === 'returnSeal') console.log(`  just won: ${m.v.lastTrick!.cards.map((p) => say(p.card)).join(', ')}`);
    j?.names.map((x, i) => ({ x, i })).sort((p, q) => j.mean[p.i]! - j.mean[q.i]!).slice(0, 14).forEach(({ x, i }) => console.log(`    ${i === j.did ? '>' : ' '} ${x.padEnd(40)} ${j.mean[i]!.toFixed(2)} penalty`));
    if (j) console.log(`  chosen: ${j.names[j.did]} ${j.mean[j.did]!.toFixed(2)}`);
  }
  if (what === 'run') {
    const [shard, shards] = (a[3] ?? '0/1').split('/').map(Number) as [number, number];
    const reports: FateReport[] = [];
    for (const p of (a[1] ?? '3,4,5').split(',').map(Number)) {
      const t = performance.now();
      reports.push(collect(p, Number(a[0] ?? 2000), shard, shards));
      console.log(`Sealed Fate, ${p} players: ${((performance.now() - t) / 1000).toFixed(0)} s`);
      if (a[2]) writeFileSync(a[2], JSON.stringify(reports));
    }
  }
  if (what === 'sum') {
    const all = a.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as FateReport[]);
    for (const p of [...new Set(all.map((r) => r.players))]) {
      const reps = all.filter((r) => r.players === p);
      const sum = (f: (r: FateReport) => number | undefined) => reps.reduce((x, r) => x + (f(r) ?? 0), 0);
      const games = sum((r) => r.games);
      console.log(`Sealed Fate, ${p} players, ${games} games, ${sum((r) => r.decisions)} decisions: ${(sum((r) => r.penalty) / sum((r) => r.seats)).toFixed(2)} penalty a round; doomsayer ${sum((r) => r.doom.n)} times, ${(sum((r) => r.doom.penalty) / sum((r) => r.doom.n)).toFixed(2)}`);
      for (const k of ['play', 'predict', 'takeMagician', 'returnSeal']) { const n = sum((r) => r.sample[k]?.n); if (n) console.log(`   ${k.padEnd(14)} costs ${(sum((r) => r.sample[k]?.cost) / n).toFixed(3)} on average, 1+ in ${((100 * sum((r) => r.sample[k]?.bad)) / n).toFixed(1)}% (${n} judged); at most ${Math.max(...reps.map((r) => r.time[k]?.max ?? 0)).toFixed(0)} ms, ${(sum((r) => r.time[k]?.ms) / sum((r) => r.time[k]?.n)).toFixed(2)} on average`); }
      for (const k of ['black', 'white']) console.log(`   ${k}: ${sum((r) => r.frowns[k])}, a game ${(sum((r) => r.frowns[k]) / games).toFixed(2)}, cost 1+ in ${sum((r) => r.silly[k])} of ${sum((r) => r.judged[k])}`);
      console.log(`   last trick with a white seal to give back: ${sum((r) => r.whiteLast.n)}, kept it ${sum((r) => r.whiteLast.white)}`);
      console.log(`   other hidden cards: ${sum((r) => r.secrets.tried)} tried, ${sum((r) => r.secrets.view)} other views, ${sum((r) => r.secrets.move)} other moves`);
    }
  }
}
