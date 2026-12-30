// Is the rule on a Road boss's page the rule at the table? Plays many fights against each of the five (roadbosses.ts) with
// bags of every kind, and works out every round again from the cards on the table and the words on the page, not with the
// engine's own functions. Prints what differs, and how often each boss keeps its bid.
//   node tools/balance/bossrules.ts [fights for each boss and road, 30]
import { BOSS_ID, DIFFICULTIES, KEEPSAKES, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, deckSuits, getPlayerView, howMany, keepsake, legalPlaysInState, lifeWith, mostOf, roadBattle, roadOrder, roadView, roundSeed } from '@wizard/game-engine';
import type { Card, GameState, KeepsakeId, RoadLevel } from '@wizard/game-engine';
import { NOTHING, battleOf, bossOf, canUse, lengthOf, nextStep, openFight, sleeping, startRun, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, RoadMove, Run } from '../../apps/web/src/road.ts';

const FIGHTS = Number(process.argv[2] ?? 30);
const IDS = ['queen', 'golem', 'kraken', 'giant', 'siren'] as const;
type Id = (typeof IDS)[number];

const wrong = new Map<string, { n: number; first: string }>();
const seen = new Map<string, number>();
const saw = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
let checks = 0;
function check(ok: boolean, what: string, where: () => string) {
  checks++;
  if (ok) return;
  const w = wrong.get(what);
  if (w) w.n++; else wrong.set(what, { n: 1, first: where() });
}

// ---- the card game once more, from its words ----
const ledOf = (cards: readonly Card[]) => { const c = cards.find((x) => x.kind === 'number'); return c && c.kind === 'number' ? c.suit : null; };
function wins(cards: readonly { playerId: string; card: Card }[], trump: string | null): string {
  const sorcerer = cards.find((c) => c.card.kind === 'wizard');
  if (sorcerer) return sorcerer.playerId;
  const led = ledOf(cards.map((c) => c.card));
  if (!led) return cards[0]!.playerId;
  const numbers = cards.flatMap((c) => (c.card.kind === 'number' ? [{ id: c.playerId, suit: c.card.suit as string, rank: c.card.rank }] : []));
  const trumps = numbers.filter((c) => c.suit === trump);
  return (trumps.length ? trumps : numbers.filter((c) => c.suit === led)).sort((a, b) => b.rank - a.rank)[0]!.id;
}
const points = (bid: number, won: number) => (bid === won ? 20 + 10 * bid : -10 * Math.abs(bid - won));

/** A bag for a road that has come this far: `kind` 0 empty, 1 a mixed one, 2 many of one kind. */
function bag(rng: () => number, size: number, kind: number): KeepsakeId[] {
  if (!kind) return [];
  const kit: KeepsakeId[] = [];
  const few = kind === 2 ? 4 : KEEPSAKES.length;
  const pool = [...KEEPSAKES].sort(() => rng() - 0.5).slice(0, few);
  for (let i = 0; i < size * 6 && kit.length < size; i++) {
    const k = pool[Math.floor(rng() * pool.length)]!.id;
    if (howMany(kit, k) < mostOf(k)) kit.push(k);
  }
  return kit;
}

function yourTurn(f: Fight, rng: () => number, how: string): Fight {
  const go = (m: RoadMove): Fight | null => { const r = yourMove(f, m); return r.ok ? r.fight : null; };
  const b = battleOf(f);
  if (b.lastChance) return go(b.can[0] ? { type: b.can[0] } : { type: 'take' })!;
  for (const id of new Set(f.run.kit)) {
    if (!canUse(f, id) || rng() < 0.4 || keepsake(id).use === 'afterRound') continue;
    const cards = f.game.hands[YOU_ID]!.filter((c) => !f.game.hidden?.[YOU_ID]?.includes(c.id) && c.id !== 'crown');
    const suits = deckSuits(f.game.config.deck).filter((s) => s !== f.game.trump.suit);
    const next = go({ type: 'power', id, target: BOSS_ID, ...(cards[0] ? { cardId: cards[Math.floor(rng() * cards.length)]!.id } : {}), suit: suits.at(-1)!, delta: rng() < 0.5 ? 1 : -1 });
    if (next) { saw(`used ${id}`); return next; }
  }
  const v = roadView(getPlayerView(f.game, YOU_ID), f.game, f.run.kit, f.spied);
  if (v.phase === 'duel') return go({ type: 'callCoin', side: 'crown' })!;
  if (how === 'badly' && v.phase === 'bidding') return go({ type: 'bid', bid: v.handSize })!;
  if (how === 'badly') return go({ type: 'play', cardId: v.legalCardIds[0]! })!;
  return go(chooseBotMove(v, 'medium', { rng, seen: cardsPlayedThisRound(f.game) })!)!;
}

