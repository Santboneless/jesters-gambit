import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS, BOSSES, BOSS_ID, YOU_ID, achieved, applyAction, applyExtremeAction, bossAt, bossById, battleDuel, battlePlayers, battleStars, battleState, catchUp, chooseBotMove, chooseExtremeBotMove, createBattle, createConfig, createExtremeConfig,
  createExtremeGame, createGame, createRng, createRoadFight, currentPlayerId, everHad, extremeCurrentPlayer, gameOf, getExtremeView, getPlayerView, isHidden, noStats, nothingYet, proven, readAchieved, roadBattle, roadBoss, scoreForRound, wayTo, witness,
  KEEPSAKES, KEEPSAKE_IDS, HONOUR_GROUPS, FOUND, MAGIC_WORD, find, WHERE,
} from '../src/index.ts';
import type { Achieved, AchievementId, BossId, Card, CompletedTrick, Difficulty, ExtremeState, FoundId, GameState, KeepsakeId, Modifiers, Past, RoadRound, RoundResult, Seen, Suit, Where } from '../src/index.ts';
import { jes, num, players, wiz } from './helpers.ts';

const past = (more: Partial<Past> = {}): Past => ({ stats: noStats(), story: {}, streak: { now: 0, best: 0 }, days: [], ...more });
const seen = (s: GameState | ExtremeState, more: Partial<Seen> = {}): Seen => ({ id: 'g1', against: 'bots', view: 'kind' in s ? getExtremeView(s, 'p0') : getPlayerView(s, 'p0'), ...more });

// ---- one round, played by the engine -------------------------------------------------------------
type Hand = readonly Card[];
/** Everybody plays their cards in the order given; p0 leads. The engine refuses what the rules don't allow. Stops after `cards` cards. */
function round(hands: readonly Hand[], bids: readonly number[], opts: { trump?: Suit | null; cards?: number; modifiers?: Partial<Modifiers> } = {}): GameState {
  const n = hands.length;
  let s = createGame({ players: players(n), config: createConfig({ playerCount: n, hands: [hands[0]!.length], firstDealer: n - 1, ...(opts.modifiers ? { modifiers: opts.modifiers } : {}) }), seed: 1 });
  s = { ...s, hands: Object.fromEntries(hands.map((h, i) => [`p${i}`, [...h]])), trump: { card: null, suit: opts.trump ?? null, decidedBy: null, eachTrickLead: !opts.trump } };
  const step = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  };
  bids.forEach((bid, i) => step({ type: 'bid', playerId: `p${i}`, bid }));
  for (let left = opts.cards ?? n * hands[0]!.length; left > 0; left--) step({ type: 'play', playerId: currentPlayerId(s)!, cardId: s.hands[currentPlayerId(s)!]![0]!.id });
  return s;
}
const low = (suit: Suit, ...ranks: number[]) => ranks.map((r) => num(suit, r));
/** p0 has the clubs from 13 down, the others have none of them: p0 wins every trick. */
const sweep = (cards: number, seats = 4): Hand[] => (['clubs', 'hearts', 'spades', 'diamonds'] as const).slice(0, seats).map((suit, i) => low(suit, ...Array.from({ length: cards }, (_, k) => (i ? 1 + k : 13 - k))));

// ---- whole games, from their results -------------------------------------------------------------
/** Rounds of three players: [bid, won] of p0, and what p1 and p2 have in all after the round. */
function history(...mine: [bid: number, won: number, p1: number, p2: number][]): RoundResult[] {
  let total = 0;
  return mine.map(([bid, won, p1, p2], i) => {
    const delta = bid === won ? 20 + 10 * won : -10 * Math.abs(bid - won);
    total += delta;
    return { round: i + 1, dealer: 'p0', trumpSuit: null, bids: { p0: bid, p1: 0, p2: 0 }, tricksWon: { p0: won, p1: i + 1 - won, p2: 0 }, scoreDelta: { p0: delta, p1: 0, p2: 0 }, totals: { p0: total, p1, p2 } };
  });
}
function ended(rounds: RoundResult[], modifiers: Partial<Modifiers> = {}, more: Partial<GameState> = {}): GameState {
  const s = createGame({ players: players(3), config: createConfig({ playerCount: 3, rounds: rounds.length, modifiers }), seed: 1 });
  return { ...s, phase: 'gameOver', round: rounds.length, bids: rounds.at(-1)!.bids, history: rounds, scores: rounds.at(-1)!.totals, ...more };
}
/** Won with 100 to 60 and 50. One bid of four was wrong. */
const WON = history([0, 0, 20, 20], [1, 1, 30, 30], [2, 1, 40, 40], [3, 3, 60, 50]);
const LOST = history([0, 0, 20, 20], [1, 1, 30, 30], [2, 1, 40, 40], [3, 3, 200, 50]);
const DUEL = { players: ['p0', 'p1'], callers: [], others: [], tosses: [], winner: 'p0' };

/** Sealed Fate, one round: what p0 took, and what was left of it. */
function sealed(took: number, left: number, doomsayer: string | null = null): ExtremeState {
  const s = createExtremeGame({ players: players(3), config: createExtremeConfig(3), seed: 1 });
  const seals = (n: number, black = 0) => ({ colours: { hearts: n }, white: 0, black });
  const mine = 3 * left;
  return { ...s, phase: 'roundOver', history: [{ round: 1, magician: doomsayer, predicted: { p0: seals(took), p1: seals(1), p2: seals(1) }, left: { p0: seals(0, left), p1: seals(1), p2: seals(1) }, tricksWon: { p0: took, p1: 8, p2: 7 - took }, penalty: { p0: mine, p1: 2, p2: 2 }, totals: { p0: mine, p1: 2, p2: 2 } }] };
}
const beatenAll = (level: 'easy' | 'medium' | 'hard' | 'challenge' = 'medium', stars = 1): Past['story'] => Object.fromEntries(BOSSES.filter((b) => !b.secret).map((b) => [b.id, { stars: { [level]: stars } }]));
const battle = (boss: NonNullable<Seen['battle']>['boss'], level: NonNullable<Seen['battle']>['level'], stars: number | null, run?: NonNullable<Seen['battle']>['run']): Partial<Seen> => ({ against: 'bosses', battle: { boss, level, stars, ...(run ? { run } : {}) } });
const bidsHit = (bid: number, hits: number): Past => { const s = noStats(); s.bots.bids = Array.from({ length: bid + 1 }, (_, i) => (i === bid ? [hits, 3] : [1, 3])); return past({ stats: s }); };
const tenth = (row: number): Past => past({ stats: { ...noStats(), row, longestRow: row } });
const MODES_BUT_ONE: Achieved = { have: {}, found: [], modes: ['halfBlind', 'teams', 'sideBets', 'chaos', 'wild', 'stacked', 'extreme'] };


