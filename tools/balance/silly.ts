// Do the bots play moves that look silly (TEST-30)? Whole games of every mode with all three levels at the table. What a
// person would frown at is found by plain rules that know nothing of the bot's thinking, and a judge of its own (judge.ts)
// says what the move cost: the hidden cards are dealt anew many times, and every other legal move is tried.
//
//   node tools/balance/silly.ts run [games=2000] [filter] [out.json] [shard/shards]   # play and collect
//   node tools/balance/silly.ts sum out*.json                                         # the tables
//   node tools/balance/silly.ts show "<mode>" <seed> <decision>                       # one move, looked at closely
//
// What is looked for in a card: `over` it has its bid and takes a trick that another legal card would have lost for certain;
// `under` a Sorcerer thrown under a Sorcerer although tricks are missing; `waste` a Sorcerer as the last card of a trick that
// a number would have won, too; `quits` every trick left is needed, and it lets one go that it could have had; `jester` a Jester
// on a trick while tricks are missing. In a bid: `low` fewer than its Sorcerers, `far` two or more beside the best bid.
// `bet` a side bet that comes true less than one time in three, `push` a push of the sword that makes things worse for
// the one who makes it, `trump` a trump colour that is worth less than another. A thing counts as silly when it also COST
// something: 5 points or more on average, with both ways to play the round out agreeing.
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import {
  BOSSES, BOSS_ID, YOU_ID, applyAction, battleBot, battlePlayers, battleState, bossAt, cardLabel, cardsPlayedThisRound, chooseBotMove, createBattle, createConfig, createGame, createRng,
  currentPlayerId, deckSuits, getPlayerView, nextBattleRound, ownShift, roundSeed, sortHand, trickWinnerIndex, viewAdjustError,
} from '@wizard/game-engine';
import type { BotLevel, BotMove, Card, ConfigOptions, GameState, Modifiers, Persona, PlayerView } from '@wizard/game-engine';
import { Judge, judgeTrump } from './judge.ts';
import type { Verdict } from './judge.ts';

const mods = (m: Partial<Modifiers>, more: Partial<ConfigOptions> = {}): Partial<ConfigOptions> => ({ ...more, modifiers: m });
export const MODES: { name: string; players: number; extra?: Partial<ConfigOptions>; boss?: number }[] = [
  { name: 'plain, 3 players', players: 3 },
  { name: 'plain, 4 players', players: 4 },
  { name: 'plain, 6 players', players: 6 },
  { name: 'official rules', players: 4, extra: { trumpRule: 'standard', mayTrumpInsteadOfFollowing: false, colourAfterWizardLead: false } },
  { name: "bids can't add up", players: 4, extra: { forbidBidSumEqualsHandSize: true } },
  { name: 'half-blind', players: 4, extra: mods({ halfBlind: true }) },
  { name: 'teams', players: 4, extra: mods({ teams: true }) },
  { name: 'side bets', players: 4, extra: mods({ sideBets: true }) },
  { name: 'sword', players: 4, extra: mods({ doubleEdge: true }) },
  { name: 'sword once', players: 4, extra: mods({ doubleEdge: true, doubleEdgeOnce: true }) },
  { name: 'chaos', players: 4, extra: mods({ chaos: true }) },
  { name: "Jester's wheel", players: 4, extra: mods({ wild: true }) },
  { name: 'six colours', players: 4, extra: { extraSuits: ['white', 'black'] } },
  { name: 'small deck (8)', players: 4, extra: { cardsPerColour: 8 } },
  { name: 'big deck (20)', players: 4, extra: { cardsPerColour: 20 } },
  { name: 'big table, 8', players: 8 },
  { name: 'big table, 12', players: 12 },
  { name: 'boss battles', players: 4, boss: 1 },
];

const LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard', 'medium'];
type Seat = { level: BotLevel; persona: Persona; kind: string };
export type Moment = { s: GameState; id: string; view: PlayerView; seen: Card[]; seat: Seat; move: BotMove; ms: number; at: number };

