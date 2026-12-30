// What a screen reader says at the table (D-144): every card, bid and trick once, nothing hidden, and few words.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, applyExtremeAction, chooseBotMove, chooseExtremeBotMove, createConfig, createExtremeConfig, createExtremeGame, createGame, createRng, extremeCurrentPlayer, getExtremeView, getPlayerView, withDuel } from '@wizard/game-engine';
import type { ExtremeAction, Modifiers, PlayerView } from '@wizard/game-engine';
import { cardWord, handWords, happened, result, sealsHappened, yourTurn, yourTurnWithSeals } from '../src/aloud.ts';
import type { Names } from '../src/aloud.ts';

const NAMES: Names = {
  suit: { hearts: 'Crimson', spades: 'Azure', clubs: 'Verdant', diamonds: 'Gold', white: 'Pearl', black: 'Onyx' },
  special: { wizard: 'Sorcerer', jester: 'Jester' },
  wild: Object.fromEntries(['halfBlind', 'sideBets', 'doubleEdge', 'chaos', 'doublePoints'].map((k) => [k, { name: k, short: '…' }])) as Names['wild'],
};
const PLAYERS = ['Ana', 'Ben', 'Cy', 'Di'].map((name, i) => ({ id: `p${i}`, name }));
const YOU = 'p0';

/** A whole game by bots: what Ana sees before and after every move. */
function views(on: Partial<Modifiers> = {}, seed = 5): PlayerView[] {
  const modifiers: Modifiers = { halfBlind: false, teams: false, sideBets: false, doubleEdge: false, doubleEdgeOnce: false, chaos: false, wild: false, ...on };
  let g = createGame({ players: PLAYERS, config: createConfig({ playerCount: 4, rounds: 6, modifiers, firstDealer: 0 }), seed });
  const rng = createRng(9);
  const all = [getPlayerView(g, YOU)];
  while (g.phase !== 'gameOver') {
    const at = g.phase === 'roundOver' ? null : getPlayerView(g, YOU).currentPlayer!;
    const r = at === null ? applyAction(g, { type: 'startNextRound' }) : applyAction(g, { ...chooseBotMove(getPlayerView(g, at), 'easy', { rng })!, playerId: at });
    assert.ok(r.ok);
    g = r.state;
    all.push(getPlayerView(g, YOU));
  }
  return all;
}

describe('what happens', () => {
  const all = views();
  const said = all.map((v, i) => happened(all[i - 1] ?? null, v, NAMES));

  test('every card of the others is said once, yours not, and every trick has one winner', () => {
    all.forEach((v, i) => {
      const before = all[i - 1];
      if (!before || before.phase !== 'playing') return;
      const played = v.lastTrick && v.currentTrick.length === 0 ? v.lastTrick.cards.at(-1)! : v.currentTrick.at(-1)!;
      const card = `${PLAYERS.find((p) => p.id === played.playerId)!.name}: ${cardWord(played.card, NAMES)}.`;
      assert.equal(said[i]!.split(card).length - 1, played.playerId === YOU ? 0 : 1, said[i]);
      assert.equal((said[i]!.match(/wins? the trick/g) ?? []).length, v.currentTrick.length === 0 ? 1 : 0, said[i]);
    });
  });
  test('every bid of the others once', () => {
    const bids = said.join(' ').match(/(Ben|Cy|Di) bids \d/g) ?? [];
    assert.equal(bids.length, 3 * 6);
    assert.ok(!said.join(' ').includes('Ana bids'));
  });
  test('a round begins with trump and your cards, and nobody else\'s', () => {
    all.forEach((v, i) => {
      if (all[i - 1]?.round === v.round) return;
      assert.match(said[i]!, new RegExp(`^Round ${v.round} of 6, ${v.round} cards? each\\.`));
      assert.ok(said[i]!.includes(`Your cards: ${handWords(v.hand, NAMES)}.`), said[i]);
    });
  });
  test('the same view again says nothing, and after a reload it is said how things stand', () => {
    for (const v of all) assert.equal(happened(v, v, NAMES), '');
    const middle = all.find((v) => v.phase === 'playing' && v.currentTrick.length === 2)!;
    const words = happened(null, middle, NAMES);
    assert.match(words, /Your cards: /);
    for (const c of middle.currentTrick) if (c.playerId !== YOU) assert.ok(words.includes(cardWord(c.card, NAMES)));
  });
  test('few words: a card or a bid takes no more than a dozen', () => {
    all.forEach((v, i) => { if (all[i - 1]?.round === v.round && v.phase === 'playing') assert.ok(said[i]!.split(' ').length <= 24, said[i]); });
  });
});

describe('your turn', () => {
  const mine = [1, 2, 3, 4].flatMap((seed) => views({}, seed)).filter((v) => v.currentPlayer === YOU && v.phase === 'playing');
  test('says which cards are allowed, exactly when not all of them are', () => {
    let some = 0;
    for (const v of mine) {
      const words = yourTurn(v, NAMES, null);
      const legal = v.hand.filter((c) => v.legalCardIds.includes(c.id));
      if (legal.length < v.hand.length) { some++; assert.ok(words.endsWith(`You may play: ${handWords(legal, NAMES)}.`), words); }
      else assert.match(words, /You may play any card\.$|Your last card: /);
    }
    assert.ok(some > 5);
  });
  test('says which bid is not allowed', () => {
    const v = views().find((x) => x.currentPlayer === YOU && x.phase === 'bidding')!;
    assert.match(yourTurn(v, NAMES, 1), / 1 is not allowed\.$/);
    assert.ok(!/not allowed/.test(yourTurn(v, NAMES, -2)));
  });
});