const kept: Record<string, { rounds: number; exact: number; over: number; under: number; won: number }> = {};
const wonBy: Record<string, [number, number]> = {};
const trumps: Record<string, number> = {};

/** Every card that is played, before it is played. `after`: the table with it. */
function checkPlay(id: Id, before: GameState, after: GameState, where: () => string) {
  const who = before.players[before.turnIndex]!.id;
  const hand = before.hands[who]!;
  const gone = hand.find((c) => !after.hands[who]!.some((x) => x.id === c.id))!;
  const led = ledOf(before.currentTrick.map((c) => c.card));
  const can = hand.some((c) => c.kind === 'number' && c.suit === led);
  const trump = before.trump.suit;
  // The colours that were led are followed; at every other table a trump may be played instead.
  const may = hand.filter((c) => !led || !can || c.kind !== 'number' || c.suit === led || (id !== 'queen' && c.suit === trump));
  check(may.some((c) => c.id === gone.id), `${id}: a card was played that the page forbids`, where);
  const said = new Set(legalPlaysInState(before, who).map((c) => c.id));
  check(said.size === may.length && may.every((c) => said.has(c.id)), `${id}: other cards are allowed than the page says`, where);
  if (id === 'queen' && led && can) {
    if (hand.some((c) => c.kind === 'number' && c.suit === trump && trump !== led)) {
      saw('queen: had the colour and a trump, no trump allowed');
      if (who === YOU_ID) check(!yourMoveTrump(before, trump!), 'queen: your trump is taken although you can follow', where);
    }
    if (gone.kind !== 'number') saw(`queen: a ${gone.kind} cut in although the colour was there`);
  }
  if (id === 'queen' && led && !can && gone.kind === 'number' && gone.suit === trump) saw('queen: trumped without the colour');
}
function yourMoveTrump(s: GameState, trump: string): boolean {
  const c = s.hands[YOU_ID]!.find((x) => x.kind === 'number' && x.suit === trump)!;
  return legalPlaysInState(s, YOU_ID).some((x) => x.id === c.id);
}

