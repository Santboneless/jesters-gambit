// Every single week of the weekly challenge (D-137) from now on, one by one: weekly.ts looks at kinds of rules, this at the
// weeks that people will really get. Bots of each strength and somebody who presses anything that is allowed sit in your seat.
// Stops with an error if a week doesn't start, doesn't end, deals something else the second time, or doesn't come back after
// a reload (after every single move). Otherwise a line for each week:
//
//   first      how often easy / medium / hard wins it, of so many tries (their dice differ, the cards and the others don't)
//   points     the lowest and the highest result of the hard bot, and what the best of the others gets on average
//   open       how often the hard bot can still win (or be beaten) when the last round is dealt: nobody is further ahead than it can bring
//   moves      your decisions: bids, side bets, changes of a bid and cards with a choice
//   min        minutes for a person, as in weekly.ts: average, and the longest
//
//   node tools/balance/weeksahead.ts [first Monday=2026-12-21] [weeks=54] [tries=20]
import assert from 'node:assert/strict';
import { applyAction, cardsInRound, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, gameWinner, getPlayerView } from '@wizard/game-engine';
import type { BotLevel, GameState } from '@wizard/game-engine';
import { botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction } from '@wizard/shared-types';
import { YOU, daysBefore, nextStep, readDays, seedFrom, withGame, yourMove } from '../../apps/web/src/daily.ts';
import type { Daily } from '../../apps/web/src/daily.ts';
import { handsOf, mixOf, newWeekly, resumeWeekly, weekLabel } from '../../apps/web/src/weekly.ts';

type Level = BotLevel | 'anything';

/** Everything that the rules allow you here, asked of the engine itself. */
function allowed(g: GameState): ClassicClientAction[] {
  const others = g.players.filter((p) => p.id !== YOU).map((p) => p.id);
  const numbers = Array.from({ length: cardsInRound(g.config, g.round) + 1 }, (_, i) => i);
  const all: ClassicClientAction[] =
    g.phase === 'bidding' ? numbers.flatMap((bid) => [{ type: 'bid', bid } as const, ...others.flatMap((target) => numbers.map((tricks) => ({ type: 'bid', bid, sideBet: { target, tricks } }) as const))])
    : g.phase === 'adjustBids' ? [{ type: 'skipAdjust' }, ...g.players.flatMap((p) => ([1, -1] as const).map((delta) => ({ type: 'adjustBid', target: p.id, delta }) as const))]
    : g.phase === 'duel' ? [{ type: 'callCoin', side: 'crown' }, { type: 'callCoin', side: 'cap' }]
    : g.hands[YOU]!.map((c) => ({ type: 'play', cardId: c.id }) as const);
  return all.filter((a) => applyAction(g, { ...a, playerId: YOU }).ok);
}

/** Most points that one round can bring or cost somebody, roughly from above: the bid, somebody else's under chaos, a side bet, all doubled. */
const swing = (g: GameState): number => {
  const m = g.config.modifiers!;
  return (20 + 10 * cardsInRound(g.config, g.config.rounds)) * (m.chaos ? 1.5 : 1) * (m.wild ? 2 : 1) + (m.sideBets || m.wild ? 20 : 0);
};

type Played = { game: GameState; seconds: number; decisions: number; open: boolean };

