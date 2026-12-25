// How strong are the bots on the rating scale of ranked play (R01)? Bots play whole ranked matches (four seats, ten
// rounds, the server's rules) at tables drawn at random from the list below: the three levels, and mixtures of two
// neighbours in which every decision is the stronger one's with probability p. From the places comes one rating each:
// the numbers at which the server's own formula (`rate`) would, on average, change nobody's rating any more, which is
// also the maximum-likelihood fit of Elo's formula to all pairs. The ± is a 95% interval (matches drawn again 400 times).
// Elo only knows differences, so one number has to be chosen: a medium bot is START_RATING.
//
//   node tools/balance/ratings.ts play [seconds=60] [seed=1] >> matches.jsonl   # several at once, with different seeds
//   node tools/balance/ratings.ts fit matches.jsonl …                           # the table for BOTS in ratings.ts
//   node tools/balance/ratings.ts climb [level] [p] [seconds=60] [seed=1]       # a bot as a player who only meets bots
import { readFileSync } from 'node:fs';
import { BOT_LEVELS, applyAction, cardsPlayedThisRound, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, gameWinner, getPlayerView } from '@wizard/game-engine';
import type { GameState } from '@wizard/game-engine';
import { DEFAULT_SETTINGS, RANKED_ROUNDS, START_RATING } from '@wizard/shared-types';
import { botFor, expected, levelNow, places, rate } from '../../apps/server/src/ratings.ts';
import type { BotMix } from '../../apps/server/src/ratings.ts';

/** Every strength that is measured. A hard bot is not far above a medium one: one step between them is enough. */
const MIXES: BotMix[] = [
  ...[0, 0.2, 0.4, 0.6, 0.8].map((p): BotMix => ({ weaker: 'easy', stronger: 'medium', p })),
  ...[0, 0.5, 1].map((p): BotMix => ({ weaker: 'medium', stronger: 'hard', p })),
];
const ANCHOR = MIXES.findIndex((m) => m.weaker === 'medium');

/** One match; the places by seat. */
function match(bots: readonly BotMix[], seed: number): number[] {
  const n = bots.length;
  const players = bots.map((_, i) => ({ id: `s${i}`, name: `S${i}` }));
  const { trumpRule, forbidBidSumEqualsHandSize, mayTrumpInsteadOfFollowing, colourAfterWizardLead } = DEFAULT_SETTINGS;
  const config = createConfig({ playerCount: n, trumpRule, forbidBidSumEqualsHandSize, mayTrumpInsteadOfFollowing, colourAfterWizardLead, rounds: RANKED_ROUNDS, firstDealer: seed % n });
  const rng = createRng(seed * 31 + 7);
  let s: GameState = createGame({ players, config, seed });
  while (s.phase !== 'gameOver') {
    const id = s.phase === 'roundOver' ? null : currentPlayerId(s)!;
    const move = id === null ? { type: 'startNextRound' as const }
      : { ...chooseBotMove(getPlayerView(s, id), levelNow(bots[Number(id.slice(1))]!, rng), { rng, seen: cardsPlayedThisRound(s) })!, playerId: id };
    const r = applyAction(s, move);
    if (!r.ok) throw new Error(`${JSON.stringify(move)}: ${r.error.message}`);
    s = r.state;
    s.history.length = 0; // copying the finished rounds with every move is most of the work
  }
  const place = places(players.map(({ id }) => ({ id, score: s.scores[id]!, absent: false })), gameWinner(s));
  return players.map(({ id }) => place.get(id)!);
}

type Row = { bots: number[]; place: number[] };
/** wins[a][b]: how often a came before b; a shared place is half a win for both. */
function winsOf(rows: readonly Row[]): number[][] {
  const wins = MIXES.map(() => MIXES.map(() => 0));
  for (const { bots, place } of rows)
    bots.forEach((a, i) => bots.forEach((b, j) => { if (i !== j) wins[a]![b]! += place[i]! < place[j]! ? 1 : place[i] === place[j] ? 0.5 : 0; }));
  return wins;
}
/** Moves each rating until everybody wins as often as expected. */
function fit(wins: readonly number[][]): number[] {
  const r = MIXES.map(() => START_RATING);
  for (let turn = 0; turn < 200; turn++) {
    r.forEach((_, a) => {
      let off = 0, slope = 0;
      wins.forEach((row, b) => {
        const n = wins[a]![b]! + row[a]!;
        const e = expected(r[a]!, r[b]!);
        if (b !== a) { off += wins[a]![b]! - n * e; slope += (n * e * (1 - e) * Math.LN10) / 400; }
      });
      if (slope > 0) r[a]! += off / slope;
    });
  }
  return r.map((x) => x - r[ANCHOR]! + START_RATING);
}