// ---- battles, from what everybody bid and won ------------------------------------------------------
/** One round: [bid, won] of you, the boss, and the others in the order of their seats. */
type Deal = readonly (readonly [bid: number, won: number])[];
const rounds = (ids: readonly string[], deals: readonly Deal[], more: Partial<RoundResult> = {}): RoundResult[] => {
  const totals = Object.fromEntries(ids.map((id) => [id, 0]));
  return deals.map((deal, i) => {
    const by = <T>(f: (d: readonly [number, number], id: string) => T) => Object.fromEntries(ids.map((id, k) => [id, f(deal[k] ?? [0, 0], id)]));
    const scoreDelta = by(([bid, won]) => scoreForRound(bid, won));
    for (const id of ids) totals[id]! += scoreDelta[id]!;
    return { round: i + 1, dealer: 'you', trumpSuit: null, bids: by(([bid]) => bid), tricksWon: by(([, won]) => won), scoreDelta, totals: { ...totals }, ...more };
  });
};
/** A battle of the story that went like this, at its table. The others' order: you, the boss, then the rest. */
function battled(id: BossId, level: Difficulty, deals: readonly Deal[], more: Partial<RoundResult> = {}): Seen {
  const boss = bossAt(bossById(id), level);
  const s = createBattle(boss, 'Ana', 1, 0);
  const ids = [YOU_ID, BOSS_ID, ...s.players.map((p) => p.id).filter((p) => p !== YOU_ID && p !== BOSS_ID)];
  const history = rounds(ids, deals, more);
  const fight = battleState(boss, history);
  const view = getPlayerView({ ...s, history, round: history.length, phase: 'roundOver', completedTricks: [] }, YOU_ID);
  return { id: 'g1', against: 'bosses', view: fight.winner ? { ...view, phase: 'gameOver' } : view, battle: { boss: id, level, stars: fight.winner ? battleStars(fight) : null, fight } };
}
/** The same round again and again. */
const times = (n: number, deal: Deal): Deal[] => Array.from({ length: n }, () => deal);
/** A fight on the medium Road against Grik, who stands there with so many bosses beaten. */
function fought(kit: readonly KeepsakeId[], deals: readonly (Deal | [Deal, Partial<RoadRound>])[], { beaten = 0, life = 150, level = 'medium' as Difficulty, ...run }: { beaten?: number; life?: number; level?: Difficulty; rests?: number; points?: number } = {}): Seen {
  const boss = roadBoss('goblin', beaten, kit, level);
  const plain = deals.map((d) => (Array.isArray(d[1]) || d.length === 1 ? [d as Deal, {}] : d) as [Deal, Partial<RoadRound>]);
  const s = createRoadFight(boss, battlePlayers(boss, 'Ana'), 1, kit);
  const ids = [YOU_ID, BOSS_ID, ...s.players.map((p) => p.id).filter((p) => p !== YOU_ID && p !== BOSS_ID)];
  const history = rounds(ids, plain.map(([d]) => d));
  const none: CompletedTrick[] = [];
  const fight = roadBattle(boss, { life, beads: 0, burnt: 0, beaten, seed: 1 }, kit, history.map((result, i) => ({ result, tricks: none, ...plain[i]![1] })));
  const view = getPlayerView({ ...s, history, round: history.length, phase: 'roundOver', completedTricks: [] }, YOU_ID);
  const stars = fight.winner ? battleStars(fight) : null;
  return { id: 'g1', against: 'bosses', view: fight.winner ? { ...view, phase: 'gameOver' } : view, battle: { boss: 'goblin', level, stars, fight, run: { beaten: beaten + (stars ? 1 : 0), life: fight.you, road: level, kit, rests: 0, ...run } } };
}
/** Every boss of this road beaten, the last one now. */
const atTheEnd = (kit: readonly KeepsakeId[], rests = 0) => fought(kit, times(9, [[5, 5], [1, 0]]), { beaten: 5, level: 'easy', rests });
const shields: KeepsakeId[] = KEEPSAKES.filter((k) => k.kind === 'shield').map((k) => k.id);
const blades: KeepsakeId[] = KEEPSAKES.filter((k) => k.kind === 'blade').map((k) => k.id);

const times7: Hand[] = Array.from({ length: 6 }, (_, i) => low((['hearts', 'spades', 'diamonds'] as const)[i % 3]!, 1 + i));
/** The first so many of the sixteen are beaten. */
const beatenSome = (n: number, level: Difficulty = 'medium', stars = 1): Past['story'] => Object.fromEntries(Object.entries(beatenAll(level, stars)).slice(0, n));
/** What your side bets brought, round by round. */
const betting = (...points: number[]) => WON.map((r, i): RoundResult => ({ ...r, sideBets: { p0: { target: 'p1', tricks: 1, points: points[i]! } } }));
/** That battle, won with so much life left. */
const left = (you: number): Partial<Seen> => ({ battle: { boss: 'goblin', level: 'easy', stars: 1, fight: { you, blows: [] } } });
const endlessly = (beaten: number) => battle('lich', 'challenge', 1, { beaten, life: 40, road: 'endless' });