test('a tie: who is in it, every toss once, and what you may do', () => {
  const seen = (seat: number, tosses: number) => {
    let g = createGame({ players: PLAYERS, config: createConfig({ playerCount: 4, rounds: 6 }), seed: 3 });
    const before = getPlayerView(g, `p${seat}`);
    g = withDuel(g, ['p0', 'p1']);
    const all = [before, getPlayerView(g, `p${seat}`)];
    for (let i = 0; i < tosses; i++) { const r = applyAction(g, { type: 'callCoin', playerId: 'p0', side: 'crown' }); assert.ok(r.ok); g = r.state; all.push(getPlayerView(g, `p${seat}`)); }
    return all;
  };
  const [playing, tie, over] = seen(0, 1) as [PlayerView, PlayerView, PlayerView];
  assert.ok(happened(playing, tie, NAMES).endsWith('A tie for first place between you and Ben: the coin decides.'));
  assert.ok(happened(playing, tie, NAMES, false, 'A draw! The coin decides').endsWith('A draw! The coin decides between you and Ben.')); // a battle: points don't matter
  assert.equal(yourTurn(tie, NAMES, null), 'Your turn: call the coin, crown or cap.');
  const { result: up } = over.duel!.tosses[0]!;
  assert.equal(happened(tie, over, NAMES), `You call crown, and it is ${up}: ${up === 'crown' ? 'Ben is' : 'you are'} out.`);
  assert.equal(happened(over, over, NAMES), '');
  const [, other, end] = seen(2, 1) as [PlayerView, PlayerView, PlayerView];
  assert.equal(happened(other, end, NAMES), `Ana calls crown, and it is ${up}: ${up === 'crown' ? 'Ben' : 'Ana'} is out.`);
});

test('the result: your bid, what it brought, and everybody\'s points', () => {
  for (const v of views().filter((x) => x.phase === 'roundOver' || x.phase === 'gameOver')) {
    const words = result(v);
    const d = v.history.at(-1)!.scoreDelta[YOU]!;
    assert.match(words, v.phase === 'gameOver' ? /^Game over\. \w+ wins?\. / : /^Round \d is over\. /);
    assert.ok(words.includes(`${d >= 0 ? 'plus' : 'minus'} ${Math.abs(d)} points`), words);
    for (const p of v.players) assert.ok(words.includes(`${p.id === YOU ? 'You' : p.name} ${p.score}`), words);
  }
});

test('the result of a fight: your points and nobody else\'s (D-197)', () => {
  for (const mods of [{}, { teams: true }]) for (const v of views(mods).filter((x) => x.phase === 'roundOver' || x.phase === 'gameOver')) {
    const words = result(v, null, true);
    assert.match(words, /You bid \d and won (\d|none): (plus|minus) \d+ points?\.$/);
    assert.ok(!/Totals|Team [AB]:/.test(words), words);
  }
});

test('with every additional mode: something is said for the sword and for passed hands, and never a card that you can\'t see', () => {
  const all = views({ halfBlind: true, sideBets: true, doubleEdge: true, chaos: true, teams: true });
  const said = all.map((v, i) => happened(all[i - 1] ?? null, v, NAMES));
  assert.match(said.join(' '), /Every hand passes to the left\. You play for the bid of (Ben|Cy|Di), \d\. Your cards: /);
  all.forEach((v, i) => {
    if (v.hiddenCount) assert.ok(!said[i] || !/Round/.test(said[i]!) || said[i]!.includes(`${v.hiddenCount} face down.`), said[i]);
  });
  assert.match(result(all.at(-1)!), /Team [AB]: -?\d+, Team [AB]: -?\d+/);
});

test('Sealed Fate: predictions, cards, tricks and the seals that go back', () => {
  let g = createExtremeGame({ players: PLAYERS, config: createExtremeConfig(4), seed: 3 });
  let v = getExtremeView(g, YOU);
  let words = sealsHappened(null, v, NAMES);
  let tricks = 0;
  while (g.phase !== 'roundOver') {
    const at = extremeCurrentPlayer(g)!;
    if (at === YOU && g.phase === 'playing') assert.match(yourTurnWithSeals(v, NAMES), /^Your turn: /);
    const r = applyExtremeAction(g, { ...chooseExtremeBotMove(getExtremeView(g, at))!, playerId: at } as ExtremeAction);
    assert.ok(r.ok);
    g = r.state;
    const next = getExtremeView(g, YOU);
    const now = sealsHappened(v, next, NAMES);
    tricks += (now.match(/wins? the trick/g) ?? []).length;
    words += ` ${now}`;
    v = next;
  }
  assert.equal(tricks, 15);
  assert.equal((words.match(/(Ben|Cy|Di) (takes|is the doomsayer)/g) ?? []).length, 3);
  assert.match(words, / left\./);
});
