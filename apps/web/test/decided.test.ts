import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyAction, cardsPlayedThisRound, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, getPlayerView, turningPoint } from '@wizard/game-engine';
import type { CompletedTrick, GameState, PlayerView } from '@wizard/game-engine';
import { remember, viewAt } from '../src/decided.ts';
import type { Kept } from '../src/decided.ts';

/** A game of bots, as `p0` sees it, move by move, and all its tricks. */
function game(seed: number): { views: PlayerView[]; tricks: CompletedTrick[][] } {
  let s: GameState = createGame({ players: ['p0', 'p1', 'p2', 'p3'].map((id) => ({ id, name: id })), config: createConfig({ playerCount: 4, rounds: 5 }), seed });
  const views = [getPlayerView(s, 'p0')];
  const tricks: CompletedTrick[][] = [];
  while (s.phase !== 'gameOver') {
    const id = currentPlayerId(s);
    const r = applyAction(s, id ? { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng: createRng(seed), seen: cardsPlayedThisRound(s) })!, playerId: id } : { type: 'startNextRound' });
    assert.ok(r.ok);
    s = r.state;
    views.push(getPlayerView(s, 'p0'));
    tricks[s.round - 1] = s.completedTricks;
  }
  return { views, tricks };
}
const seen = (views: PlayerView[]) => { const kept = new Map<number, Kept>(); for (const v of views) { remember(kept, v); remember(kept, v); } return kept; };

test('the tricks are remembered from the views alone, each once, and a new game forgets the old one', () => {
  const [a, b] = [game(3), game(4)];
  assert.deepEqual([...seen(a.views).values()].map((k) => k.tricks), a.tricks);
  assert.deepEqual([...seen([...a.views, ...b.views]).values()].map((k) => k.tricks), b.tricks);
  // Started again in the middle of round 3.
  const middle = a.views.findIndex((v) => v.round === 3 && v.phase === 'playing' && v.lastTrick) + 1;
  assert.deepEqual([...seen([...a.views.slice(0, middle), ...b.views]).values()].map((k) => k.tricks), b.tricks);
});

test('after a reload in round 3 only the rounds that were seen whole can be told', () => {
  for (let seed = 0; seed < 40; seed++) {
    const { views } = game(seed);
    const from = views.findIndex((v) => v.round === 3 && v.phase === 'playing' && v.players.reduce((n, p) => n + p.tricksWon, 0) === 2);
    const t = turningPoint(views.at(-1)!, [...seen(views.slice(from)).values()]);
    assert.ok(!t || t.round > 3, `seed ${seed}: round ${t?.round}`);
  }
});

test('the table is shown as it stood, with nobody\'s hand on it', () => {
  let told = 0;
  for (let seed = 0; seed < 20; seed++) {
    const { views } = game(seed);
    const kept = seen(views);
    const point = turningPoint(views.at(-1)!, [...kept.values()]);
    if (!point) continue;
    told++;
    const what = { point, kept: kept.get(point.round)! };
    for (let n = 0; n <= 4; n++) {
      const v = viewAt(what, n);
      assert.deepEqual([v.hand, v.legalCardIds, v.othersHidden, v.mySideBet], [[], [], {}, null]);
      assert.equal(v.round, point.round);
      // The same moment as it was in the game: cards on the table, tricks, bids, points, whose turn.
      const was: PlayerView | undefined = views.find((w) => w.round === point.round && w.phase === 'playing' && w.players.reduce((k, p) => k + p.tricksWon, 0) === point.trick && w.currentTrick.length === n);
      if (n === 4) assert.deepEqual([v.lastTrick, v.currentTrick.length], [what.kept.tricks[point.trick], 0]);
      else {
        assert.deepEqual(v.currentTrick, was!.currentTrick);
        assert.equal(v.currentPlayer, was!.currentPlayer);
        assert.deepEqual(v.players.map((p) => [p.bid, p.tricksWon, p.score]), was!.players.map((p) => [p.bid, p.tricksWon, p.score]));
      }
    }
  }
  assert.ok(told > 3);
});
