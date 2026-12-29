// The rules lab: bots play whole games with every experimental rule, and what matters about each rule is measured:
//   exact    how often a bid comes true (too low: bidding is guesswork; too high: no tension)
//   skill    share of games won by one hard, one medium, one easy bot (1.00 = a fair share; a rule that pushes these
//            together turns the game into a lottery)
//   half     how often the leader at half-time wins, and last: how often the last round changes the winner
//   seat     points per round of the last bidder minus the first (0 = fair)
//   use      how often an optional move (side bet, sword) is made, and what it earns per use
//   min      a rough length for people: 6 s per bid, 3 s per card, 2.3 s per trick, 8 s per round
//
//   node tools/balance/lab.ts [games=200] [filter] [--json]
import { applyAction, cardsPerTrick, cardsPlayedThisRound, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, getPlayerView, teamOfSeat, winningTeam } from '@wizard/game-engine';
import type { BotLevel, ConfigOptions, GameState, Modifiers } from '@wizard/game-engine';

export type Variant = { label: string; options: ConfigOptions };
const mods = (m: Partial<Modifiers>) => ({ modifiers: m });
export const VARIANTS: { name: string; extra: Partial<ConfigOptions>; players?: number[] }[] = [
  { name: 'base', extra: {} },
  { name: 'half-blind', extra: mods({ halfBlind: true }) },
  { name: 'teams', extra: mods({ teams: true }), players: [4, 6] },
  { name: 'side bets', extra: mods({ sideBets: true }) },
  { name: 'sword', extra: mods({ doubleEdge: true }) },
  { name: 'sword once', extra: mods({ doubleEdge: true, doubleEdgeOnce: true }) },
  { name: 'chaos', extra: mods({ chaos: true }) },
  { name: "jester's wheel", extra: mods({ wild: true }) },
  { name: 'stacked', extra: mods({ stacked: true }) },
  { name: 'stacked 3', extra: { ...mods({ stacked: true }), decks: 3 } },
  { name: 'pearl', extra: { extraSuits: ['white'] } },
  { name: 'pearl+onyx', extra: { extraSuits: ['white', 'black'] } },
  { name: '5 per colour', extra: { cardsPerColour: 5 } },
  { name: '8 per colour', extra: { cardsPerColour: 8 } },
  { name: '20 per colour', extra: { cardsPerColour: 20 } },
  { name: '30 per colour', extra: { cardsPerColour: 30 } },
  { name: 'big table', extra: {}, players: [8, 12] },
];

