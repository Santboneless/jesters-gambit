import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAction, cardsPlayedThisRound, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, getPlayerView, pointsWith, scoreForRound, trickWinnerIndex, turningPoint } from '../src/index.ts';
import type { Card, CompletedTrick, GameState, Modifiers, PlayerView, RoundResult, SeenRound, Suit } from '../src/index.ts';
import { jes, num, players, wiz } from './helpers.ts';

/** Tricks from who leads and the cards in turn; whoever wins leads the next one. */
function tricks(n: number, first: number, trump: Suit | null, ...cards: Card[][]): CompletedTrick[] {
  let at = first;
  return cards.map((t) => {
    const played = t.map((card, i) => ({ playerId: `p${(at + i) % n}`, card }));
    const winner = played[trickWinnerIndex(played, trump)]!.playerId;
    at = Number(winner.slice(1));
    return { cards: played, winner };
  });
}
/** A game that is over: `earlier` points of everybody, then one round with these bids and tricks. */
function game(earlier: number[], bids: number[], played: CompletedTrick[], more: { wild?: RoundResult['wild']; teams?: boolean; chaos?: boolean } = {}) {
  const ids = players(bids.length).map((p) => p.id);
  const of = (f: (i: number) => number) => Object.fromEntries(ids.map((id, i) => [id, f(i)]));
  const won = of((i) => played.filter((t) => t.winner === ids[i]).length);
  const delta = of((i) => scoreForRound(bids[i]!, won[ids[i]!]!) * (more.wild === 'doublePoints' ? 2 : 1));
  const totals = of((i) => earlier[i]! + delta[ids[i]!]!);
  const r: RoundResult = { round: 1, dealer: 'p0', trumpSuit: null, bids: of((i) => bids[i]!), tricksWon: won, scoreDelta: delta, totals, ...(more.wild ? { wild: more.wild } : {}), ...(more.chaos ? { chaos: Object.fromEntries(ids.map((id) => [id, { asBidder: 0, asHolder: 0 }])) } : {}) };
  const team = (i: number) => (more.teams ? i % (ids.length / 2) : null);
  const side = (i: number) => ids.reduce((sum, id, j) => sum + (more.teams ? (team(j) === team(i) ? totals[id]! : 0) : i === j ? totals[id]! : 0), 0);
  const winner = ids.reduce((a, _, i) => (side(i) > side(a) ? i : a), 0);
  const view = { phase: 'gameOver', winner: ids[winner]!, history: [r], players: ids.map((id, i) => ({ id, name: id, score: totals[id]!, team: team(i) })) } as unknown as PlayerView;
  const seen: SeenRound[] = [{ round: 1, trump: null, tricks: played }];
  return { view, seen, tell: () => turningPoint(view, seen) };
}
const [H, S, C] = ['hearts', 'spades', 'clubs'] as const;

