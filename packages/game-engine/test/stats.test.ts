import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { countGame, fromZero, noStats, readStats, sumTallies } from '../src/index.ts';
import type { PlayedGame, RoundResult, Stats } from '../src/index.ts';

/** Rounds as [bid, won] of "me"; 20 + 10 per trick for a bid that came true, −10 for each one off. */
function rounds(...mine: [number, number][]): RoundResult[] {
  let total = 0;
  return mine.map(([bid, won], i) => {
    const delta = bid === won ? 20 + 10 * won : -10 * Math.abs(bid - won);
    total += delta;
    return { round: i + 1, dealer: 'me', trumpSuit: null, bids: { me: bid, x: 0 }, tricksWon: { me: won, x: 0 }, scoreDelta: { me: delta, x: 0 }, totals: { me: total, x: 0 } };
  });
}
const game = (history: RoundResult[], more: Partial<PlayedGame> = {}): PlayedGame => ({ id: 'g1', against: 'bots', you: 'me', config: {}, history, won: null, ...more });
/** What was saved and read again, as after a reload. */
const reload = (s: Stats) => readStats(JSON.stringify(s));
const chaos = (r: RoundResult): RoundResult => ({ ...r, chaos: { me: { asBidder: 0, asHolder: 0 } }, handFrom: { me: 'x', x: 'me' } });
const teams = { modifiers: { halfBlind: false, teams: true, sideBets: false, doubleEdge: false, doubleEdgeOnce: false, chaos: false } };

describe('your own statistics (D-110)', () => {
  const four = rounds([0, 0], [1, 1], [2, 0], [1, 1]);

  test('a game round by round: bids, best round, longest row; the game counts at its end', () => {
    let s = noStats();
    for (let n = 1; n <= 4; n++) s = countGame(s, game(four.slice(0, n)));
    assert.deepEqual(s.bots, { games: 0, wins: 0, bids: [[1, 1], [2, 2], [0, 1]], bestRound: 30, bestGame: null });
    assert.deepEqual([s.row, s.longestRow], [1, 2]);
    s = countGame(s, game(four, { won: true }));
    assert.deepEqual([s.bots.games, s.bots.wins, s.bots.bestGame], [1, 1, 60]);
    assert.deepEqual([s.people, s.bosses], [noStats().people, noStats().bosses]);
  });

  test('the same view again, a reload or a second tab: nothing counts twice', () => {
    let s = countGame(noStats(), game(four.slice(0, 2)));
    assert.equal(countGame(s, game(four.slice(0, 2))), s);
    s = countGame(reload(s), game(four, { won: false }));
    assert.equal(countGame(s, game(four, { won: false })), s);
    // All at once gives the same numbers as one round after the other.
    assert.deepEqual(s, countGame(noStats(), game(four, { won: false })));
    assert.deepEqual([s.bots.games, s.bots.wins], [1, 0]);
  });

  test('a round that a crashed server plays again counts once', () => {
    const s = countGame(noStats(), game(four.slice(0, 3)));
    assert.equal(countGame(s, game(four.slice(0, 2))), s);
    assert.equal(countGame(s, game([...four.slice(0, 2), rounds([0, 0], [0, 0], [1, 1])[2]!])), s);
    assert.equal(countGame(s, game(four)).bots.bids.flat().reduce((a, b) => a + b), 3 + 4);
  });

  test('two games are never taken for one, even with the same rounds; nor two seats of one table', () => {
    let s = countGame(noStats(), game(four, { won: true }));
    s = countGame(s, game(four, { id: 'g2', won: true }));
    s = countGame(s, game(four, { id: 'g2', you: 'x', won: false }));
    assert.deepEqual([s.bots.games, s.bots.wins], [3, 2]);
    // Going on with an older game in between works too.
    const a = countGame(countGame(noStats(), game(four.slice(0, 1))), game(four, { id: 'g2' }));
    assert.equal(sumTallies([countGame(a, game(four)).bots]).bids.reduce((n, b) => n + b[1], 0), 8);
  });

  test('left early: the rounds stay, the game does not count', () => {
    const s = countGame(countGame(noStats(), game(four.slice(0, 2))), game([], { id: 'g2' }));
    assert.deepEqual([s.bots.games, s.bots.bids], [0, [[1, 1], [1, 1]]]);
  });

  test('left out: teams, chaos, chaos rounds, rounds a bot played for you', () => {
    const none = noStats();
    assert.equal(countGame(none, game(four, { config: teams, won: true })), none);
    assert.equal(countGame(none, game(four.map(chaos), { won: true })), none);
    // Chaos from the wheel or a boss: only that round is left out, and it doesn't break the row.
    const wheel = countGame(none, game([four[0]!, four[1]!, chaos(four[2]!), four[3]!], { won: true }));
    assert.deepEqual([wheel.bots.games, wheel.bots.bids, wheel.longestRow], [1, [[1, 1], [2, 2]], 3]);
    // Away in round 3: the game goes on counting. Away at the end: a bot has finished it.
    assert.deepEqual(countGame(none, game(four, { won: true, botRounds: [3] })), wheel);
    const away = countGame(none, game(four, { won: true, botRounds: [3, 4] }));
    assert.deepEqual([away.bots.games, away.bots.wins, away.bots.bids], [0, 0, [[1, 1], [1, 1]]]);
    assert.equal(countGame(away, game(four, { won: true, botRounds: [3, 4] })), away);
  });

  test('from zero: a game that is still open does not bring its old rounds back', () => {
    const s = fromZero(countGame(noStats(), game(four.slice(0, 3))));
    assert.deepEqual({ ...s, counted: [] }, noStats());
    assert.deepEqual(countGame(s, game(four)).bots.bids, [[0, 0], [1, 1]]);
  });

  test('damaged, older or foreign data: what makes sense is kept', () => {
    for (const bad of [null, '', '{', 'null', '7', '[]', '"x"', '{"bots":3,"counted":{"a":1},"row":"x"}']) assert.deepEqual(readStats(bad), noStats());
    const s = readStats('{"bots":{"games":2,"wins":9,"bids":[[5,3],null,[1,"x"],[-1,2]],"bestRound":-10,"bestGame":1e999},"row":4,"counted":[null,{"id":3},{"id":"g1:me","rounds":2.5}]}');
    assert.deepEqual(s.bots, { games: 2, wins: 2, bids: [[3, 3], [0, 0], [0, 0], [0, 2]], bestRound: -10, bestGame: null });
    assert.deepEqual([s.row, s.longestRow, s.counted, s.people], [4, 4, [{ id: 'g1:me', rounds: 0, over: false }], noStats().people]);
    assert.equal(countGame(s, game(four, { won: true })).bots.games, 3);
  });

  test('the list of games stays short and keeps the newest', () => {
    let s = noStats();
    for (let i = 0; i < 150; i++) s = countGame(s, game(four, { id: `n${i}`, won: true }));
    assert.equal(s.bots.games, 150);
    assert.equal(s.counted.length, 100);
    assert.equal(s.counted.at(-1)!.id, 'n149:me');
  });

  test('all opponents together', () => {
    const s = countGame(countGame(noStats(), game(four, { won: true })), game(rounds([3, 3]), { id: 'b', against: 'bosses', won: false }));
    assert.deepEqual(sumTallies([s.bots, s.people, s.bosses]), { games: 2, wins: 1, bids: [[1, 1], [2, 2], [0, 1], [1, 1]], bestRound: 50, bestGame: 60 });
  });
});