/** `check`: after every move, saved and opened again must be the same table. */
function play(monday: string, level: Level, tries: number, check: boolean): Played {
  let d: Daily = newWeekly(monday, 'You');
  let [seconds, decisions, open, steps] = [0, 0, true, 0];
  while (d.game.phase !== 'gameOver') {
    const { game } = d;
    assert.ok(steps++ < 500, `${monday}: does not end`);
    const tricks = game.completedTricks.length;
    if (currentPlayerId(game) === YOU) {
      const rng = createRng(seedFrom(`${monday} ${level} ${tries} ${turnKey(game, YOU)}`));
      const can = level === 'anything' || check ? allowed(game) : null;
      if (can) assert.ok(can.length, `${monday}: nothing to do in ${game.phase}`);
      const view = getPlayerView(game, YOU);
      const move = level === 'anything' ? can![Math.floor(rng() * can!.length)]! : chooseBotMove(view, level, { seen: cardsPlayedThisRound(game), rng })!;
      const r = yourMove(d, move as ClassicClientAction);
      assert.ok(r.ok, `${monday}: refused ${JSON.stringify(move)}`);
      if (move.type !== 'play' || view.legalCardIds.length > 1) decisions++;
      if (move.type === 'bid' && view.config.modifiers?.sideBets) decisions++;
      seconds += move.type === 'play' ? (view.legalCardIds.length > 1 ? 7 : 2) : move.type === 'callCoin' ? 6 : move.type === 'bid' && view.config.modifiers?.sideBets ? 15 : 9;
      d = r.daily;
    } else {
      seconds += game.phase === 'roundOver' ? 14 : botDelay(game) / 1000;
      const next = nextStep(d);
      assert.ok(next, `${monday}: stuck in ${game.phase}`);
      d = next;
      if (game.phase === 'roundOver' && d.game.round === d.game.config.rounds) {
        const best = Math.max(...d.game.players.filter((p) => p.id !== YOU).map((p) => d.game.scores[p.id]!));
        open = Math.abs(best - d.game.scores[YOU]!) < swing(d.game);
      }
    }
    if (d.game.completedTricks.length > tricks) seconds += 1.5;
    if (check) assert.deepEqual(resumeWeekly(monday, 'You', readDays(JSON.stringify(withGame({}, d)))[monday]), d, `${monday}: not the same after a reload in ${d.game.phase}`);
  }
  // Everything that has to be true of a finished week.
  const { game } = d;
  assert.deepEqual(game.history.map((h) => Object.values(h.tricksWon).reduce((a, b) => a + b)), handsOf(monday));
  assert.ok(gameWinner(game));
  if (game.config.forbidBidSumEqualsHandSize) for (const h of game.history) assert.notEqual(Object.values(h.bids).reduce((a, b) => a + b), cardsInRound(game.config, h.round));
  return { game, seconds, decisions, open };
}

if (process.argv[1]?.endsWith('weeksahead.ts')) {
  const [from, weeks, tries] = [process.argv[2] ?? '2026-12-21', Number(process.argv[3] ?? 54), Number(process.argv[4] ?? 20)];
  console.log(`| Week | Rules | Cards | first of ${tries}: easy / medium / hard / anything | points | open | moves | min |\n|---|---|---|---|---|---|---|---|`);
  for (let w = 0; w < weeks; w++) {
    const monday = daysBefore(from, -7 * w);
    assert.deepEqual({ ...newWeekly(monday, 'You').game, players: 0 }, { ...newWeekly(monday, 'Ana').game, players: 0 }, `${monday}: other cards for another name`);
    const by = Object.fromEntries((['easy', 'medium', 'hard', 'anything'] as const).map((level) => [level, Array.from({ length: tries }, (_, i) => play(monday, level, i, i === 0))])) as Record<Level, Played[]>;
    const first = (l: Level) => by[l].filter((p) => gameWinner(p.game) === YOU).length;
    const points = by.hard.map((p) => p.game.scores[YOU]!);
    const rival = by.hard.map((p) => Math.max(...p.game.players.filter((x) => x.id !== YOU).map((x) => p.game.scores[x.id]!)));
    const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
    const people = [...by.easy, ...by.medium, ...by.hard];
    const minutes = people.map((p) => p.seconds / 60);
    console.log(`| ${weekLabel(monday)} | ${mixOf(monday).name} | ${handsOf(monday).join(' ')} | ${(['easy', 'medium', 'hard', 'anything'] as const).map(first).join(' / ')} | ${Math.min(...points)} to ${Math.max(...points)}, ${Math.round(sum(rival) / tries)} | ${by.hard.filter((p) => p.open).length} | ${Math.min(...people.map((p) => p.decisions))} to ${Math.max(...people.map((p) => p.decisions))} | ${(sum(minutes) / minutes.length).toFixed(1)}, ${Math.max(...minutes).toFixed(1)} |`);
  }
}
