// Balance comparison (X03): bots play whole games for each deck configuration, and the game metrics
// (design notes §9) are averaged into one table. Bots are not people, so this is a first, cheap look:
// it shows how the decks behave (bid spread, Sorcerer share, score spread), not how fun they are.
//
//   node tools/balance/compare.ts            # 5 games per configuration, medium bots
//   node tools/balance/compare.ts 10 hard    # 10 games, hard bots
import {
  applyAction,
  cardsPlayedThisRound,
  chooseBotMove,
  createConfig,
  createGame,
  createRng,
  currentPlayerId,
  gameMetrics,
  getPlayerView,
  summarizeMetrics,
} from '@wizard/game-engine';
import type { BotLevel, ConfigOptions, GameMetrics } from '@wizard/game-engine';

const games = Number(process.argv[2] ?? 5);
const level = (process.argv[3] ?? 'medium') as BotLevel;

const CONFIGS: { label: string; options: ConfigOptions }[] = [
  { label: '4 players, original 60', options: { playerCount: 4 } },
  { label: '6 players, original 60', options: { playerCount: 6 } },
  { label: '8 players, balanced', options: { playerCount: 8 } },
  { label: '12 players, balanced', options: { playerCount: 12, preset: 'balanced' } },
  { label: '12 players, more specials', options: { playerCount: 12, preset: 'proportional' } },
  { label: '12 players, fewer specials', options: { playerCount: 12, preset: 'conservative' } },
];

function botGame(options: ConfigOptions, seed: number): GameMetrics {
  const n = options.playerCount;
  const players = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Seat ${i + 1}` }));
  let s = createGame({ players, config: createConfig(options), seed });
  const rng = createRng(seed * 31 + 7);
  for (let guard = 0; s.phase !== 'gameOver'; guard++) {
    if (guard > 100_000) throw new Error('game did not finish');
    if (s.phase === 'roundOver') {
      const r = applyAction(s, { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
      continue;
    }
    const id = currentPlayerId(s)!;
    const move = chooseBotMove(getPlayerView(s, id), level, { rng, seen: cardsPlayedThisRound(s) });
    const r = move && applyAction(s, { ...move, playerId: id });
    if (!r || !r.ok) throw new Error(`bot move failed in phase ${s.phase}`);
    s = r.state;
  }
  return gameMetrics(s);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
console.log(`\nBalance comparison: ${games} games per configuration, ${level} bots\n`);
console.log('| Configuration | Deck | Bids 0 / 1 / 2+ | Exact bids | Exact 0-bids | Tricks: Sorcerer / trump / lead | Avg score spread | Leader changes |');
console.log('|---|---|---|---|---|---|---|---|');
for (const { label, options } of CONFIGS) {
  const started = Date.now();
  const all = Array.from({ length: games }, (_, i) => botGame(options, 1000 + i));
  const m = summarizeMetrics(all);
  const deck = `${all[0]!.deckSize} cards, ${all[0]!.rounds} rounds`;
  console.log(
    `| ${label} | ${deck} | ${pct(m.bidShares.zero)} / ${pct(m.bidShares.one)} / ${pct(m.bidShares.twoPlus)} | ${pct(m.exactRate)} | ${pct(m.zeroExactRate)} | ` +
      `${pct(m.trickShares.wizard)} / ${pct(m.trickShares.trump)} / ${pct(m.trickShares.lead)} | ${m.avgSpread} | ${m.avgLeaderChanges} |`,
  );
  if (process.env.VERBOSE) console.error(`  ${label}: ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