function checkRound(id: Id, f: Fight, where: () => string) {
  const boss = bossOf(f.run)!;
  const { result: r, tricks, coin, undone } = f.rounds.at(-1)!;
  const n = r.round;
  // The points from the cards alone.
  const won: Record<string, number> = Object.fromEntries(f.game.players.map((p) => [p.id, 0]));
  for (const t of tricks) {
    const w = wins(t.cards, r.trumpSuit);
    check(w === t.winner, `${id}: the trick goes to somebody else than the rules say`, where);
    won[w]!++;
  }
  for (const p of f.game.players) {
    check(r.scoreDelta[p.id] === points(r.bids[p.id]!, won[p.id]!), `${id}: points differ`, where);
    const k = (kept[`${id} ${p.id === BOSS_ID ? 'boss' : p.id === YOU_ID ? 'you' : 'others'}`] ??= { rounds: 0, exact: 0, over: 0, under: 0, won: 0 });
    k.rounds++; k.won += won[p.id]!;
    if (r.bids[p.id] === won[p.id]) k.exact++; else if (won[p.id]! < r.bids[p.id]!) k.over++; else k.under++;
  }
  const { life, beads, burnt, bosses, kit } = f.run;
  const start = { life, beads, burnt, beaten: bosses, seed: roundSeed(f.run.seed, bosses) };
  const before = f.rounds.length > 1 ? roadBattle(boss, start, kit, f.rounds.slice(0, -1)) : null;
  const now = battleOf({ ...f, drawn: false });
  const blow = now.blows.filter((b) => b.round === n)[0]!;
  const mine = points(r.bids[YOU_ID]!, won[YOU_ID]!);
  const theirs = points(r.bids[BOSS_ID]!, won[BOSS_ID]!);
  const might = boss.might ?? 1;
  /** What the page says that a step of the Giant costs here: 6, and more further down the road (`dressed` in roadpage.tsx). */
  const step = Math.round(60 * might) / 10;
  /** With this boss, but without its rule, everything else as it is. */
  const { armour: _a, stomps: _s, lulls: _l, ...plain } = boss;
  const without = (bagNow: readonly KeepsakeId[]) => roadBattle({ ...plain, life: { ...boss.life, boss: 1e6 } }, start, bagNow, f.rounds);
  if (!kit.length) {
    const steps = id === 'giant' ? step * won[BOSS_ID]! : 0;
    const off = id === 'golem' ? 6 : 0;
    check(blow.toBoss === Math.max(0, Math.max(0, mine) + Math.max(0, -theirs) - off), `${id}: damage to the boss is not what the page says`, where);
    const page = Math.round(Math.max(0, -mine) + Math.max(0, theirs) * might + steps);
    check(blow.toYou === page, `${id}: damage to you is not what the page says`, () => `${where()}: page ${page}, table ${blow.toYou}, might ${might}, tricks ${won[BOSS_ID]}`);
  }
  if (id === 'golem') {
    const bare = without(kit).blows.filter((b) => b.round === n)[0]!;
    check(blow.toBoss === Math.max(0, bare.toBoss - 6), 'golem: not the first 6 bounce off', () => `${where()}: ${bare.toBoss} → ${blow.toBoss}`);
    check((blow.bounced ?? 0) === Math.min(6, bare.toBoss), 'golem: the number that bounced is wrong', () => `${where()}: ${bare.toBoss}, said ${blow.bounced}`);
    if (bare.toBoss === 0) saw('golem: nothing to bounce');
    if (bare.toBoss > 0 && bare.toBoss <= 6) saw('golem: all of it bounced');
    if (bare.toBoss > 0 && mine <= 0) saw('golem: what bounced was his own missed bid');
    if (before && before.boss <= 6) saw('golem: with 6 life or less left');
  }
  if (id === 'giant') {
    check((blow.stomped ?? 0) === Math.round(step * won[BOSS_ID]!), 'giant: his steps are not what the page says', () => `${where()}: ${won[BOSS_ID]} tricks cost ${blow.stomped}, might ${might}`);
    if (won[BOSS_ID] && theirs < 0) saw('giant: missed his bid, and his steps hurt all the same');
    if (!won[BOSS_ID] && theirs > 0) saw('giant: bid 0 and kept it, no steps');
    if (blow.toYou === 0 && won[BOSS_ID]) saw('giant: his steps were kept off by a keepsake');
  }
  // (On the two long roads she has stacked decks instead, D-201.)
  if (id === 'siren' && bossOf(f.run)!.lulls) {
    const eligible = [...new Set(kit)].filter((k) => { const x = keepsake(k); return x.kind !== 'eye' && !x.use && !['heart', 'basket', 'candle', 'thumb'].includes(k); });
    check(!kit.length || eligible.length === 0 || !!blow.asleep, 'siren: nobody sleeps although somebody could', where);
    if (kit.length && !blow.asleep) saw('siren: a bag in which nothing can sleep');
    if (kit.length) saw('siren: a bag');
    if (blow.asleep) {
      saw(`siren: ${blow.asleep} sleeps`);
      check(kit.includes(blow.asleep), 'siren: something sleeps that you do not carry', where);
      check(!blow.deeds.some((d) => d.id === blow.asleep), 'siren: what sleeps did something', where);
      check(sleeping(f) === blow.asleep, 'siren: the table shows another one asleep than the one that slept', where);
      if (howMany(kit, blow.asleep) > 1) saw('siren: all of a stack sleep');
      // The round alone, as if that one were not in the bag: the same damage.
      const bagNow = kit.filter((k) => k !== blow.asleep);
      if (blow.asleep !== 'net' && !['heart'].includes(blow.asleep)) {
        const alone = roadBattle({ ...plain, life: boss.life }, { ...start, life: before?.you ?? Math.min(start.life, boss.life.you), beads: before?.beads ?? start.beads }, bagNow, [{ result: r, tricks }]).blows[0]!;
        const free = n === 1 || (!kit.includes('umbrella') && !kit.includes('net'));
        if (free) check(alone.toBoss === blow.toBoss && alone.toYou === blow.toYou, 'siren: not the round it would be without the sleeper', () => `${where()}: ${alone.toBoss}/${alone.toYou} and ${blow.toBoss}/${blow.toYou}, ${blow.asleep} sleeps`);
      }
    }
  }
  if (id === 'kraken') {
    const all = [...tricks.flatMap((t) => t.cards.map((c) => c.card)), ...f.game.stock];
    check(all.length === 73 && new Set(all.map((c) => c.id)).size === 73, 'kraken: the deck is not 73 different cards', () => `${where()}: ${all.length}`);
    check(all.filter((c) => c.kind === 'number' && c.suit === 'black').length >= 12, 'kraken: not 13 black cards', where);
    trumps[r.trumpSuit ?? 'none'] = (trumps[r.trumpSuit ?? 'none'] ?? 0) + 1;
    if (r.trumpSuit === 'black') saw('kraken: black was trump');
    for (const t of tricks) if (ledOf(t.cards.map((c) => c.card)) === 'black') saw('kraken: black was led');
  }
  // Rare moments.
  if (coin) saw(`${id}: coin ${coin}`);
  if (undone) saw(`${id}: round undone`);
  if (before?.you === 1) saw(`${id}: you with life 1`);
  if (blow.toYou > 0 && now.you === 0) saw(`${id}: you fall`);
  if (now.draw) saw(`${id}: both fall, a draw`);
  if (n === 12) saw(`${id}: the last round`);
}

