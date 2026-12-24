// The daily deal (D-109): the same date and the same moves give the same game, whatever happens in between.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { currentPlayerId, getPlayerView } from '@wizard/game-engine';
import { YOU, dayLabel, dayToPlay, localDay, newDaily, nextStep, readDays, resultLine, resultOf, resumeDaily, withGame, yourMove } from '../src/daily.ts';
import type { Daily, SavedDay } from '../src/daily.ts';

const DAY = '2026-12-24';
/** With the simple player below, this day ends in a dice duel between you and a bot. */
const TIE = '2027-08-16';

/** A simple player: a fair share of the tricks, the first card allowed, the lowest number left for the die. */
function play(d: Daily): Daily {
  const v = getPlayerView(d.game, YOU);
  const taken = Object.values(v.duel?.guesses ?? {});
  const r = yourMove(d, v.phase === 'bidding' ? { type: 'bid', bid: Math.round(v.round / 4) }
    : v.phase === 'duel' ? { type: 'duelGuess', guess: taken.includes(1) ? (taken.includes(2) ? (taken.includes(3) ? 4 : 3) : 2) : 1 }
    : { type: 'play', cardId: v.legalCardIds[0]! });
  assert.ok(r.ok);
  return r.daily;
}
/** Every table of a whole game, from the deal to the result. */
function tables(date: string, name = 'Ana'): Daily[] {
  const all = [newDaily(date, name)];
  while (all.at(-1)!.game.phase !== 'gameOver') {
    assert.ok(all.length < 1000, 'the game does not end');
    all.push(nextStep(all.at(-1)!) ?? play(all.at(-1)!));
  }
  return all;
}
const saved = (d: Daily): SavedDay => JSON.parse(JSON.stringify({ moves: d.moves, steps: d.steps })) as SavedDay;
const game = tables(DAY);
const end = game.at(-1)!;

describe('the same game for everybody', () => {
  test('four players, nine rounds, the base rules; pinned, so that an update never changes a day by accident', () => {
    const { game: g } = newDaily(DAY, 'Ana');
    assert.equal(g.config.rounds, 9);
    assert.equal(g.config.playerCount, 4);
    assert.ok(Object.values(g.config.modifiers!).every((on) => !on));
    assert.deepEqual(
      { seed: g.seed, table: g.players.map((p) => p.name), dealer: g.players[g.dealerIndex]!.name, trump: g.trump.card?.id, hand: g.hands[YOU]!.map((c) => c.id) },
      { seed: 1528654654, table: ['Ana', 'King Ralf', 'Gnome Gus', 'Nell the Necromancer'], dealer: 'Gnome Gus', trump: 'C12', hand: ['S3'] },
    );
  });

  test('the same date and the same moves: the same game to the last card, and never the dice of the browser', () => {
    const random = Math.random;
    Math.random = () => assert.fail('Math.random was used');
    try {
      assert.deepEqual(tables(DAY).at(-1), end);
      const duel = tables(TIE);
      assert.ok(duel.at(-1)!.game.duel?.players.includes(YOU), 'this day no longer ends in a dice duel with you: pick another one');
      assert.deepEqual(tables(TIE).at(-1), duel.at(-1));
    } finally {
      Math.random = random;
    }
  });

  test('your name changes nothing but your name', () => {
    const other = tables(DAY, 'Ben').at(-1)!;
    assert.deepEqual(other.moves, end.moves);
    assert.deepEqual(other.game.history, end.game.history);
  });

  test('another date, another deal', () => {
    const seeds = new Set<number>();
    const seats = new Set<number>();
    for (let i = 1; i <= 366; i++) {
      const { game: g } = newDaily(localDay(new Date(2028, 0, i, 12)), 'Ana');
      seeds.add(g.seed);
      seats.add(g.players.findIndex((p) => p.id === YOU));
      assert.equal(new Set(g.players.map((p) => p.name)).size, 4);
    }
    assert.equal(seeds.size, 366);
    assert.equal(seats.size, 4);
  });

  test('other moves lead to another game', () => {
    const mine = game.find((d) => currentPlayerId(d.game) === YOU)!;
    const r = yourMove(mine, { type: 'bid', bid: 1 });
    assert.ok(r.ok);
    assert.notDeepEqual(r.daily.game, play(mine).game);
  });
});