describe('the trick that decided the game (D-136)', () => {
  // p1 leads the last trick with the best card and needs it; p2 comes with a Sorcerer.
  const taken = () => tricks(3, 0, null, [num(H, 5), num(H, 9), num(H, 2)], [num(S, 13), wiz(), num(S, 2)]);

  it('a card that breaks the bid of the one who would have won', () => {
    const g = game([30, 30, 30], [0, 2, 1], taken());
    assert.equal(g.view.winner, 'p2');
    const t = g.tell()!;
    assert.deepEqual({ ...t, card: t.card?.kind }, { round: 1, trick: 1, bidder: 'p1', how: 'breaks', by: 'p2', card: 'wizard', instead: 'p1' });
  });

  it('nothing where the same one wins anyway, and nothing where nobody would have won alone', () => {
    assert.equal(game([0, 0, 200], [0, 2, 1], taken()).tell(), null);
    // Without the Sorcerer: p1 30 + 40, p2 80 - 10. A tie is no other winner.
    assert.equal(game([0, 30, 80], [0, 2, 1], taken()).tell(), null);
  });

  it('a bid that comes true with the last trick, and its own card', () => {
    const g = game([0, 0, 5], [1, 0, 1], tricks(3, 0, null, [num(H, 9), num(H, 5), num(H, 2)], [num(S, 3), num(S, 2), num(S, 4)]));
    assert.deepEqual(g.tell(), { round: 1, trick: 1, bidder: 'p2', how: 'saves', by: 'p2', card: num(S, 4), instead: 'p1' });
  });

  it('a Jester that leaves a trick to somebody who has enough; without one nobody is to blame', () => {
    const one = (last: Card) => game([20, 0, 15], [1, 0, 0], tricks(3, 0, null, [num(H, 9), num(H, 5), num(H, 2)], [num(C, 9), num(C, 2), last]));
    const j = one(jes()).tell()!;
    assert.deepEqual([j.trick, j.bidder, j.how, j.by, j.card?.kind], [1, 'p0', 'breaks', 'p2', 'jester']);
    const plain = one(num(C, 3)).tell()!;
    assert.deepEqual([plain.trick, plain.bidder, plain.how, plain.by, plain.card], [1, 'p0', 'breaks', null, null]);
  });

  it('a round that was not seen from its first to its last trick is not told, and neither is chaos', () => {
    const g = game([30, 30, 30], [0, 2, 1], taken());
    assert.ok(g.tell());
    assert.equal(turningPoint(g.view, []), null);
    assert.equal(turningPoint(g.view, [{ round: 1, trump: null, tricks: [undefined, g.seen[0]!.tricks[1]] }]), null);
    assert.equal(turningPoint(g.view, [{ round: 1, trump: null, tricks: g.seen[0]!.tricks.slice(0, 1) }]), null);
    assert.equal(turningPoint({ ...g.view, phase: 'duel' }, g.seen), null);
    assert.equal(game([30, 30, 30], [0, 2, 1], taken(), { chaos: true }).tell(), null);
  });

  it('teams win together, and double points count twice', () => {
    const four = () => tricks(4, 0, null, [num(H, 9), num(H, 5), num(H, 2), num(H, 3)], [num(S, 3), num(S, 13), wiz(), num(S, 1)]);
    // Team 0 (p0, p2) against team 1 (p1, p3): p2's Sorcerer brings its own bid home and breaks p1's.
    const t = game([0, 20, 0, 30], [1, 1, 1, 0], four(), { teams: true });
    assert.equal(t.view.players.find((p) => p.id === t.view.winner)?.team, 0);
    assert.deepEqual([t.tell()?.trick, t.tell()?.by], [1, 'p2']);
    // 70 behind is too much for one trick, unless it counts twice.
    assert.equal(game([0, 0, 75], [0, 2, 1], taken()).tell(), null);
    assert.ok(game([0, 0, 75], [0, 2, 1], taken(), { wild: 'doublePoints' }).tell());
  });

  it('in games of bots: the points are counted as the game counts them, and what is told is what happened', () => {
    const off: Modifiers = { halfBlind: false, teams: false, sideBets: false, doubleEdge: false, doubleEdgeOnce: false, chaos: false };
    let told = 0;
    for (const [i, m] of [{}, {}, { teams: true }, { sideBets: true, wild: true }, { doubleEdge: true, halfBlind: true }].entries()) for (let g = 0; g < 4; g++) {
      const config = { ...createConfig({ playerCount: 4, rounds: 6 }), modifiers: { ...off, ...m } };
      let s: GameState = createGame({ players: players(4), config, seed: 100 * i + g });
      const seen: SeenRound[] = [];
      while (s.phase !== 'gameOver') {
        const id = currentPlayerId(s);
        const r = applyAction(s, id ? { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng: createRng(g), seen: cardsPlayedThisRound(s) })!, playerId: id } : { type: 'startNextRound' });
        assert.ok(r.ok);
        s = r.state;
        if (s.completedTricks.length) seen[s.round - 1] = { round: s.round, trump: s.trump.suit, tricks: s.completedTricks };
      }
      for (const r of s.history) if (!r.chaos) for (const p of s.players) assert.equal(pointsWith(r, r.tricksWon, p.id), r.scoreDelta[p.id]);
      const t = turningPoint(getPlayerView(s, 'p0'), seen);
      assert.deepEqual(turningPoint(getPlayerView(s, 'p2'), seen), t, 'the same for everybody at the table');
      if (!t) continue;
      told++;
      const r = s.history[t.round - 1]!;
      assert.equal(r.tricksWon[t.bidder] === r.bids[t.bidder], t.how === 'saves');
      const trick = seen[t.round - 1]!.tricks[t.trick]!;
      if (t.by) assert.deepEqual(trick.cards.find((c) => c.playerId === t.by)?.card, t.card);
      else assert.equal(trick.winner, t.bidder);
    }
    assert.ok(told >= 5 && told < 20, `${told} of 20 games have one`);
  });
});