/** Plays one game and shows every decision. The same mode and seed are always the same game. */
export function walk(mode: (typeof MODES)[number], seed: number, visit: (m: Moment) => void, stop = Infinity): GameState {
  const rng = createRng(seed * 31 + 7);
  const boss = mode.boss ? bossAt(BOSSES[seed % BOSSES.length]!, (['easy', 'medium', 'hard', 'challenge'] as const)[Math.floor(seed / BOSSES.length) % 4]!) : null;
  const n = mode.players;
  const players = boss ? battlePlayers(boss, 'You') : Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}` }));
  let s = boss ? createBattle(boss, 'You', seed, seed % players.length) : createGame({ players, config: createConfig({ playerCount: n, ...mode.extra, firstDealer: seed % n }), seed });
  const seatOf = (id: string): Seat => {
    if (!boss) { const level = LEVELS[(Number(id.slice(1)) + seed) % 4]!; return { level, persona: {}, kind: level }; }
    if (id === YOU_ID) { const level = LEVELS[Math.floor(seed / 40) % 3]!; return { level, persona: {}, kind: level }; }
    return { ...battleBot(boss, id), kind: id === BOSS_ID || id.startsWith('head') ? `boss ${boss.id}` : 'guest' };
  };
  // Finished rounds are kept aside: copying them with every move is most of a long game's work.
  const history: GameState['history'] = [];
  for (let at = 0; ; ) {
    if (s.history.length) history.push(...s.history.splice(0));
    if (s.phase === 'gameOver') break;
    if (boss) { const b = battleState(boss, history); if (b.winner || b.draw) break; }
    if (s.phase === 'roundOver') {
      const r = boss ? nextBattleRound(boss, { ...s, history }) : applyAction(s, { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = { ...r.state, history: [] };
      continue;
    }
    const id = currentPlayerId(s)!;
    const seat = seatOf(id);
    const view = getPlayerView(s, id);
    const seen = cardsPlayedThisRound(s);
    const t = performance.now();
    const move = chooseBotMove(view, seat.level, { rng, seen, persona: seat.persona });
    const ms = performance.now() - t;
    const r = move && applyAction(s, { ...move, playerId: id });
    if (!move || !r || !r.ok) throw new Error(`ILLEGAL ${mode.name} seed ${seed} decision ${at} ${s.phase}: ${JSON.stringify(move)} ${r && !r.ok ? r.error.message : ''}`);
    visit({ s, id, view, seen, seat, move, ms, at });
    if (at++ >= stop) break;
    s = r.state;
  }
  return { ...s, history };
}

// ---- what a person would frown at ------------------------------------------------------------------

const cardOf = (v: PlayerView, id: string) => v.hand.find((c) => c.id === id)!;
/** Does this card win the trick as it lies now? */
const takesNow = (v: PlayerView, c: Card) => { const t = [...v.currentTrick, { playerId: v.you!, card: c }]; return trickWinnerIndex(t, v.trump.suit) === t.length - 1; };
const takesForSure = (v: PlayerView, c: Card) => takesNow(v, c) && (c.kind === 'wizard' || v.currentTrick.length === v.players.length - 1);

export function frown(v: PlayerView, cardId: string): string | null {
  const c = cardOf(v, cardId);
  const others = v.legalCardIds.filter((id) => id !== cardId).map((id) => cardOf(v, id));
  if (!others.length) return null;
  const me = v.players.find((p) => p.id === v.you)!;
  const need = (me.playBid ?? 0) - me.tricksWon;
  const left = me.handCount;
  const losesForSure = (x: Card) => v.currentTrick.length > 0 && !takesNow(v, x);
  if (need <= 0 && takesForSure(v, c) && (others.some(losesForSure) || (v.currentTrick.length === 0 && others.some((x) => x.kind !== 'wizard')))) return need === 0 ? 'over' : 'over again';
  if (need > 0 && need <= left) {
    if (need === left && !takesNow(v, c) && others.some((x) => takesForSure(v, x))) return 'quits';
    if (c.kind === 'wizard' && !takesNow(v, c) && others.some((x) => x.kind !== 'wizard')) return 'under';
    if (c.kind === 'wizard' && takesNow(v, c) && v.currentTrick.length === v.players.length - 1 && others.some((x) => x.kind !== 'wizard' && takesNow(v, x))) return 'waste';
    if (c.kind === 'jester' && others.some((x) => x.kind !== 'jester')) return 'jester';
  }
  return null;
}

export const SUIT_NAMES: Record<string, string> = { hearts: 'Crimson', diamonds: 'Gold', spades: 'Azure', clubs: 'Verdant', white: 'Pearl', black: 'Onyx' };
export const say = (c: Card): string => (c.kind === 'number' ? `${SUIT_NAMES[c.suit]} ${c.rank}` : cardLabel(c));

export type Found = {
  mode: string; seed: number; at: number; round: number; cards: number; kind: string; who: string; phase: string;
  did: string; better: string; cost: number; se: number; each: [number, number];
  hand: string; trump: string; trick: string; bids: string; wild?: string | null;
};
const describe = (m: Moment) => {
  const { view: v } = m;
  const n = v.players.length; const me = v.players.findIndex((p) => p.id === v.you);
  return {
    hand: sortHand(v.hand).map(say).join(', ') + (v.hiddenCount ? ` + ${v.hiddenCount} face down` : ''),
    trump: v.trump.suit ? SUIT_NAMES[v.trump.suit]! : `none (${v.trump.card ? say(v.trump.card) : 'no card'} turned up)`,
    trick: v.currentTrick.map((p) => `${p.playerId}: ${say(p.card)}`).join(', ') || '(leads)',
    bids: v.players.map((_, k) => { const p = v.players[(me + k) % n]!; return `${p.id}${k ? '' : ' (me)'} ${p.bid === null ? '-' : `${p.tricksWon}/${p.playBid}`}`; }).join(', '),
    wild: v.wild,
  };
};

/** Judges a decision. Null if there was nothing to decide. */
export function judge(m: Moment, worlds: number, rng: () => number): { v: Verdict; names: string[]; kind: string } | null {
  const { s, view, move } = m;
  if (move.type === 'play') {
    if (view.legalCardIds.length < 2) return null;
    return { v: new Judge(s, view, rng).cards(view.legalCardIds, move.cardId, worlds), names: view.legalCardIds.map((id) => say(cardOf(view, id))), kind: frown(view, move.cardId) ?? 'card' };
  }
  if (move.type === 'bid') {
    const placed = view.players.filter((p) => p.bid !== null);
    const no = view.config.forbidBidSumEqualsHandSize && placed.length === view.players.length - 1 ? view.handSize - placed.reduce((a, p) => a + p.bid!, 0) : -1;
    const options = Array.from({ length: view.handSize + 1 }, (_, i) => i).filter((b) => b !== no && Math.abs(b - move.bid) <= 4);
    const v = new Judge(s, view, rng).bids(options, move.bid, worlds);
    const far = Math.abs(options[v.best]! - move.bid) >= 2;
    return { v, names: options.map((b) => `bid ${b}`), kind: move.bid < view.hand.filter((c) => c.kind === 'wizard').length ? 'low' : far ? 'far' : 'bid' };
  }
  if (move.type === 'adjustBid' || move.type === 'skipAdjust') {
    const options: ({ target: string; delta: number } | null)[] = [null];
    for (const p of view.players) for (const delta of [-2, -1, 1, 2]) if (!viewAdjustError(view, p.id, delta)) options.push({ target: p.id, delta });
    const at = move.type === 'skipAdjust' ? 0 : options.findIndex((o) => o?.target === move.target && o.delta === move.delta);
    const { ahead } = new Judge(s, view, rng).pushes(options, at, worlds, ownShift(view.config));
    // A push is silly if leaving the bids alone was better.
    if (at > 0) { const cost = ahead.mean[0]! - ahead.mean[at]!; return { v: { ...ahead, cost, best: 0 }, names: options.map((o) => (o ? `${o.target} ${o.delta}` : 'leave it')), kind: 'push' }; }
    return { v: ahead, names: options.map((o) => (o ? `${o.target} ${o.delta}` : 'leave it')), kind: 'no push' };
  }
  if (move.type === 'chooseTrump') {
    return { v: judgeTrump(s, view, move.suit, worlds, rng), names: deckSuits(view.config.deck).map((x) => SUIT_NAMES[x]!), kind: 'trump' };
  }
  return null;
}
export const didWhat = (v: PlayerView, m: BotMove): string => m.type === 'play' ? say(cardOf(v, m.cardId)) : m.type === 'bid' ? `bid ${m.bid}` : m.type === 'adjustBid' ? `${m.target} ${m.delta}` : m.type === 'skipAdjust' ? 'leave it' : m.type === 'chooseTrump' ? SUIT_NAMES[m.suit]! : m.type;

/** The same moment with other hidden cards, another deck and other secret bets: nothing the player could tell apart. */
export function otherWorld(m: Moment, rng: () => number): GameState {
  const j = new Judge(m.s, m.view, rng);
  j.world();
  const hands = j.asCards();
  const s = structuredClone(m.s);
  const used = new Set([...hands.flat(), ...m.seen, ...s.currentTrick.map((p) => p.card), ...(s.trump.card ? [s.trump.card] : [])].map((c) => c.id));
  const visible = new Set(m.view.hand.map((c) => c.id));
  s.players.forEach((p, i) => { s.hands[p.id] = p.id === m.id && !m.view.hiddenCount ? s.hands[p.id]! : hands[i]!; });
  if (m.view.hiddenCount) {
    // Its own hand keeps its order: the open cards where they lay, other cards face down between them.
    const down = hands[s.players.findIndex((p) => p.id === m.id)]!.filter((c) => !visible.has(c.id));
    s.hands[m.id] = [...m.view.hand, ...down];
    s.hidden![m.id] = down.map((c) => c.id);
  }
  for (const [id, cards] of Object.entries(m.view.othersHidden)) s.hands[id] = [...cards, ...s.hands[id]!.filter((c) => !cards.some((d) => d.id === c.id))];
  s.stock = [...(s.trump.card ? [s.trump.card] : []), ...j.deck.filter((c) => !used.has(c.id))];
  s.seed = (s.seed ^ 0x5eed) >>> 0;
  if (s.sideBets) for (const p of s.players) if (p.id !== m.id && s.sideBets[p.id]) s.sideBets[p.id] = { target: m.id, tricks: 0 };
  return s;
}

// ---- playing and collecting --------------------------------------------------------------------------

type Tally = { decisions: number; frowns: Record<string, number>; judged: Record<string, number>; silly: Record<string, number>; sample: Record<string, { n: number; cost: number; bad: number }>; points: number; seats: number; exact: number };
type Duel = { n: number; differ: number; medium: number; hard: number; worse: number };
export type Report = { mode: string; games: number; by: Record<string, Tally>; found: Found[]; slow: { ms: number; seed: number; at: number; who: string; phase: string; legal: number; cards: number }[]; time: Record<string, { n: number; ms: number; max: number }>; secrets: { tried: number; view: number; move: number }; duel: Duel; bets: Record<string, { n: number; hit: number; bad: number }> };

const JUDGED = 160;
export function collect(mode: (typeof MODES)[number], games: number, shard = 0, shards = 1): Report {
  const rep: Report = { mode: mode.name, games: 0, by: {}, found: [], slow: [], time: {}, secrets: { tried: 0, view: 0, move: 0 }, duel: { n: 0, differ: 0, medium: 0, hard: 0, worse: 0 }, bets: {} };
  for (let seed = 1 + shard; seed <= games; seed += shards) {
    rep.games++;
    const dice = createRng(roundSeed(seed, 0x51117)); // the judge's own, so that the games stay as they are
    const end = walk(mode, seed, (m) => {
      const who = m.seat.kind;
      const t = (rep.by[who] ??= { decisions: 0, frowns: {}, judged: {}, silly: {}, sample: {}, points: 0, seats: 0, exact: 0 });
      t.decisions++;
      const key = `${m.seat.level} ${m.move.type}`;
      const time = (rep.time[key] ??= { n: 0, ms: 0, max: 0 });
      time.n++; time.ms += m.ms; time.max = Math.max(time.max, m.ms);
      rep.slow.push({ ms: m.ms, seed, at: m.at, who, phase: m.s.phase, legal: m.view.legalCardIds.length, cards: m.view.handSize });
      if (rep.slow.length > 1000) rep.slow = rep.slow.sort((a, b) => b.ms - a.ms).slice(0, 100);
      if (m.move.type === 'callCoin') return;

      // Would it do the same if the cards it can't see were others?
      if (dice() < 0.002) {
        rep.secrets.tried++;
        const twin = getPlayerView(otherWorld(m, dice), m.id);
        const sorted = (v: PlayerView) => ({ ...v, history: [], hand: [...v.hand].sort((a, b) => a.id.localeCompare(b.id)), legalCardIds: [...v.legalCardIds].sort(), othersHidden: Object.fromEntries(Object.entries(v.othersHidden).map(([k, c]) => [k, [...c].sort((a, b) => a.id.localeCompare(b.id))])) });
        if (!isDeepStrictEqual(sorted(twin), sorted(m.view))) rep.secrets.view++;
        const again = (v: PlayerView) => chooseBotMove(v, m.seat.level, { rng: createRng(99), seen: m.seen, persona: m.seat.persona });
        if (!isDeepStrictEqual(again({ ...m.view }), again({ ...twin, hand: m.view.hand, legalCardIds: m.view.legalCardIds, othersHidden: m.view.othersHidden, history: m.view.history }))) rep.secrets.move++;
      }

      const why = m.move.type === 'play' ? frown(m.view, m.move.cardId) : m.move.type === 'bid' && m.move.bid < m.view.hand.filter((c) => c.kind === 'wizard').length ? 'low' : m.move.type === 'adjustBid' ? 'push' : m.move.type === 'chooseTrump' ? 'trump' : null;
      if (why) t.frowns[why] = (t.frowns[why] ?? 0) + 1;
      const rare = m.move.type === 'play' ? 0.006 : m.move.type === 'bid' ? 0.03 : 0.05;
      const sampled = dice() < rare;
      const wanted = why && (m.seat.level === 'easy' ? dice() < 0.1 : why === 'jester' || why === 'push' ? dice() < 0.2 : true);
      if (m.move.type === 'bid' && m.move.sideBet && dice() < 0.25) {
        const p = new Judge(m.s, m.view, dice).bet(m.move.bid, m.move.sideBet, JUDGED);
        const b = (rep.bets[who] ??= { n: 0, hit: 0, bad: 0 });
        b.n++; b.hit += p;
        if (p < 0.33) { b.bad++; if (m.seat.level !== 'easy' || p < 0.1) rep.found.push({ mode: mode.name, seed, at: m.at, round: m.s.round, cards: m.view.handSize, kind: 'bet', who, phase: 'bidding', did: `bets that ${m.move.sideBet.target} wins ${m.move.sideBet.tricks} (comes true ${Math.round(100 * p)}%)`, better: 'no bet', cost: 10 - 20 * p, se: 0, each: [0, 0], ...describe(m) }); }
      }
      if (sampled && m.move.type === 'play' && m.view.legalCardIds.length > 1 && !mode.boss) {
        // The same spot for a medium and a hard bot.
        const [a, b] = (['medium', 'hard'] as const).map((level) => (chooseBotMove(m.view, level, { rng: dice, seen: m.seen }) as { cardId: string }).cardId) as [string, string];
        const v = new Judge(m.s, m.view, dice).cards(m.view.legalCardIds, a, JUDGED);
        const d = v.mean[m.view.legalCardIds.indexOf(b)]! - v.mean[m.view.legalCardIds.indexOf(a)]!;
        const top = Math.max(...v.mean);
        rep.duel.n++;
        if (a !== b) rep.duel.differ++;
        rep.duel.medium += top - v.mean[m.view.legalCardIds.indexOf(a)]!;
        rep.duel.hard += top - v.mean[m.view.legalCardIds.indexOf(b)]!;
        if (d < -5) rep.duel.worse++;
      }
      if (!sampled && !wanted) return;
      const j = judge(m, m.move.type === 'chooseTrump' ? 80 : JUDGED, dice);
      if (!j) return;
      const { v, kind } = j;
      const bad = v.cost >= 5 && v.cost >= 3 * v.se && v.each[0] > 0 && v.each[1] > 0;
      if (sampled) { const x = (t.sample[m.move.type] ??= { n: 0, cost: 0, bad: 0 }); x.n++; x.cost += v.cost; if (bad) x.bad++; }
      if (wanted) { t.judged[why] = (t.judged[why] ?? 0) + 1; if (bad) t.silly[why] = (t.silly[why] ?? 0) + 1; }
      if (bad && (m.seat.level !== 'easy' || v.cost >= 15)) {
        rep.found.push({ mode: mode.name, seed, at: m.at, round: m.s.round, cards: m.view.handSize, kind, who, phase: m.s.phase, did: didWhat(m.view, m.move), better: j.names[v.best]!, cost: v.cost, se: v.se, each: v.each, ...describe(m) });
      }
    });
    if (!mode.boss) for (const r of end.history) end.players.forEach((p, i) => { const t = rep.by[LEVELS[(i + seed) % 4]!]!; t.seats++; t.points += r.scoreDelta[p.id]!; if (r.bids[p.id] === r.tricksWon[p.id]) t.exact++; });
  }
  rep.slow = rep.slow.sort((a, b) => b.ms - a.ms).slice(0, 100);
  rep.found = rep.found.sort((a, b) => b.cost - a.cost).slice(0, 1500);
  return rep;
}

/** A closer look: many more deals, and the rest of the round played by real hard bots who don't know the cards either. */
export function closer(m: Moment, worlds = 2000, played = 60): { text: string; ids: string[]; byBots: number[]; v: Verdict | null } {
  const rng = createRng(4242);
  const j = judge(m, worlds, rng);
  const d = describe(m);
  const lines = [`${m.seat.kind} bot, round ${m.s.round} (${m.view.handSize} cards), ${m.s.phase}${d.wild ? `, wheel: ${d.wild}` : ''}`, `  hand ${d.hand}`, `  trump ${d.trump}; trick ${d.trick}`, `  tricks/bid ${d.bids}`, `  did: ${didWhat(m.view, m.move)}`];
  const byBots: number[] = [];
  if (j && m.move.type === 'play') {
    const judgeOf = new Judge(m.s, m.view, rng);
    const total = m.view.legalCardIds.map(() => 0);
    for (let w = 0; w < played; w++) {
      judgeOf.world();
      const hands = judgeOf.asCards();
      m.view.legalCardIds.forEach((cardId, o) => {
        let s = structuredClone(m.s);
        s.players.forEach((p, i) => { if (p.id !== m.id) s.hands[p.id] = hands[i]!; });
        const step = applyAction(s, { type: 'play', playerId: m.id, cardId });
        if (!step.ok) throw new Error(step.error.message);
        s = step.state;
        const dice = createRng(1000 + w);
        while (s.phase === 'playing') {
          const id = currentPlayerId(s)!;
          const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'hard', { rng: dice, seen: cardsPlayedThisRound(s) })!, playerId: id });
          if (!r.ok) throw new Error(r.error.message);
          s = r.state;
        }
        const team = m.view.players.find((p) => p.id === m.id)!.team;
        for (const p of m.view.players) if (p.id === m.id || (team !== null && p.team === team)) total[o]! += s.history.at(-1)!.scoreDelta[p.id]!;
      });
    }
    byBots.push(...total.map((x) => x / played));
  }
  if (j) j.names.forEach((name, i) => lines.push(`    ${name.padEnd(14)} ${j.v.mean[i]!.toFixed(1).padStart(7)}${byBots.length ? `   with hard bots ${byBots[i]!.toFixed(1)}` : ''}`));
  return { text: lines.join('\n'), ids: j?.names ?? [], byBots, v: j?.v ?? null };
}

export function find(name: string, seed: number, at: number): Moment {
  const mode = MODES.find((m) => m.name === name);
  if (!mode) throw new Error(`no mode ${name}: ${MODES.map((m) => m.name).join(' | ')}`);
  let hit: Moment | null = null;
  walk(mode, seed, (m) => { if (m.at === at) hit = m; }, at);
  return hit!;
}

if (process.argv[1]?.endsWith('silly.ts')) {
  const [what, ...a] = process.argv.slice(2);
  if (what === 'show') console.log(closer(find(a[0]!, Number(a[1]), Number(a[2]))).text);
  if (what === 'run') {
    const [shard, shards] = (a[3] ?? '0/1').split('/').map(Number) as [number, number];
    const reports: Report[] = [];
    for (const mode of MODES) {
      if (!new RegExp(a[1] ?? '.').test(mode.name)) continue;
      const t = performance.now();
      reports.push(collect(mode, Number(a[0] ?? 2000), shard, shards));
      console.log(mode.name, `${((performance.now() - t) / 1000).toFixed(0)} s`);
      if (a[2]) writeFileSync(a[2], JSON.stringify(reports));
    }
  }
  if (what === 'sum') {
    const all = a.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as Report[]);
    const pct = (x: number, n: number, d = 1) => (n ? `${((100 * x) / n).toFixed(d)}%` : '-');
    console.log('| Mode | Bot | bid comes true | points a round | a card costs | silly cards (5+) | a bid costs | silly bids (5+) | frowned at, a game: over / under / waste / quits / low (cost 5+) |\n|---|---|---|---|---|---|---|---|---|');
    for (const mode of [...new Set(all.map((r) => r.mode))]) {
      const reps = all.filter((r) => r.mode === mode);
      const games = reps.reduce((x, r) => x + r.games, 0);
      for (const who of [...new Set(reps.flatMap((r) => Object.keys(r.by)))].sort()) {
        const ts = reps.map((r) => r.by[who]).filter((x): x is Tally => !!x);
        const sum = (f: (t: Tally) => number | undefined) => ts.reduce((x, t) => x + (f(t) ?? 0), 0);
        const smp = (k: string) => ({ n: sum((t) => t.sample[k]?.n), cost: sum((t) => t.sample[k]?.cost), bad: sum((t) => t.sample[k]?.bad) });
        const [c, b] = [smp('play'), smp('bid')];
        const kinds = ['over', 'under', 'waste', 'quits', 'low'].map((k) => { const f = sum((t) => t.frowns[k]); const jd = sum((t) => t.judged[k]); const sl = sum((t) => t.silly[k]); return `${(f / games).toFixed(2)} (${jd ? ((f / games) * (sl / jd)).toFixed(3) : 0})`; });
        console.log(`| ${mode} | ${who} | ${pct(sum((t) => t.exact), sum((t) => t.seats), 0)} | ${(sum((t) => t.points) / (sum((t) => t.seats) || 1)).toFixed(1)} | ${(c.cost / (c.n || 1)).toFixed(2)} | ${pct(c.bad, c.n)} | ${(b.cost / (b.n || 1)).toFixed(2)} | ${pct(b.bad, b.n)} | ${kinds.join(' / ')} |`);
      }
      const d = reps.reduce((x, r) => ({ n: x.n + r.duel.n, differ: x.differ + r.duel.differ, medium: x.medium + r.duel.medium, hard: x.hard + r.duel.hard, worse: x.worse + r.duel.worse }), { n: 0, differ: 0, medium: 0, hard: 0, worse: 0 });
      const s = reps.reduce((x, r) => ({ tried: x.tried + r.secrets.tried, view: x.view + r.secrets.view, move: x.move + r.secrets.move }), { tried: 0, view: 0, move: 0 });
      console.log(`    ${mode}: ${games} games; same spot: ${d.n}, other card ${pct(d.differ, d.n, 0)}, costs medium ${(d.medium / d.n).toFixed(2)} hard ${(d.hard / d.n).toFixed(2)}, hard 5+ worse ${pct(d.worse, d.n, 2)}; other hidden cards: ${s.tried} tried, ${s.view} other views, ${s.move} other moves`);
      for (const k of ['push', 'trump']) for (const who of ['easy', 'medium', 'hard']) { const ts = reps.map((r) => r.by[who]).filter(Boolean) as Tally[]; const g = (f: 'frowns' | 'judged' | 'silly') => ts.reduce((x, t) => x + (t[f][k] ?? 0), 0); if (g('frowns')) console.log(`      ${who} ${k}: ${g('frowns')}, judged ${g('judged')}, silly ${g('silly')}`); }
      const bets = reps.flatMap((r) => Object.entries(r.bets));
      for (const who of [...new Set(bets.map(([w]) => w))]) { const x = bets.filter(([w]) => w === who).map(([, y]) => y); const n = x.reduce((p, y) => p + y.n, 0); console.log(`      ${who} side bets judged ${n}: come true ${pct(x.reduce((p, y) => p + y.hit, 0), n, 0)}, below one in three ${pct(x.reduce((p, y) => p + y.bad, 0), n)}`); }
    }
    const time: Record<string, { n: number; ms: number; max: number }> = {};
    for (const r of all) for (const [k, t] of Object.entries(r.time)) { const x = (time[k] ??= { n: 0, ms: 0, max: 0 }); x.n += t.n; x.ms += t.ms; x.max = Math.max(x.max, t.max); }
    console.log('\nTime per decision:');
    for (const [k, t] of Object.entries(time).sort()) console.log(`  ${k.padEnd(20)} ${t.n} times, ${(t.ms / t.n).toFixed(2)} ms, at most ${t.max.toFixed(0)} ms`);
    const slow = all.flatMap((r) => r.slow.map((x) => ({ ...x, mode: r.mode }))).sort((x, y) => y.ms - x.ms).slice(0, 100);
    console.log(`  the slowest hundred: ${slow[99]?.ms.toFixed(0)} to ${slow[0]?.ms.toFixed(0)} ms`);
    for (const x of slow.slice(0, 10)) console.log(`    ${x.ms.toFixed(0)} ms ${x.mode} seed ${x.seed} decision ${x.at} ${x.who} ${x.phase} legal ${x.legal} of ${x.cards}`);
  }
}