export function playGame(options: ConfigOptions, seed: number, levels: BotLevel[]) {
  const n = options.playerCount;
  const players = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}` }));
  let s: GameState = createGame({ players, config: createConfig({ ...options, firstDealer: seed % n }), seed });
  const rng = createRng(seed * 31 + 7);
  const use = { made: 0, chances: 0 };
  // The finished rounds are kept aside: copying them with every move is most of a long game's work.
  const history: GameState['history'] = [];
  for (let guard = 0; s.phase !== 'gameOver'; guard++) {
    if (guard > 100_000) throw new Error('game did not finish');
    if (s.phase === 'roundOver') {
      const r = applyAction(s, { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
      continue;
    }
    const id = currentPlayerId(s)!;
    const level = levels[Number(id.slice(1))]!;
    const move = chooseBotMove(getPlayerView(s, id), level, { rng, seen: cardsPlayedThisRound(s) });
    if (level !== 'easy') {
      if (move?.type === 'bid' && s.config.modifiers?.sideBets) { use.chances++; if (move.sideBet) use.made++; }
      if (s.phase === 'adjustBids') { use.chances++; if (move?.type === 'adjustBid') use.made++; }
    }
    const r = move && applyAction(s, { ...move, playerId: id });
    if (!r || !r.ok) throw new Error(`illegal bot move in ${s.phase}: ${JSON.stringify(move)} ${r && !r.ok ? r.error.message : ''}`);
    s = r.state;
    if (s.history.length) history.push(...s.history.splice(0));
  }
  s.history = history;
  return { s, use };
}

export function measure(options: ConfigOptions, games: number, seed0 = 1) {
  const n = options.playerCount;
  const m = { exact: 0, bids: 0, points: 0, sq: 0, half: 0, last: 0, first: 0, lastBid: 0, rounds: 0, used: 0, chances: 0, betPts: 0, bets: 0, betHit: 0, zero: 0, wins: { easy: 0, medium: 0, hard: 0 } as Record<BotLevel, number>, seats: { easy: 0, medium: 0, hard: 0 } as Record<BotLevel, number>, over: 0, spread: 0 };
  const teams = !!options.modifiers?.teams;
  for (let g = 0; g < games; g++) {
    // Even games: all medium, for the numbers about the rule. Odd games: one hard, one easy, the rest medium, for skill.
    const levels = Array.from({ length: n }, () => 'medium' as BotLevel);
    const skill = g % 2 === 1;
    if (skill) {
      levels[(g >> 1) % n] = 'hard';
      levels[((g >> 1) + 1 + ((g >> 1) % (teams ? 1 : n - 1))) % n] = 'easy';
    }
    const { s, use } = playGame(options, seed0 + g, levels);
    if (skill) {
      const team = winningTeam(s);
      const best = Math.max(...s.players.map((p) => s.scores[p.id]!));
      const winners = s.players.filter((p, i) => (team !== null ? teamOfSeat(i, n) === team : s.scores[p.id] === best));
      for (const w of winners) m.wins[levels[Number(w.id.slice(1))]!] += (team !== null ? 1 : 1 / winners.length);
      const per = team !== null ? 2 / n : 1 / n;
      levels.forEach((l) => (m.seats[l] += per));
      continue;
    }
    m.used += use.made;
    m.chances += use.chances;
    const ids = s.players.map((p) => p.id);
    const total = (r: (typeof s.history)[number], id: string) => (teams ? ids.filter((_, i) => teamOfSeat(i, n) === teamOfSeat(ids.indexOf(id), n)).reduce((a, q) => a + r.totals[q]!, 0) : r.totals[id]!);
    const lead = (r: (typeof s.history)[number]) => ids.filter((id) => total(r, id) === Math.max(...ids.map((q) => total(r, q))));
    const end = lead(s.history.at(-1)!);
    const share = (xs: string[]) => xs.filter((x) => end.includes(x)).length / xs.length;
    m.half += share(lead(s.history[Math.floor(s.history.length / 2) - 1]!));
    m.last += s.history.length > 1 ? 1 - share(lead(s.history.at(-2)!)) : 0;
    const tot = ids.map((id) => s.scores[id]!);
    m.spread += Math.max(...tot) - Math.min(...tot);
    for (const r of s.history) {
      m.rounds++;
      const dealer = ids.indexOf(r.dealer);
      m.first += r.scoreDelta[ids[(dealer + 1) % n]!]!;
      m.lastBid += r.scoreDelta[r.dealer]!;
      m.over += ids.reduce((a, id) => a + r.bids[id]!, 0) - r.round;
      for (const id of ids) {
        const holder = r.handFrom ? ids.find((h) => r.handFrom![h] === id)! : id;
        m.bids++;
        if (r.tricksWon[holder] === r.bids[id]) m.exact++;
        if (r.bids[id] === 0) m.zero++;
        const d = r.scoreDelta[id]!;
        m.points += d;
        m.sq += d * d;
        const b = r.sideBets?.[id];
        if (b) { m.bets++; m.betPts += b.points; if (b.points > 0) m.betHit++; }
      }
    }
  }
  const cfg = createConfig(options);
  const plain = Math.ceil(games / 2);
  const tricks = (cfg.rounds * (cfg.rounds + 1)) / 2;
  const cards = n * tricks * cardsPerTrick(cfg);
  const avg = m.points / m.bids;
  return {
    players: n, deck: cfg.deckSize, rounds: cfg.rounds, games,
    exact: m.exact / m.bids, zeroBids: m.zero / m.bids, points: avg, swing: Math.sqrt(m.sq / m.bids - avg * avg),
    half: m.half / plain, last: m.last / plain, seat: (m.lastBid - m.first) / m.rounds, over: m.over / m.rounds, spread: m.spread / plain,
    hard: m.wins.hard / (m.seats.hard || 1), medium: m.wins.medium / (m.seats.medium || 1), easy: m.wins.easy / (m.seats.easy || 1),
    use: m.chances ? m.used / m.chances : null, bet: m.bets ? m.betPts / m.bets : null, betHit: m.bets ? m.betHit / m.bets : null,
    minutes: (cfg.rounds * n * 6 + cards * 3 + tricks * 2.3 + cfg.rounds * 8) / 60,
  };
}

const f = (x: number, d = 2) => x.toFixed(d);
const pct = (x: number | null) => (x === null ? '' : `${Math.round(x * 100)}%`);
export const HEAD = '| Rule | Players | Deck | Rounds | ~min | Exact | Points/round | Swing | Win share hard / med / easy | Half-time leader wins | Last round flips it | Last − first bidder | Used | Bet hits | Bet earns |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
export const row = (name: string, r: ReturnType<typeof measure>) =>
  `| ${name} | ${r.players} | ${r.deck} | ${r.rounds} | ${Math.round(r.minutes)} | ${pct(r.exact)} | ${f(r.points, 1)} | ${f(r.swing, 0)} | ${f(r.hard)} / ${f(r.medium)} / ${f(r.easy)} | ${pct(r.half)} | ${pct(r.last)} | ${f(r.seat, 1)} | ${pct(r.use)} | ${pct(r.betHit)} | ${r.bet === null ? '' : f(r.bet, 1)} |`;

if (process.argv[1]?.endsWith('lab.ts')) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const games = Number(args[0] ?? 200);
  const filter = args[1] ? new RegExp(args[1]) : /./;
  console.log(HEAD);
  for (const v of VARIANTS) {
    if (!filter.test(v.name)) continue;
    for (const playerCount of v.players ?? [3, 4, 6]) console.log(row(v.name, measure({ playerCount, ...v.extra }, games)));
  }
}