for (const id of IDS) for (const level of DIFFICULTIES as readonly RoadLevel[]) {
  let done = 0;
  for (let seed = 1; done < FIGHTS && seed < 200_000; seed++) {
    const at = roadOrder(seed, level).indexOf(id);
    if (at < 0) continue;
    done++;
    const rng = createRng(roundSeed(seed, 0x7e57));
    const kit = bag(rng, at + 1, done % 3);
    const life = done % 7 === 0 ? 1 : Math.max(20, Math.round(lifeWith(kit) * (0.5 + rng() / 2)));
    const run: Run = { ...startRun(NOTHING, 1, seed, level), bosses: at, picked: at + 1, kit, life: Math.min(life, lifeWith(kit)) };
    if (at >= lengthOf(level)) continue;
    const how = done % 5 === 0 ? 'badly' : 'well';
    let f = openFight(run, 'You');
    const where = () => `${level}, seed ${seed}, place ${at + 1}, round ${f.game.round}, bag [${kit.join(' ')}], life ${run.life}`;
    for (let i = 0; !battleOf(f).winner && i < 5000; i++) {
      const was = f;
      const b = battleOf(f);
      if (!b.lastChance && b.can.length && f.game.phase === 'roundOver' && rng() < 0.3) f = ((r) => (r.ok ? r.fight : f))(yourMove(f, { type: b.can[Math.floor(rng() * b.can.length)]! }));
      else f = nextStep(f) ?? yourTurn(f, rng, how);
      if (was.game.phase === 'playing' && f.game !== was.game && f.run.steps === was.run.steps + 1 && f.used === was.used) checkPlay(id, was.game, f.game, where);
      if (f.rounds.length > was.rounds.length) checkRound(id, f, where);
      else if (f.rounds !== was.rounds) checkRound(id, f, where);
    }
    const end = battleOf(f);
    if (f.drawn) saw(`${id}: decided by the toss`);
    const w = (wonBy[`${id} ${level}`] ??= [0, 0]);
    w[end.winner === 'you' ? 0 : 1]++;
    if (f.rounds.at(-1)!.result.round === 12 && !f.drawn) {
      const more = end.you * end.max.boss - end.boss * end.max.you;
      check((more > 0) === (end.winner === 'you'), `${id}: after the last round not the healthier one has won`, where);
    }
  }
}

console.log(`${checks} checks`);
console.log('\nDiffers:', wrong.size ? '' : 'nothing');
for (const [what, { n, first }] of wrong) console.log(`  ${n}× ${what}\n      ${first}`);
console.log('\nWas there:');
for (const [what, n] of [...seen].sort()) console.log(`  ${n}× ${what}`);
console.log('\nBids (kept / too few tricks / too many):');
for (const [who, k] of Object.entries(kept)) console.log(`  ${who.padEnd(14)} ${(100 * k.exact / k.rounds).toFixed(0)}% / ${(100 * k.over / k.rounds).toFixed(0)}% / ${(100 * k.under / k.rounds).toFixed(0)}%, ${(k.won / k.rounds).toFixed(1)} tricks, ${k.rounds} rounds`);
console.log('\nTrump against the Kraken:', trumps);
console.log('\nFights won / lost:', wonBy);
