// The text for the group chat after a daily deal (D-130): what is in it, and that nobody learns anything about the cards from it.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { getPlayerView } from '@wizard/game-engine';
import type { GameState } from '@wizard/game-engine';
import { YOU, newDaily, nextStep, resultOf, yourMove } from '../src/daily.ts';
import { linkFrom, placeOf, shareText } from '../src/sharetext.ts';

const DAY = '2026-12-24';
function finished(date: string): GameState {
  let d = newDaily(date, 'Ana');
  while (d.game.phase !== 'gameOver') {
    const v = getPlayerView(d.game, YOU);
    const taken = Object.values(v.duel?.guesses ?? {});
    const next = nextStep(d);
    if (next) { d = next; continue; }
    const r = yourMove(d, v.phase === 'bidding' ? { type: 'bid', bid: Math.round(v.handSize / 4) }
      : v.phase === 'duel' ? { type: 'duelGuess', guess: [1, 2, 3, 4].find((n) => !taken.includes(n))! }
      : { type: 'play', cardId: v.legalCardIds[0]! });
    assert.ok(r.ok);
    d = r.daily;
  }
  return d.game;
}
/** The same game with other totals, in the order of the seats; `you` first. */
function scored(you: number, ...others: number[]): GameState {
  const g = finished(DAY);
  const rest = g.players.filter((p) => p.id !== YOU).map((p, i) => [p.id, others[i]!]);
  return { ...g, duel: null, scores: Object.fromEntries([[YOU, you], ...rest]) };
}

describe('the text', () => {
  const game = finished(DAY);
  const result = resultOf(game);

  test('game, day, points, place, a sign for every round, the streak', () => {
    const [name, points, bids, streak, ...more] = shareText(DAY, result, game, '3 days in a row').split('\n');
    assert.equal(name, "Jester's Gambit, 24 Dec");
    assert.equal(points, `${result.points} points, ${['1st', '2nd', '3rd', '4th'][placeOf(game) - 1]} of 4`);
    const signs = game.history.map((h) => (h.scoreDelta[YOU]! > 0 ? '✅' : '❌')).join('');
    assert.equal(bids, `${signs} ${result.hits} of 4 bids`);
    assert.equal(streak, '3 days in a row');
    assert.deepEqual(more, []);
  });

  test('gives nothing away: no card, no bid, no number of tricks, nobody else at the table', () => {
    // Every day of a month: apart from name and day, only these words and numbers.
    for (let i = 1; i <= 30; i++) {
      const g = finished(`2027-01-${String(i).padStart(2, '0')}`);
      assert.match(shareText(DAY, resultOf(g), g, '2 days in a row'), /^Jester's Gambit, 24 Dec\n-?\d+ points?, (1st|2nd|3rd|4th) of 4\n[✅❌]{4} [0-4] of 4 bids\n2 days in a row$/u);
    }
  });

  test('the link is where the page came from, if friends can open it', () => {
    const from = (url: string) => linkFrom(new URL(url));
    assert.equal(from('https://game.example/#daily'), 'https://game.example');
    for (const mine of ['http://127.0.0.1:3001/', 'http://192.168.1.20:3001/?room=ABCD', 'https://localhost:5173/', 'file:///index.html']) assert.equal(from(mine), null, mine);
  });

  test('no line for a streak of one day, and one for a link if there is an address', () => {
    assert.equal(shareText(DAY, result, game).split('\n').length, 3);
    assert.equal(shareText(DAY, result, game, '', 'https://example.com').split('\n').at(-1), 'https://example.com');
  });

  test('a game that is missing, not finished, or not the one that counted: only what was written down', () => {
    const other = { points: 1, hits: 0, rounds: 4 };
    const plain = "Jester's Gambit, 24 Dec\n1 point\n0 of 4 bids";
    assert.equal(shareText(DAY, other, null), plain);
    assert.equal(shareText(DAY, other, newDaily(DAY, 'Ana').game), plain);
    assert.equal(shareText(DAY, other, game), plain);
  });
});

test('the place: shared with equal points, and first or second after a dice duel', () => {
  assert.equal(placeOf(scored(50, 40, 30, -10)), 1);
  assert.equal(placeOf(scored(30, 40, 50, -10)), 3);
  assert.equal(placeOf(scored(-20, 40, 50, -10)), 4);
  assert.equal(placeOf(scored(30, 30, 50, 30)), 2);
  const game = finished('2027-02-04');
  const duel = game.duel!;
  assert.ok(duel.players.includes(YOU), 'this day no longer ends in a dice duel with you: pick another one');
  assert.equal(placeOf({ ...game, duel: { ...duel, winner: YOU } }), 1);
  assert.equal(placeOf({ ...game, duel: { ...duel, winner: duel.players.find((p) => p !== YOU)! } }), 2);
});
