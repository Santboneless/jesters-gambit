import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Imagined, applyAction, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, getPlayerView, legalPlays, trickWinnerIndex } from '../src/index.ts';
import type { Card, ConfigOptions, GameState, PlayedCard, PlayerView } from '../src/index.ts';
import { players } from './helpers.ts';

const cost = (c: Card, trump: string | null) => (c.kind === 'wizard' ? 1000 : c.kind === 'jester' ? -1 : c.rank + (c.suit === trump ? 100 : 0));

/** The simulator's policy, written with the real rule helpers. Costs may tie; then any of the tied cards will do. */
function choices(hand: Card[], trick: PlayedCard[], want: boolean, v: PlayerView): Card[] {
  const trump = v.trump.suit;
  const legal = legalPlays(hand, trick, { trump, mayTrumpInsteadOfFollowing: v.config.mayTrumpInsteadOfFollowing, colourAfterWizardLead: v.config.colourAfterWizardLead });
  const wins = (c: Card) => trick.length === 0 || trickWinnerIndex([...trick, { playerId: 'x', card: c }], trump) === trick.length;
  const at = (xs: Card[], pick: (...n: number[]) => number) => xs.filter((c) => cost(c, trump) === pick(...xs.map((x) => cost(x, trump))));
  if (trick.length === 0) return at(legal, want ? Math.max : Math.min);
  const good = legal.filter((c) => wins(c) === want);
  return good.length ? at(good, want ? Math.min : Math.max) : at(legal, Math.min);
}

/** Every hand open, so there is nothing to imagine: the play-out has to agree with the rules. */
function openView(s: GameState): PlayerView {
  const v = getPlayerView(s, currentPlayerId(s)!);
  return { ...v, hand: s.hands[v.you!]!, othersHidden: Object.fromEntries(s.players.filter((p) => p.id !== v.you).map((p) => [p.id, s.hands[p.id]!])) };
}

const RULES: [string, Partial<ConfigOptions>][] = [
  ['house rules', {}],
  ['official rules', { trumpRule: 'standard', mayTrumpInsteadOfFollowing: false, colourAfterWizardLead: false }],
  ['six colours', { extraSuits: ['white', 'black'] }],
];

describe('the bots\' simulator', () => {
  for (const [label, opts] of RULES) {
    test(`plays whole rounds by the real rules: ${label}`, () => {
      let rounds = 0;
      for (let seed = 1; seed <= 25; seed++) {
        let s = createGame({ players: players(4), config: createConfig({ playerCount: 4, ...opts }), seed });
        const rng = createRng(seed);
        while (s.round < 7) {
          if (s.phase === 'roundOver') { const r = applyAction(s, { type: 'startNextRound' }); assert.ok(r.ok); s = r.state; continue; }
          const id = currentPlayerId(s)!;
          if (s.phase === 'playing' && s.currentTrick.length === 0 && s.completedTricks.length === 0) {
            const v = openView(s);
            const w = new Imagined(v, [], rng);
            w.deal();
            const bids = v.players.map((p) => p.playBid ?? 0);
            const won = w.play(bids, null, []);
            // The same round with the rule helpers. With tied costs there are several right answers: skip those deals.
            const hands = s.players.map((p) => s.hands[p.id]!.slice());
            const mine = s.players.map(() => 0);
            let seat = s.leaderIndex;
            let tie = false;
            for (let t = 0; t < s.round && !tie; t++) {
              const trick: PlayedCard[] = [];
              for (let k = 0; k < 4; k++) {
                const c = choices(hands[seat]!, trick, bids[seat]! > mine[seat]!, v);
                if (c.length > 1 && !c.every((x) => x.kind !== 'number' && x.kind === c[0]!.kind)) tie = true;
                trick.push({ playerId: s.players[seat]!.id, card: c[0]! });
                hands[seat] = hands[seat]!.filter((x) => x.id !== c[0]!.id);
                seat = (seat + 1) % 4;
              }
              seat = s.players.findIndex((p) => p.id === trick[trickWinnerIndex(trick, v.trump.suit)]!.playerId);
              mine[seat]!++;
            }
            if (!tie) { assert.deepEqual(won, mine, `seed ${seed}, round ${s.round}`); rounds++; }
          }
          const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng })!, playerId: id });
          assert.ok(r.ok);
          s = r.state;
        }
      }
      assert.ok(rounds > 40, `only ${rounds} rounds compared`);
    });
  }

  for (const [label, modifiers] of [['plain', {}], ['side bets', { sideBets: true }], ['chaos', { chaos: true }], ['side bets and chaos', { sideBets: true, chaos: true }], ['sword', { doubleEdge: true }]] as const) {
    test(`counts points like the engine: ${label}`, () => {
      let s = createGame({ players: players(4), config: createConfig({ playerCount: 4, rounds: 8, modifiers }), seed: 11 });
      const rng = createRng(3);
      let compared = 0;
      let before: PlayerView[] = [];
      while (s.phase !== 'gameOver' && s.phase !== 'duel') {
        if (s.phase === 'roundOver') { const r = applyAction(s, { type: 'startNextRound' }); assert.ok(r.ok); s = r.state; continue; }
        const id = currentPlayerId(s)!;
        if (s.phase === 'playing') before = s.players.map((p) => getPlayerView(s, p.id));
        const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'medium', { rng })!, playerId: id });
        assert.ok(r.ok);
        s = r.state;
        const done = s.history.at(-1);
        if (done && done.round === s.round && (s.phase as string) !== 'playing') {
          before.forEach((v, seat) => {
            const w = new Imagined(v, [], rng);
            const pts = w.points(s.players.map((p) => done.bids[p.id]!), s.players.map((p) => done.tricksWon[p.id]!), v.mySideBet, []);
            assert.equal(pts[seat], done.scoreDelta[v.you!], `${v.you} in round ${done.round}`);
            compared++;
          });
        }
      }
      assert.ok(compared >= 28);
    });
  }

  test('a medium bot hits its bid about as often under chaos as in a plain game (the hands only move one seat)', () => {
    const rate = (chaos: boolean) => {
      let hit = 0;
      let all = 0;
      for (let seed = 1; seed <= 14; seed++) {
        let s = createGame({ players: players(4), config: createConfig({ playerCount: 4, rounds: 8, modifiers: { chaos } }), seed });
        const rng = createRng(seed);
        while (s.phase !== 'gameOver' && s.phase !== 'duel') {
          if (s.phase === 'roundOver') { const r = applyAction(s, { type: 'startNextRound' }); assert.ok(r.ok); s = r.state; continue; }
          const id = currentPlayerId(s)!;
          const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'medium', { rng })!, playerId: id });
          assert.ok(r.ok);
          s = r.state;
        }
        for (const h of s.history) for (const p of s.players) { all++; if (h.tricksWon[h.handFrom ? s.players.find((q) => h.handFrom![q.id] === p.id)!.id : p.id] === h.bids[p.id]) hit++; }
      }
      return hit / all;
    };
    assert.ok(Math.abs(rate(true) - rate(false)) < 0.09, `${rate(true)} vs ${rate(false)}`);
  });
});