describe('a game that was left', () => {
  test('goes on exactly where it was, from every single position', () => {
    for (const d of game) assert.deepEqual(resumeDaily(DAY, 'Ana', saved(d)), d);
    for (const d of tables(TIE).filter((x) => x.game.duel)) assert.deepEqual(resumeDaily(TIE, 'Ana', saved(d)), d);
  });

  test('damaged data: goes on from the last move that makes sense, and never throws', () => {
    const half = game[Math.floor(game.length / 2)]!;
    const { moves, steps } = saved(half);
    const nonsense = resumeDaily(DAY, 'Ana', { moves: [...moves.slice(0, 5), 'no-such-card', ...moves.slice(6)], steps });
    assert.deepEqual(nonsense.moves, moves.slice(0, 5));
    // A lost or impossible number of steps: at least all of your own moves are there.
    for (const wrong of [0, -5, 1e12]) assert.deepEqual(resumeDaily(DAY, 'Ana', { moves, steps: wrong }).moves, moves);

    for (const raw of [null, '', '{', 'null', '7', '"x"', '[]', '[1,2]', '{"2026-12-24":null}', '{"2026-12-24":5}', '{"2026-13-24":{"moves":[],"steps":0}}', '{"today":{"moves":[],"steps":0}}']) assert.deepEqual(readDays(raw), {}, String(raw));
    assert.deepEqual(readDays('{"2026-12-24":{"moves":[0,"x",null,1],"steps":"9","result":{"points":"many"}}}'), { [DAY]: { moves: [0, 'x'], steps: 0 } });
    assert.deepEqual(readDays('{"2026-12-24":{"moves":"?","result":{"points":-10,"hits":3,"rounds":9}}}'), { [DAY]: { moves: [], steps: 0, result: { points: -10, hits: 3, rounds: 9 } } });
  });
});

describe('the result', () => {
  test('is the last line of the score sheet', () => {
    const r = resultOf(end.game);
    assert.equal(r.points, end.game.history.at(-1)!.totals[YOU]);
    assert.equal(r.hits, end.game.history.filter((h) => h.scoreDelta[YOU]! > 0).length);
    assert.equal(r.rounds, 9);
    assert.equal(resultLine(DAY, { points: 210, hits: 7, rounds: 9 }), "Jester's Gambit, 24 Dec: 210 points, 7 of 9 bids");
    assert.equal(resultLine('2027-01-03', { points: -10, hits: 0, rounds: 9 }), "Jester's Gambit, 3 Jan: -10 points, 0 of 9 bids");
  });

  test('counts once: the first one stays', () => {
    const first = { points: 40, hits: 2, rounds: 9 };
    assert.deepEqual(withGame({ [DAY]: { moves: [], steps: 0, result: first } }, end)[DAY]!.result, first);
    const days = readDays(JSON.stringify(withGame({}, end)));
    assert.deepEqual(days[DAY], { ...saved(end), result: resultOf(end.game) });
    assert.equal(withGame({}, game[20]!)[DAY]!.result, undefined);
  });

  test('old days are forgotten at some point, never the one being played', () => {
    let days = {};
    for (let i = 1; i <= 100; i++) days = withGame(days, { ...end, date: localDay(new Date(2027, 0, i, 12)) });
    days = withGame(days, end);
    assert.equal(Object.keys(days).length, 61);
    assert.ok(DAY in days);
  });
});

describe('which day it is', () => {
  const started: SavedDay = { moves: [0], steps: 9 };
  const done: SavedDay = { moves: [0], steps: 9, result: { points: 0, hits: 0, rounds: 9 } };

  test("the player's own date", () => {
    assert.equal(localDay(new Date(2026, 11, 24, 0, 0, 0)), '2026-12-24');
    assert.equal(localDay(new Date(2026, 11, 24, 23, 59, 59)), '2026-12-24');
    assert.equal(localDay(new Date(2027, 0, 1)), '2027-01-01');
    assert.equal(dayLabel('2027-01-01'), '1 Jan');
  });

  test('midnight in the middle of a game: it is finished first', () => {
    assert.equal(dayToPlay({}, '2026-12-25'), '2026-12-25');
    assert.equal(dayToPlay({ [DAY]: started }, '2026-12-25'), DAY);
    assert.equal(dayToPlay({ [DAY]: done }, '2026-12-25'), '2026-12-25');
    // Only looked at, or older than yesterday: today's deal.
    assert.equal(dayToPlay({ [DAY]: { moves: [], steps: 2 } }, '2026-12-25'), '2026-12-25');
    assert.equal(dayToPlay({ [DAY]: started }, '2026-12-26'), '2026-12-26');
    assert.equal(dayToPlay({ '2026-12-31': started }, '2027-01-01'), '2026-12-31');
  });

  test('a clock set back finds what was played on that day', () => {
    const days = { [DAY]: done, '2026-12-25': started };
    assert.equal(dayToPlay(days, DAY), DAY);
    assert.equal(dayToPlay(days, '2026-12-25'), '2026-12-25');
  });
});