type Look = { table: Seen; before?: Past; kept?: Achieved };
/** For every achievement one table that brings it, and one that nearly does. */
const CASES: Record<Exclude<AchievementId, FoundId>, { earns: Look; misses: Look }> = {
  start: { earns: { table: seen(ended(LOST)) }, misses: { table: seen(ended(LOST, {}, { phase: 'roundOver' })) } },
  win: { earns: { table: seen(ended(WON)) }, misses: { table: seen(ended(LOST)) } },
  comeback: {
    // After two rounds of four p0 has less than both others.
    earns: { table: seen(ended(history([1, 0, 0, 0], [1, 0, 20, 30], [3, 3, 30, 40], [4, 4, 60, 50]))) },
    // Last only after the first round, or not alone.
    misses: { table: seen(ended(history([1, 0, 0, 0], [2, 2, 20, 30], [1, 0, 20, 80], [4, 4, 60, 50]))) },
  },
  dice: { earns: { table: seen(ended(WON, {}, { duel: DUEL })) }, misses: { table: seen(ended(WON, {}, { duel: { ...DUEL, winner: 'p1' } })) } },
  hard: {
    earns: { table: seen(round([[wiz()], low('hearts', 1), low('spades', 1), low('diamonds', 1)], [1, 1, 1, 1]), { bots: ['hard', 'hard', 'hard'] }) },
    misses: { table: seen(round([[wiz()], low('hearts', 1), low('spades', 1), low('diamonds', 1)], [1, 1, 1, 1]), { bots: ['hard', 'medium', 'hard'] }) },
  },
  clean: { earns: { table: seen(ended(history([0, 0, 20, 20], [1, 1, 30, 30], [2, 2, 40, 40], [3, 3, 60, 50]))) }, misses: { table: seen(ended(WON)) } },
  // Nine before this game; its last round makes it ten.
  row: { earns: { table: seen(ended(history([1, 1, 0, 0]))), before: tenth(9) }, misses: { table: seen(ended(history([1, 1, 0, 0]))), before: tenth(8) } },
  zero: {
    earns: { table: seen(round([low('hearts', 1, 2, 3, 4, 5, 6, 7, 8), [num('hearts', 9), ...low('clubs', 1, 2, 3, 4, 5, 6, 7)], [num('hearts', 10), ...low('spades', 1, 2, 3, 4, 5, 6, 7)]], [0, 0, 0])) },
    misses: { table: seen(round([low('hearts', 1, 2, 3, 4, 5, 6, 7), [num('hearts', 9), ...low('clubs', 1, 2, 3, 4, 5, 6)], [num('hearts', 10), ...low('spades', 1, 2, 3, 4, 5, 6)]], [0, 0, 0])) },
  },
  five: { earns: { table: seen(round(sweep(5), [5, 0, 0, 0])) }, misses: { table: seen(round(sweep(4), [4, 0, 0, 0])) } },
  all: { earns: { table: seen(round(sweep(3), [3, 0, 0, 0])) }, misses: { table: seen(round(sweep(2), [2, 0, 0, 0])) } },
  only: { earns: { table: seen(round(sweep(3), [3, 1, 1, 1])) }, misses: { table: seen(round(sweep(3), [3, 1, 0, 1])) } },
  everyone: { earns: { table: seen(round(sweep(6), [6, 0, 0, 0])) }, misses: { table: seen(round(sweep(6), [6, 0, 1, 0])) } },
  last: { earns: { table: seen(round(sweep(5), [5, 0, 0, 0])) }, misses: { table: seen(round(sweep(5), [4, 0, 0, 0])) } },
  one: { earns: { table: seen(round([low('clubs', 1), low('hearts', 13), low('spades', 13)], [1, 0, 0])) }, misses: { table: seen(round([low('clubs', 1), low('clubs', 2), low('spades', 13)], [1, 0, 0])) } },
  served: { earns: { table: seen(round([[wiz()], [wiz()], low('spades', 13)], [1, 0, 0])) }, misses: { table: seen(round([low('clubs', 1), [wiz()], [wiz()]], [1, 0, 0])) } },
  jester: { earns: { table: seen(round([[jes()], [jes()], [jes()]], [1, 0, 0])) }, misses: { table: seen(round([[jes()], [jes()], low('clubs', 1)], [1, 0, 0])) } },
  hats: { earns: { table: seen(round([low('clubs', 1), [wiz()], [wiz()], [wiz()]], [0, 0, 0, 0])) }, misses: { table: seen(round([low('clubs', 1), [wiz()], [wiz()], [jes()]], [0, 0, 0, 0])) } },
  fools: { earns: { table: seen(round([low('clubs', 1), [jes()], [jes()], [jes()]], [0, 0, 0, 0])) }, misses: { table: seen(round([low('clubs', 1), [jes()], [jes()], [wiz()]], [0, 0, 0, 0])) } },
  giant: { earns: { table: seen(round([low('clubs', 1), low('hearts', 13), low('spades', 2)], [1, 0, 0])) }, misses: { table: seen(round([low('clubs', 1), low('hearts', 12), low('spades', 2)], [1, 0, 0])) } },
  wedding: { earns: { table: seen(round([low('clubs', 1), low('hearts', 11), low('hearts', 12)], [0, 0, 0])) }, misses: { table: seen(round([low('clubs', 1), low('hearts', 11), low('spades', 12)], [0, 0, 0])) } },
  // The seventh mode; and one that is left in its last round.
  modes: { earns: { table: seen(ended(LOST, { doubleEdge: true })), kept: MODES_BUT_ONE }, misses: { table: seen(ended(LOST, { doubleEdge: true }, { phase: 'roundOver' })), kept: MODES_BUT_ONE } },
  sealed: { earns: { table: seen(sealed(3, 0)) }, misses: { table: seen(sealed(3, 1)) } },
  boss: { earns: { table: seen(ended(WON), battle('goblin', 'easy', 1)) }, misses: { table: seen(ended(WON), battle('goblin', 'easy', 0)) } },
  nine: {
    earns: { table: seen(ended(WON), battle('jester', 'easy', 1)), before: past({ story: beatenSome(8) }) },
    misses: { table: seen(ended(WON), battle('jester', 'easy', 1)), before: past({ story: { ...beatenSome(7), jester: { stars: { easy: 1 } }, lich: { stars: { hard: 0 } } } }) },
  },
  sixteen: {
    earns: { table: seen(ended(WON), battle('jester', 'easy', 1)), before: past({ story: { ...beatenAll(), jester: { stars: {} } } }) },
    misses: { table: seen(ended(WON), battle('jester', 'easy', 1)), before: past({ story: { ...beatenAll(), jester: { stars: {} }, lich: { stars: { hard: 0 } }, wizard: { stars: { easy: 1 } } } }) },
  },
  // The eighth with three stars, wherever it was; and the eighth, but with two.
  gold: {
    earns: { table: seen(ended(WON), battle('wizard', 'easy', 3)), before: past({ story: beatenSome(7, 'challenge', 3) }) },
    misses: { table: seen(ended(WON), battle('wizard', 'hard', 2)), before: past({ story: beatenSome(7, 'easy', 3) }) },
  },
  hardway: {
    earns: { table: seen(ended(WON), battle('jester', 'hard', 1)), before: past({ story: { ...beatenAll('challenge'), jester: { stars: { easy: 3 } } } }) },
    misses: { table: seen(ended(WON), battle('jester', 'medium', 3)), before: past({ story: { ...beatenAll('hard'), jester: { stars: { easy: 3 } } } }) },
  },
  stars: { earns: { table: seen(ended(WON), battle('witch', 'hard', 3)) }, misses: { table: seen(ended(WON), battle('witch', 'hard', 2)), before: past({ story: beatenAll('medium', 3) }) } },
  secret: { earns: { table: seen(ended(WON), battle('wizard', 'medium', 1)) }, misses: { table: seen(ended(WON), battle('wizard', 'medium', 0)), before: past({ story: beatenAll() }) } },
  // The third in one run; and the third at all, but the run has only two.
  run: { earns: { table: seen(ended(WON), battle('crusader', 'medium', 1, { beaten: 3, life: 90 })), before: past({ run: 2 }) }, misses: { table: seen(ended(WON), battle('witch', 'medium', 1, { beaten: 2, life: 90 })), before: past({ story: beatenAll(), run: 2 }) } },
  close: { earns: { table: seen(ended(WON), battle('goblin', 'medium', 1, { beaten: 1, life: 10 })) }, misses: { table: seen(ended(LOST), battle('goblin', 'medium', 0, { beaten: 0, life: 0 })) } },
  road: { earns: { table: seen(ended(WON), battle('jester', 'medium', 1, { beaten: 9, life: 40 })) }, misses: { table: seen(ended(WON), battle('jester', 'medium', 1)), before: past({ story: beatenAll(), run: 8 }) } },
  walked: { earns: { table: seen(ended(WON), battle('wizard', 'easy', 1, { beaten: 6, life: 40 })) }, misses: { table: seen(ended(WON), battle('lich', 'medium', 1, { beaten: 8, life: 40 })), before: past({ run: 8 }) } },
  fifteen: { earns: { table: seen(ended(WON), battle('wizard', 'challenge', 1, { beaten: 15, life: 40 })) }, misses: { table: seen(ended(WON), battle('wizard', 'hard', 1, { beaten: 12, life: 40 })), before: past({ walked: ['easy', 'medium'] }) } },
  crowd: { earns: { table: seen(round([[wiz()], ...times7], [1, 0, 0, 0, 0, 0, 0])) }, misses: { table: seen(round([[wiz()], ...times7.slice(1)], [1, 0, 0, 0, 0, 0])) } },
  robbed: {
    earns: { table: seen(round([[num('hearts', 13)], [num('clubs', 3)], [num('spades', 9)]], [1, 0, 0], { trump: 'clubs' })) },
    misses: { table: seen(round([[num('hearts', 13)], [num('clubs', 4)], [num('spades', 9)]], [1, 0, 0], { trump: 'clubs' })) },
  },
  mix: {
    earns: { table: seen(ended(WON, { doubleEdge: true, sideBets: true, wild: true })) },
    // The wheel has brought the side bets of the last round: that is no mode of this game.
    misses: { table: seen(ended(WON, { doubleEdge: true, sideBets: true, wild: true }, { wild: 'sideBets' })) },
  },
  bets: { earns: { table: seen(ended(betting(10, -10, 10, 10), { sideBets: true })) }, misses: { table: seen(ended(betting(10, -10, 10, 0), { sideBets: true })) } },
  // Grik has 130 life on Easy: at 40 a round the fourth is the last one, at 30 the fifth.
  quick: { earns: { table: battled('goblin', 'easy', times(4, [[2, 2], [1, 1]])) }, misses: { table: battled('goblin', 'easy', times(5, [[1, 1], [1, 1]])) } },
  promise: { earns: { table: battled('goblin', 'easy', times(5, [[1, 1], [1, 1]])) }, misses: { table: battled('goblin', 'easy', [[[1, 0], [1, 1]] as Deal, ...times(5, [[1, 1], [1, 1]])]) } },
  thread: { earns: { table: { ...battled('goblin', 'easy', times(4, [[2, 2], [1, 1]])), ...left(5) } }, misses: { table: { ...battled('goblin', 'easy', times(4, [[2, 2], [1, 1]])), ...left(6) } } },
  hundred: { earns: { table: battled('goblin', 'easy', [[[7, 7], [1, 0]]]) }, misses: { table: battled('goblin', 'easy', [[[7, 7], [0, 0]]]) } },
  revenge: {
    earns: { table: battled('goblin', 'easy', times(4, [[2, 2], [1, 1]])), before: past({ story: { goblin: { stars: {}, losses: 5 } } }) },
    misses: { table: battled('goblin', 'easy', times(4, [[2, 2], [1, 1]])), before: past({ story: { goblin: { stars: {}, losses: 4 }, witch: { stars: {}, losses: 9 } } }) },
  },
  broth: { earns: { table: battled('witch', 'easy', times(4, [[2, 2], [0, 3]])) }, misses: { table: battled('witch', 'easy', times(4, [[2, 2], [0, 2]])) } },
  heads: { earns: { table: battled('hydra', 'easy', times(4, [[2, 2], [0, 1], [1, 0], [2, 0]])) }, misses: { table: battled('hydra', 'easy', times(4, [[2, 2], [0, 1], [1, 0], [0, 0]])) } },
  // From the fifth round on every blow counts one and a half times: 60 make 90, 50 only 75.
  fire: { earns: { table: battled('dragon', 'easy', [...times(4, [[1, 0], [0, 1]] as Deal), [[4, 4], [1, 1]]]) }, misses: { table: battled('dragon', 'easy', [...times(4, [[1, 0], [0, 1]] as Deal), [[3, 3], [1, 1]]]) } },
  sword: {
    earns: { table: battled('crusader', 'easy', times(4, [[2, 2], [1, 1]]), { bidChanges: [{ by: BOSS_ID, target: YOU_ID, delta: 1 }] }) },
    misses: { table: battled('crusader', 'easy', times(4, [[2, 2], [1, 1]]), { bidChanges: [{ by: YOU_ID, target: BOSS_ID, delta: 1 }] }) },
  },
  mates: { earns: { table: battled('demon', 'easy', times(6, [[2, 2], [1, 1], [1, 1], [1, 1]])) }, misses: { table: battled('demon', 'easy', [0, 0, 1, 0, 0, 1, 0].map((k): Deal => [[2, 2], [1, 1], [1, 1 - k], [1, 1]])) } },
  guests: { earns: { table: battled('king', 'easy', times(4, [[2, 2], [1, 1], [1, 0], [1, 0], [1, 0]])) }, misses: { table: battled('king', 'easy', times(4, [[2, 2], [1, 1], [1, 0], [1, 0]])) } },
  dry: { earns: { table: battled('lich', 'easy', times(3, [[3, 3], [1, 1]])) }, misses: { table: battled('lich', 'easy', [[[2, 2], [1, 1]], [[1, 0], [1, 1]], ...times(3, [[3, 3], [1, 1]] as Deal)]) } },
  // 120 life; he rises with 72, and 60 × 1.5 is enough.
  encore: { earns: { table: battled('wizard', 'easy', [...times(3, [[2, 2], [1, 1]] as Deal), [[4, 4], [1, 1]]]) }, misses: { table: battled('wizard', 'easy', [...times(3, [[2, 2], [1, 1]] as Deal), [[2, 2], [1, 1]], [[2, 2], [1, 1]]]) } },
  single: { earns: { table: fought([], [[[3, 3], [1, 0]]]) }, misses: { table: fought([], times(2, [[1, 0], [2, 0]])) } },
  endless: { earns: { table: seen(ended(WON), endlessly(20)) }, misses: { table: seen(ended(WON), endlessly(19)), before: past({ run: 19 }) } },
  laurels: { earns: { table: seen(ended(LOST), battle('wizard', 'easy', 0, { beaten: 5, life: 0, points: 1750 })) }, misses: { table: seen(ended(LOST), battle('wizard', 'medium', 0, { beaten: 5, life: 0, points: 1750 })) } },
  norest: { earns: { table: atTheEnd(['stone', 'heart']) }, misses: { table: atTheEnd(['stone', 'heart'], 1) } },
  noshield: { earns: { table: atTheEnd(['stone', 'heart']) }, misses: { table: atTheEnd(['stone', 'net']) } },
  // The candle burns in the first round; without it the fight would be lost there.
  candle: { earns: { table: fought(['candle'], [[[2, 0], [1, 1]], [[5, 5], [1, 0]]], { life: 10 }) }, misses: { table: fought(['candle'], [[[2, 0], [1, 1]], [[5, 5], [1, 0]]], { life: 90 }) } },
  coinsave: { earns: { table: fought(['coin'], [[[[2, 0], [1, 1]], { coin: 'nothing' }], [[5, 5], [1, 0]]], { life: 10 }) }, misses: { table: fought(['coin'], [[[[2, 0], [1, 1]], { coin: 'nothing' }], [[5, 5], [1, 0]]], { life: 90 }) } },
  coinloss: { earns: { table: fought(['coin'], [[[[2, 0], [1, 1]], { coin: 'double' }]], { life: 60 }) }, misses: { table: fought(['coin'], [[[[2, 0], [1, 1]], { coin: 'double' }]], { life: 20 }) } },
  // 3 × 2 with the Glass Sword and the Hand Mirror; with only one of them less than five.
  times: { earns: { table: fought(['glass', 'mirror'], [[[3, 3], [3, 0]]]) }, misses: { table: fought(['glass'], [[[3, 3], [3, 0]]]) } },
  thousand: { earns: { table: fought(['glass', 'mirror', 'mirror', 'shell', 'shell'], [[[3, 3], [3, 0]]]) }, misses: { table: fought(['glass', 'mirror', 'mirror'], [[[3, 3], [3, 0]]]) } },
  alike: { earns: { table: fought([...shields.slice(0, 7), 'stone'], [[[1, 1], [1, 1]]]) }, misses: { table: fought([...shields.slice(0, 6), ...blades.slice(0, 6)], [[[1, 1], [1, 1]]]) } },
  found: { earns: { table: fought(['stone', 'pack', 'pack'], [[[1, 1], [1, 1]]]), kept: { ...nothingYet(), found: KEEPSAKE_IDS.slice(0, 24) } }, misses: { table: fought(['stone', 'purse'], [[[1, 1], [1, 1]]]), kept: { ...nothingYet(), found: KEEPSAKE_IDS.slice(0, 24) } } },
};
const at = ({ table, before = past(), kept = nothingYet() }: Look) => witness(kept, table, before);