const [what, ...args] = process.argv.slice(2);
if (what === 'play') {
  const end = Date.now() + 1000 * Number(args[0] ?? 60);
  const part = Number(args[1] ?? 1);
  const rng = createRng(part * 7919);
  for (let i = 0; Date.now() < end; i++) {
    const left = MIXES.map((_, m) => m);
    const bots = Array.from({ length: 4 }, () => left.splice(Math.floor(rng() * left.length), 1)[0]!);
    console.log(JSON.stringify({ bots, place: match(bots.map((b) => MIXES[b]!), part * 1_000_000 + i) } satisfies Row));
  }
} else if (what === 'fit') {
  const rows = args.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row));
  const wins = winsOf(rows);
  const best = fit(wins);
  const rng = createRng(1);
  const again = Array.from({ length: 400 }, () => fit(winsOf(rows.map(() => rows[Math.floor(rng() * rows.length)]!))));
  const spread = (of: (r: number[]) => number) => {
    const xs = again.map(of).sort((a, b) => a - b);
    return (xs[389]! - xs[10]!) / 2;
  };
  console.log(`${rows.length} matches\n\n| Bot | p | Rating | ± | step from the row above |\n|---|---|---|---|---|`);
  MIXES.forEach((m, i) => console.log(`| ${m.p === 0 ? m.weaker : m.p === 1 ? m.stronger : `${m.weaker} + ${m.stronger}`} | ${m.p} | ${Math.round(best[i]!)} | ${Math.round(spread((r) => r[i]!))} | ${i ? `${Math.round(best[i]! - best[i - 1]!)} ± ${Math.round(spread((r) => r[i]! - r[i - 1]!))}` : ''} |`));
  // Does one number per bot describe all pairs? Wins seen and expected, for the pairs furthest apart and the three levels.
  console.log('\n| Pair | matches | came first | expected |\n|---|---|---|---|');
  for (const [a, b] of [[7, 0], [7, 5], [5, 0], [6, 1], [5, 2], [4, 3]] as const) {
    const n = wins[a]![b]! + wins[b]![a]!;
    const name = (m: BotMix) => `${m.weaker}/${m.stronger} ${m.p}`;
    console.log(`| ${name(MIXES[a]!)} – ${name(MIXES[b]!)} | ${n} | ${((100 * wins[a]![b]!) / n).toFixed(1)}% ± ${(98 / Math.sqrt(n)).toFixed(1)} | ${(100 * expected(best[a]!, best[b]!)).toFixed(1)}% |`);
  }
} else if (what === 'climb') {
  // Somebody of a known strength starts at START_RATING and only ever meets the bots that the server gives them.
  const [weaker, p, seconds, seed] = [BOT_LEVELS.find((l) => l === args[0]) ?? 'medium', Number(args[1] ?? 0), Number(args[2] ?? 60), Number(args[3] ?? 1)];
  const me: BotMix = { weaker, stronger: weaker === 'easy' ? 'medium' : 'hard', p };
  const end = Date.now() + 1000 * seconds;
  const seen: number[] = [];
  let rating = START_RATING;
  for (let i = 0; Date.now() < end; i++) {
    const bot = botFor(rating);
    const seat = i % 4;
    const place = match(Array.from({ length: 4 }, (_, s) => (s === seat ? me : bot)), seed * 10_000_000 + i);
    rating = rate(place.map((q, s) => ({ rating: s === seat ? rating : bot.rating, games: s === seat ? i : 99, place: q })))[seat]!;
    seen.push(rating);
  }
  const late = seen.slice(100);
  const mean = late.reduce((a, b) => a + b, 0) / late.length;
  console.log(`${weaker} ${p}: ${seen.length} matches; after 25, 50, 100: ${[25, 50, 100].map((n) => seen[n - 1]).join(', ')}; from then on ${Math.round(mean)} on average, ${Math.min(...late)} to ${Math.max(...late)}`);
} else console.log('play, fit or climb: see the top of this file');
