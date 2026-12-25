// The weekly challenge (D-137): which odd rules go together, how long a week takes, and whether good play pays. An easy, a
// medium and a hard bot sit in your seat, with the same cards against the same three medium bots: the game's own weeks.
//
//   exact    how often a bid comes true (below 45 %: bidding is guesswork)
//   better   how often the hard bot has more points than the easy one with the same cards, half of the ties counted (50 % is a coin)
//   first    how often each of the three wins the game (25 % is a fair share)
//   last     how often the last round changes who wins
//   min      minutes for a person: the average, and what 95 weeks in 100 stay below (the rest have a long dice duel), see `play`
//
//   node tools/balance/weekly.ts [weeks=800] [filter]       # with those that were left out
import { cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, gameWinner, getPlayerView, teamOfSeat } from '@wizard/game-engine';
import type { BotLevel, GameState } from '@wizard/game-engine';
import { botDelay, turnKey } from '@wizard/shared-types';
import { YOU, daysBefore, newTable, nextStep, seedFrom, yourMove } from '../../apps/web/src/daily.ts';
import { MIXES, PARTS, handsOf, mix } from '../../apps/web/src/weekly.ts';
import type { Mix } from '../../apps/web/src/weekly.ts';

const { WHEEL, BLIND, BETS, SWORD, CHAOS, SMALL, BIG, SIX, NO_SUM } = PARTS;
const PLAIN = mix('(the plain game)');
const LEFT_OUT = [
  mix('half-blind', BLIND), mix('six colours', SIX), mix('small deck', SMALL), mix('six colours and half-blind', SIX, BLIND), mix('six colours and chaos', SIX, CHAOS),
  mix('chaos and the sword', CHAOS, SWORD), mix('half-blind and chaos', BLIND, CHAOS), mix("the wheel and half-blind", WHEEL, BLIND), mix("the wheel and side bets", WHEEL, BETS), mix("the wheel and chaos", WHEEL, CHAOS),
  mix('half-blind, side bets and the sword', BLIND, BETS, SWORD), mix('half-blind, side bets, the sword and chaos', BLIND, BETS, SWORD, CHAOS), mix('teams', { modifiers: { teams: true } }),
];

/**
 * A bot in your seat plays the week of this Monday. `minutes`: what the table takes by itself, and for a person 9 s for a bid
 * or a change of one, 6 s more for a side bet, 7 s for a card with a choice, 2 s for one without, 3 s for a number
 * for the die, 10 s to read a result.
 */
export function play(monday: string, level: BotLevel, { rules }: Mix): { game: GameState; minutes: number } {
  let d = newTable('weekly', monday, 'You', { ...rules, hands: handsOf(monday) });
  let seconds = 0;
  while (d.game.phase !== 'gameOver') {
    const { game } = d;
    const tricks = game.completedTricks.length;
    if (currentPlayerId(game) === YOU) {
      const view = getPlayerView(game, YOU);
      const move = chooseBotMove(view, level, { seen: cardsPlayedThisRound(game), rng: createRng(seedFrom(`${d.dice} ${level} ${turnKey(game, YOU)}`)) })!;
      const r = yourMove(d, move);
      if (!r.ok) throw new Error(r.error.message);
      seconds += move.type === 'play' ? (view.legalCardIds.length > 1 ? 7 : 2) : move.type === 'duelGuess' ? 3 : move.type === 'bid' && view.config.modifiers?.sideBets ? 15 : 9;
      d = r.daily;
    } else {
      seconds += game.phase === 'roundOver' ? 14 : botDelay(game) / 1000;
      d = nextStep(d)!;
    }
    if (d.game.completedTricks.length > tricks) seconds += 1.5;
  }
  return { game: d.game, minutes: seconds / 60 };
}

/** 1 if the first one has more points, a half for as many. */
export const better = (a: GameState, b: GameState): number => (Math.sign(a.scores[YOU]! - b.scores[YOU]!) + 1) / 2;

if (process.argv[1]?.endsWith('weekly.ts')) {
  const weeks = Number(process.argv[2] ?? 800);
  const filter = new RegExp(process.argv[3] ?? '.');
  const pct = (x: number) => `${Math.round((100 * x) / weeks)} %`;
  const at = (s: GameState, id: string) => teamOfSeat(s.players.findIndex((p) => p.id === id), 4);
  const won = (s: GameState) => (s.config.modifiers?.teams ? at(s, gameWinner(s)!) === at(s, YOU) : gameWinner(s) === YOU);
  const leads = (r: GameState['history'][number]) => Object.keys(r.totals).filter((id) => r.totals[id] === Math.max(...Object.values(r.totals)));
  console.log('| Rules | exact | better | ties | first: easy / medium / hard | points: easy / medium / hard | last | min |\n|---|---|---|---|---|---|---|---|');
  for (const m of [PLAIN, ...MIXES, ...LEFT_OUT]) {
    if (!filter.test(m.name)) continue;
    const t = { exact: 0, better: 0, ties: 0, last: 0 };
    const minutes: number[] = [];
    const first = [0, 0, 0];
    const points = [0, 0, 0];
    for (let w = 0; w < weeks; w++) {
      const monday = daysBefore('2060-01-05', -7 * w);
      const [easy, medium, hard] = (['easy', 'medium', 'hard'] as const).map((level, i) => {
        const p = play(monday, level, m);
        if (won(p.game)) first[i]!++;
        points[i]! += p.game.scores[YOU]!;
        return p;
      }) as [ReturnType<typeof play>, ReturnType<typeof play>, ReturnType<typeof play>];
      t.better += better(hard.game, easy.game);
      if (better(hard.game, easy.game) === 0.5) t.ties++;
      minutes.push(medium.minutes);
      const { history } = medium.game;
      const [was, is] = [leads(history.at(-2)!), leads(history.at(-1)!)];
      t.last += was.filter((id) => !is.includes(id)).length / was.length;
      t.exact += history.flatMap((r) => Object.keys(r.bids).map((id): number => ((r.chaos ? r.chaos[id]!.asBidder > 0 : r.bids[id] === r.tricksWon[id]) ? 1 : 0))).reduce((a, b) => a + b) / (4 * history.length);
    }
    minutes.sort((a, b) => a - b);
    console.log(`| ${LEFT_OUT.includes(m) ? `*${m.name}*` : m.name} | ${pct(t.exact)} | ${pct(t.better)} | ${pct(t.ties)} | ${first.map(pct).join(' / ')} | ${points.map((x) => Math.round(x / weeks)).join(' / ')} | ${pct(t.last)} | ${(minutes.reduce((a, b) => a + b) / weeks).toFixed(1)}, ${minutes[Math.floor(weeks * 0.95)]!.toFixed(1)} |`);
  }
}