describe('achievements (D-131)', () => {
  const byPlaying = ACHIEVEMENTS.map((x) => x.id).filter((id): id is Exclude<AchievementId, FoundId> => !(FOUND as readonly string[]).includes(id));
  for (const id of byPlaying) {
    test(`${id}: one table brings it, another just misses it`, () => {
      const { earns, misses } = CASES[id];
      const a = at(earns);
      assert.ok(achieved(a).includes(id), `has ${achieved(a)}`);
      assert.equal(a.have[id], gameOf(earns.table));
      assert.ok(!achieved(at(misses)).includes(id), `has ${achieved(at(misses))}`);
    });
  }

  test('the same view again, a reload or a second tab: nothing is new, and what is there keeps its game', () => {
    for (const { earns } of Object.values(CASES)) {
      const a = at(earns);
      const again = readAchieved(JSON.stringify(a));
      assert.deepEqual(again, a);
      const before = earns.before ?? past();
      assert.equal(witness(again, earns.table, before), again);
      assert.equal(witness(again, { ...earns.table, id: 'g2' }, before), again);
    }
  });

  test('easter eggs: found on a page once, no game takes them for its own', () => {
    for (const id of FOUND) {
      const x = ACHIEVEMENTS.find((a) => a.id === id)!;
      assert.ok('hint' in x, id);
      const a = find(nothingYet(), id);
      assert.deepEqual([achieved(a), achieved(a, 'g1:p0'), a.have], [[id], [], { [id]: '' }]);
      assert.equal(find(a, id), a);
      assert.deepEqual(achieved(witness(a, seen(ended(LOST)), past()), 'g1:p0'), ['start']);
    }
    assert.ok(MAGIC_WORD.length <= 20 && ACHIEVEMENTS.find((x) => x.id === 'magic')!.how.includes(MAGIC_WORD)); // a name has 20 letters
  });

  test('what older saves prove, and nothing they do not', () => {
    const of = (p: Partial<Past>) => proven(past(p));
    assert.deepEqual(of({}), []);
    const stats = noStats();
    // A bid of 0 that came true: nobody knows with how many cards.
    stats.bots = { games: 0, wins: 0, bids: [[4, 5], [3, 3]], bestRound: 30, bestGame: null };
    assert.deepEqual(of({ stats }), []);
    stats.people = { games: 2, wins: 0, bids: [], bestRound: null, bestGame: 40 };
    assert.deepEqual(of({ stats }), ['start']);
    stats.people.wins = 1;
    assert.deepEqual(of({ stats: { ...stats, longestRow: 10 } }), ['start', 'win', 'row']);
    // The statistics know what a bid was in the end, not whether the double-edged sword made it a 5 (#36).
    assert.deepEqual([proven(bidsHit(5, 1)), proven(bidsHit(5, 0)), proven(bidsHit(4, 3))], [[], [], []]);
    // The story is older than the statistics.
    assert.deepEqual(of({ story: { goblin: { stars: { easy: 2 } }, witch: { stars: {} } } }), ['start', 'win', 'boss']);
    assert.deepEqual(of({ story: { ...beatenAll('challenge', 3), wizard: { stars: { easy: 1 } } } }), ['start', 'win', 'boss', 'nine', 'sixteen', 'secret', 'stars', 'gold', 'hardway']);
    // Losses before a win, or after it? Nobody has written that down.
    assert.deepEqual(of({ story: { goblin: { stars: { easy: 1 }, losses: 9 } } }), ['start', 'win', 'boss']);
    assert.deepEqual(of({ run: 20, walked: ['easy'], best: { easy: { bosses: 6, points: 1749 }, endless: { bosses: 20, points: 30_000 } } }), ['run', 'road', 'walked', 'endless', 'laurels']);
    assert.deepEqual(of({ streak: { now: 0, best: 7 }, days: [{ hits: 3, rounds: 4 }] }), ['start']);
    assert.deepEqual(of({ streak: { now: 1, best: 1 }, days: [{ hits: 4, rounds: 4 }] }), ['start', 'clean']);
    // Written down without a game, so that no game takes it for its own.
    const a = catchUp(nothingYet(), past({ stats }));
    assert.deepEqual(a.have, { start: '', win: '' });
    assert.deepEqual(achieved(witness(a, seen(ended(history([0, 0, 0, 0], [2, 1, 0, 0]))), past({ stats })), 'g1:p0'), []);
    assert.equal(catchUp(a, past({ stats })), a);
  });

  test('statistics that start from zero take nothing away', () => {
    const a = catchUp(nothingYet(), tenth(10));
    assert.deepEqual(achieved(catchUp(a, past())), ['row']);
    assert.deepEqual(wayTo('row', a, past()), { done: 10, of: 10 });
  });

  test('rounds a bot played for you are not yours, and neither is a game it finished', () => {
    const table = seen(round(sweep(5), [5, 0, 0, 0]));
    assert.deepEqual(achieved(at({ table })).slice(0, 3), ['start', 'win', 'five']);
    assert.deepEqual(achieved(at({ table: { ...table, botRounds: [1] } })), []);
    // Away in round 3 of 4: the game is yours, but not every bid of it.
    const all = seen(ended(history([0, 0, 20, 20], [1, 1, 30, 30], [2, 2, 40, 40], [3, 3, 60, 50])), { botRounds: [3] });
    assert.deepEqual(achieved(at({ table: all })), ['start', 'win']);
  });

  test('teams: you win with your team, and points alone bring nothing back', () => {
    const four = (winner: 'p0' | 'p1') => {
      let s = round(sweep(1), [1, 0, 0, 0], { modifiers: { teams: true } });
      s = { ...s, scores: { p0: 0, p1: winner === 'p1' ? 90 : 10, p2: winner === 'p1' ? 10 : 90, p3: 0 } };
      return achieved(at({ table: seen(s) }));
    };
    assert.ok(four('p0').includes('win')); // p2 is the partner
    assert.ok(!four('p1').includes('win'));
  });

  test('a bid counts as you said it, not as the sword made it (#36)', () => {
    const pushed = (own: number, now: number, won: number, cards: number) => {
      const s = round(sweep(cards), [now, 0, 0, 0]);
      const last = s.history.at(-1)!;
      return achieved(at({ table: seen({ ...s, history: [{ ...last, originalBids: { ...last.bids, p0: own }, tricksWon: { ...last.tricksWon, p0: won, p1: cards - won } }] }) }));
    };
    assert.ok(pushed(5, 5, 5, 5).includes('five'));
    assert.ok(pushed(5, 6, 6, 6).includes('five'));
    assert.ok(!pushed(4, 5, 5, 5).includes('five'));
    assert.ok(pushed(0, 0, 0, 8).includes('zero'));
    assert.ok(!pushed(1, 0, 0, 8).includes('zero'));
  });

  test('teams: the coin tossed by one of you is won by both (#34)', () => {
    const tie = round(sweep(1), [1, 0, 0, 0], { modifiers: { teams: true } });
    const s: GameState = { ...tie, phase: 'gameOver', scores: { p0: 20, p1: 20, p2: 0, p3: 0 }, duel: { ...DUEL, players: ['p2', 'p1'], winner: 'p2' } };
    assert.ok(achieved(at({ table: seen(s) })).includes('dice')); // p2 is the partner
    assert.ok(!achieved(at({ table: seen({ ...s, duel: { ...s.duel!, winner: 'p1' } }) })).includes('dice'));
  });

  test('teams: your partner is none of the three hard bots you beat (#34)', () => {
    const hands = (n: number): Hand[] => [[wiz()], ...Array.from({ length: n - 1 }, (_, i) => low((['hearts', 'spades', 'diamonds'] as const)[i % 3]!, 1 + i))];
    const beat = (bots: NonNullable<Seen['bots']>) => achieved(at({ table: seen(round(hands(bots.length + 1), Array(bots.length + 1).fill(1), { modifiers: { teams: true } }), { bots }) }));
    const four = beat(['hard', 'hard', 'hard']);
    assert.ok(four.includes('win') && !four.includes('hard'));
    assert.ok(beat(['hard', 'hard', 'easy', 'hard', 'hard']).includes('hard')); // p3 is the partner
    assert.ok(!beat(['hard', 'easy', 'hard', 'hard', 'hard']).includes('hard'));
  });

  test('two seats of one table on one device: what one brought is not the other\'s (#34)', () => {
    const won = ended(WON);
    const a = witness(witness(nothingYet(), seen(won), past()), { ...seen(won), view: getPlayerView(won, 'p1') }, past());
    assert.ok(achieved(a, 'g1:p0').includes('win'));
    assert.ok(!achieved(a, 'g1:p1').includes('win'));
  });

  test("chaos: somebody else plays your bid, so it is nobody's trick of yours; the bid itself counts for the whole game", () => {
    const s = round(sweep(5), [5, 0, 0, 0], { modifiers: { chaos: true } });
    assert.deepEqual(achieved(at({ table: seen(s) })).filter((id) => ['five', 'all', 'only', 'everyone', 'last'].includes(id)), []);
    const rounds = history([0, 0, 20, 20], [1, 1, 30, 30], [2, 2, 40, 40], [3, 0, 50, 50]);
    rounds[3]!.chaos = { p0: { asBidder: 50, asHolder: 0 } };
    assert.ok(achieved(at({ table: seen(ended(rounds, { wild: true })) })).includes('clean'));
    rounds[3]!.chaos = { p0: { asBidder: 0, asHolder: 50 } };
    assert.ok(!achieved(at({ table: seen(ended(rounds, { wild: true })) })).includes('clean'));
  });

  test('modes: each once, in any order; the rule of the wheel is not one of them, and bosses do not count', () => {
    const off = { halfBlind: false, teams: false, sideBets: false, doubleEdge: false, doubleEdgeOnce: false, chaos: false };
    let a = witness(nothingYet(), seen(ended(LOST, { wild: true, sideBets: true }, { wild: 'chaos' })), past());
    assert.deepEqual(a.modes, ['sideBets', 'wild']);
    a = witness(a, seen(ended(LOST, { sideBets: true }), battle('sphinx', 'easy', 0)), past());
    a = witness(a, seen(ended(LOST, off)), past());
    assert.deepEqual(a.modes, ['sideBets', 'wild']);
    assert.deepEqual(wayTo('modes', a, past()), { done: 2, of: 8, left: ['Half-blind bidding', 'Teams', 'Double-edged sword', 'Absolute chaos', 'Stacked decks', 'Sealed Fate'] });
    const s = sealed(1, 1);
    a = witness(a, seen({ ...s, phase: 'gameOver', penalties: { p0: 3, p1: 2, p2: 2 } }), past());
    assert.deepEqual([a.modes, achieved(a)], [['sideBets', 'wild', 'extreme'], ['start']]);
  });

  test('Sealed Fate: the doomsayer takes no seals, and the fewest points win', () => {
    assert.deepEqual(achieved(at({ table: seen(sealed(3, 0, 'p0')) })), []);
    assert.deepEqual(achieved(at({ table: seen(sealed(2, 0)) })), []);
    assert.deepEqual(achieved(at({ table: seen({ ...sealed(3, 0), phase: 'gameOver', penalties: { p0: 0, p1: 2, p2: 2 } }) })), ['start', 'win', 'sealed']);
  });

  test('how far: from what is kept anyway', () => {
    const p = past({ stats: { ...noStats(), row: 4, longestRow: 8 }, story: { goblin: { stars: { easy: 3 } }, wizard: { stars: { easy: 1, hard: 3 } }, witch: { stars: { challenge: 2 } } }, run: 12, best: { endless: { bosses: 4, points: 900 } } });
    assert.deepEqual((['row', 'nine', 'sixteen', 'gold', 'hardway', 'road', 'endless', 'found', 'win'] as const).map((id) => wayTo(id, { ...nothingYet(), found: ['stone', 'coin'] }, p)), [
      { done: 4, of: 10 }, { done: 2, of: 9 }, { done: 2, of: 16 }, { done: 2, of: 8 }, { done: 1, of: 16 }, { done: 9, of: 9 }, { done: 4, of: 20 }, { done: 2, of: 25 }, null,
    ]);
    const secret = ACHIEVEMENTS.find((x) => x.id === 'secret')!;
    assert.deepEqual([isHidden(secret, nothingYet()), isHidden(secret, catchUp(nothingYet(), p)), isHidden(ACHIEVEMENTS[0], nothingYet())], [true, false, false]);
  });

  test('damaged data: what makes sense is kept, also what a newer version has added', () => {
    for (const bad of [null, '', '{', '7', 'null', '[]', '"x"', '{"have":[1],"modes":{}}', '{"have":null}']) assert.deepEqual(readAchieved(bad), nothingYet());
    const a = readAchieved('{"have":{"win":"g7","boss":3,"later":"g9"},"modes":["chaos","chess","halfBlind",2],"found":["coin","spoon","stone",1]}');
    assert.deepEqual(a, { have: { win: 'g7', later: 'g9' }, modes: ['halfBlind', 'chaos'], found: ['stone', 'coin'] });
    assert.deepEqual([achieved(a), achieved(a, 'g7'), achieved(a, 'g9')], [['win'], ['win'], []]);
    assert.equal(witness(a, seen(ended(LOST)), past()).have['later'], 'g9');
  });

  test('short names, every text ends like a sentence, and a few are hidden', () => {
    const list: readonly { id: string; name: string; how: string; hint?: string }[] = ACHIEVEMENTS;
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    assert.equal(new Set(list.map((x) => x.name)).size, list.length);
    for (const x of list) {
      assert.ok(x.name.length <= 24, x.name);
      for (const t of [x.how, x.hint ?? x.how]) assert.match(t, /^[A-Z].*\.$/);
    }
    assert.equal(list.filter((x) => x.hint).length, 12);
  });

  /** The same table, as it would be in another mode: with a battle, without the bots' strength, against people. */
  function as(where: Where, { table, before, kept }: Look): Look {
    const { bots, ...plain } = table;
    const battle = (run?: NonNullable<Seen['battle']>['run']): Seen => ({ ...table, against: 'bosses', battle: { boss: 'goblin', level: 'easy', stars: 1, fight: { you: 50, blows: [] }, ...(run ? { run } : {}) } });
    const there: Seen = where === 'story' ? battle() : where === 'road' ? battle({ beaten: 1, life: 50, kit: [], rests: 0, road: 'medium' }) : where === 'online' ? { ...table, against: 'people' } : where === 'free' ? table : plain;
    return { table: there, ...(before ? { before } : {}), ...(kept ? { kept } : {}) };
  }
  /** The table would count, but there is none like it: four players, never more than two odd rules, 7 cards in a week (apps/web/test/honours.test.ts looks at all of them). */
  const NEVER: Partial<Record<Where, readonly AchievementId[]>> = { daily: ['crowd', 'bets', 'mix', 'modes'], weekly: ['crowd', 'mix', 'zero'] };

  test('where each of them can be had is what the tables really give (D-208)', () => {
    const got = (id: keyof typeof CASES, where: Where) => achieved(at(as(where, CASES[id].earns))).includes(id);
    for (const x of ACHIEVEMENTS) {
      const where: readonly Where[] = x.where;
      assert.deepEqual(where, (Object.keys(WHERE) as Where[]).filter((w) => where.includes(w)), `${x.id}: once each, in their order`);
      if (x.group === 'eggs') assert.deepEqual(where, [], x.id);
      else if (x.group === 'story' || x.group === 'road') {
        assert.deepEqual(where, [x.group], x.id);
        const { battle } = CASES[x.id].earns.table;
        assert.equal(battle && !battle.run, x.group === 'story', x.id);
      } else if (x.id === 'sealed') assert.deepEqual(where, ['online', 'sealed']);
      else {
        for (const w of ['story', 'free', 'road', 'daily', 'weekly', 'online'] as const) {
          assert.equal(where.includes(w), got(x.id, w) && !NEVER[w]?.includes(x.id), `${x.id} in ${WHERE[w]}`);
        }
      }
    }
  });

  test('Sealed Fate brings four of them, whatever happens at the table (D-208)', () => {
    const there = ACHIEVEMENTS.filter((x) => (x.where as readonly Where[]).includes('sealed')).map((x) => x.id);
    assert.deepEqual(there, ['start', 'win', 'modes', 'sealed']);
    const rng = createRng(11);
    let a: Achieved = { ...nothingYet(), modes: MODES_BUT_ONE.modes.filter((m) => m !== 'extreme').concat('doubleEdge') };
    for (let g = 0; g < 40; g++) {
      let s = createExtremeGame({ players: players(3), config: createExtremeConfig(3), seed: g });
      while (s.phase !== 'gameOver') {
        const who = extremeCurrentPlayer(s);
        const r = applyExtremeAction(s, who ? { ...chooseExtremeBotMove(getExtremeView(s, who), rng)!, playerId: who } : { type: 'startNextRound' });
        assert.ok(r.ok);
        s = r.state;
        a = witness(a, { ...seen(s), id: `s${g}` }, past());
      }
    }
    assert.deepEqual(achieved(a), there);
  });

  test('what is said about one says what to do, not where it counts (D-208)', () => {
    const list: readonly { id: string; how: string; hint?: string; when?: string }[] = ACHIEVEMENTS;
    for (const x of list) {
      for (const t of [x.how, x.hint ?? '']) assert.doesNotMatch(t, /\bnot in\b|\bbut Sealed\b|any game|alone\b|by yourself|for yourself|does ?n.t count/i, x.id);
      if (x.when) assert.match(x.when, /^[A-Z].{5,60}\.$/, x.id);
    }
  });

  test('all of them without anybody else and on any day: none asks for a friend, a connection, the daily deal or the week (D-199)', () => {
    for (const x of ACHIEVEMENTS) {
      assert.doesNotMatch(`${x.name} ${x.how}`, /online|friend|people|daily|week|day/i, x.id);
      assert.ok(x.group === 'eggs' || (['story', 'free', 'road', 'sealed'] as const).some((w) => (x.where as readonly Where[]).includes(w)), x.id);
    }
    // Five groups, each in one piece.
    assert.deepEqual([...new Set(ACHIEVEMENTS.map((x) => x.group))], Object.keys(HONOUR_GROUPS));
    assert.equal(ACHIEVEMENTS.filter((x, i, all) => x.group !== all[i - 1]?.group).length, 5);
  });

  test('those that left the list are kept, but not counted (D-199)', () => {
    const a = readAchieved('{"have":{"start":"g1:p0","friends":"g1:p0","week":"","daily":"d1:you"},"modes":[]}');
    assert.deepEqual(achieved(a), ['start']);
    const later = witness(a, seen(ended(WON)), past());
    assert.ok(['friends', 'week', 'daily'].every((id) => everHad(later, id)));
    assert.ok(!everHad(later, 'rival') && !everHad(later, 'toString'));
    assert.equal(readAchieved(JSON.stringify(later)).have['week'], '');
  });

  test('a boss that somebody has beaten five times: not the one it lost to five times (D-199)', () => {
    const won = battled('goblin', 'easy', times(4, [[2, 2], [1, 1]]));
    const lost = { ...won, battle: { ...won.battle!, stars: 0 } };
    assert.ok(!achieved(at({ table: lost, before: past({ story: { goblin: { stars: {}, losses: 5 } } }) })).includes('revenge'));
  });

  test('the Road: a round that the hourglass took back never happened, and nothing counts before it is decided', () => {
    const strong: KeepsakeId[] = ['glass', 'mirror', 'mirror', 'hourglass'];
    const once = fought(strong, [[[[3, 3], [3, 0]], { undone: true }]]);
    assert.equal(once.battle!.stars, null);
    // (The cards were played all the same: that you won all three tricks stays true.)
    assert.deepEqual(achieved(at({ table: once })), ['all']);
    const weak = fought(strong, [[[[3, 3], [3, 0]], { undone: true }], ...times(2, [[1, 0], [1, 0]] as Deal)]);
    assert.ok(weak.battle!.stars! > 0);
    assert.deepEqual(achieved(at({ table: weak })).filter((id) => ['single', 'times', 'thousand'].includes(id)), []);
  });

  test('the endless road has fifteen bosses in every lap, but no end', () => {
    assert.deepEqual(achieved(at({ table: seen(ended(WON), endlessly(15)) })), ['start', 'win', 'run', 'road']);
  });

  test('a real battle: the first boss beaten, and a draw decided by the dice', () => {
    const boss = bossAt(bossById('goblin'), 'easy');
    const rng = createRng(3);
    let a = nothingYet();
    let wins = 0;
    for (let g = 0; g < 12; g++) {
      let s = createBattle(boss, 'Ana', g, 0);
      const id = `b${g}`;
      const look = () => {
        const b = battleState(boss, s.history);
        const view = getPlayerView(s, YOU_ID);
        a = witness(a, { id, against: 'bosses', view: b.winner ? { ...view, phase: 'gameOver' } : view, battle: { boss: 'goblin', level: 'easy', stars: b.winner ? battleStars(b) : null } }, past());
        return b;
      };
      while (!look().winner && !battleState(boss, s.history).draw) {
        const who = currentPlayerId(s);
        const r = applyAction(s, who ? { ...chooseBotMove(getPlayerView(s, who), 'easy', { rng })!, playerId: who } : { type: 'startNextRound' });
        assert.ok(r.ok);
        s = r.state;
      }
      if (battleState(boss, s.history).winner === 'you') wins++;
    }
    assert.ok(wins > 0);
    for (const id of ['start', 'win', 'boss'] as const) assert.ok(achieved(a).includes(id), id);
    // The dice.
    const s = battleDuel(ended(WON));
    const duel = { ...s.duel!, players: ['p0', BOSS_ID], winner: 'p0' };
    const dice = (winner: string, stars: number) => achieved(at({ table: { ...seen(s, battle('goblin', 'easy', stars)), view: { ...getPlayerView({ ...s, duel: { ...duel, winner } }, 'p0'), phase: 'gameOver' } } }));
    assert.ok(dice('p0', 1).includes('dice'));
    assert.ok(!dice(BOSS_ID, 0).includes('dice'));
  });

  test('a whole game of Sealed Fate, played by bots', () => {
    const rng = createRng(7);
    let a = nothingYet();
    let s = createExtremeGame({ players: players(3), config: createExtremeConfig(3), seed: 5 });
    while (s.phase !== 'gameOver') {
      const who = extremeCurrentPlayer(s);
      const r = applyExtremeAction(s, who ? ({ ...chooseExtremeBotMove(getExtremeView(s, who), rng)!, playerId: who }) : { type: 'startNextRound' });
      assert.ok(r.ok);
      s = r.state;
      a = witness(a, seen(s), past());
    }
    assert.ok(achieved(a).includes('start'));
    assert.deepEqual(a.modes, ['extreme']);
    assert.equal(achieved(a).includes('win'), getExtremeView(s, 'p0').winners.includes('p0'));
  });
});
