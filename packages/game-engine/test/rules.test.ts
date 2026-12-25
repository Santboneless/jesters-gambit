import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ledSuit, legalPlays, bidState, scoreForRound, trickWinnerIndex } from '../src/index.ts';
import { jes, num, trick, wiz } from './helpers.ts';

describe('special cards', () => {
  test('multiple Sorcerers: the first one wins', () => {
    assert.equal(trickWinnerIndex(trick(num('hearts', 13), wiz(), wiz(), num('spades', 13)), 'spades'), 1);
  });
  test('Sorcerer beats trump', () => {
    assert.equal(trickWinnerIndex(trick(num('spades', 13), num('hearts', 2), wiz()), 'spades'), 2);
  });
  test('all Jesters: the first Jester wins', () => {
    assert.equal(trickWinnerIndex(trick(jes(), jes(), jes()), 'hearts'), 0);
  });
  test('Jesters lose to any number card', () => {
    assert.equal(trickWinnerIndex(trick(jes(), jes(), num('clubs', 1)), null), 2);
  });
  test('Jester lead: the first number card sets the led suit', () => {
    const t = trick(jes(), num('clubs', 4), num('hearts', 13), num('clubs', 9));
    assert.equal(ledSuit(t), 'clubs');
    assert.equal(trickWinnerIndex(t, null), 3);
  });
  test('Sorcerer lead: no suit to follow', () => {
    assert.equal(ledSuit(trick(wiz())), null);
    assert.equal(ledSuit(trick(jes(), wiz(), num('hearts', 3))), null);
  });
});

describe('follow suit', () => {
  const hand = [num('hearts', 2), num('spades', 10), wiz(), jes()];
  test('must follow led suit when able, but specials are always allowed', () => {
    const ids = legalPlays(hand, trick(num('hearts', 9))).map((c) => c.id);
    assert.equal(ids.length, 3);
    assert.ok(!ids.includes('S10'));
  });
  test('void in led suit: anything goes', () => {
    assert.equal(legalPlays(hand, trick(num('clubs', 9))).length, 4);
  });
  test('leading or after a Sorcerer lead: anything goes', () => {
    assert.equal(legalPlays(hand, []).length, 4);
    assert.equal(legalPlays(hand, trick(wiz(), num('clubs', 3))).length, 4);
  });
  test('after a Jester lead the next number card defines the suit', () => {
    assert.equal(legalPlays(hand, trick(jes())).length, 4);
    assert.equal(legalPlays(hand, trick(jes(), num('spades', 1))).length, 3);
  });
});

describe('house rule: trump instead of following (mayTrumpInsteadOfFollowing)', () => {
  const hand = [num('hearts', 2), num('spades', 10), num('clubs', 5), wiz(), jes()];
  const ids = (opts: object) => legalPlays(hand, trick(num('hearts', 9)), opts).map((c) => c.id).sort();
  test('holding the led suit and trump: may play led suit, trump, or specials, but not other colours', () => {
    const r = ids({ trump: 'spades', mayTrumpInsteadOfFollowing: true });
    assert.ok(r.includes('H2') && r.includes('S10'));
    assert.ok(!r.includes('C5'));
    assert.equal(r.length, 4);
  });
  test('official rules: holding the led suit, trump is not allowed', () => {
    const r = ids({ trump: 'spades', mayTrumpInsteadOfFollowing: false });
    assert.ok(!r.includes('S10'));
    assert.equal(r.length, 3);
  });
  test('no trump suit this round: must follow the led suit as usual', () => {
    assert.equal(ids({ trump: null, mayTrumpInsteadOfFollowing: true }).length, 3);
  });
  test('void in the led suit: anything goes either way', () => {
    assert.equal(legalPlays(hand, trick(num('diamonds', 9)), { trump: 'spades', mayTrumpInsteadOfFollowing: true }).length, 5);
  });
  test('trump led: must follow trump (nothing changes)', () => {
    assert.equal(legalPlays(hand, trick(num('spades', 3)), { trump: 'spades', mayTrumpInsteadOfFollowing: true }).length, 3);
  });
});

describe('house rule: colour after a Sorcerer lead (colourAfterWizardLead, D-025)', () => {
  const hand = [num('hearts', 2), num('clubs', 9), num('spades', 4), jes()];
  test('a Sorcerer lead: the first coloured card after it sets the colour to follow', () => {
    assert.equal(ledSuit(trick(wiz(), num('hearts', 7)), true), 'hearts');
    const r = legalPlays(hand, trick(wiz(), num('hearts', 7)), { colourAfterWizardLead: true }).map((c) => c.id);
    assert.deepEqual(r.sort(), [hand[0]!.id, hand[3]!.id].sort()); // hearts or a special card
  });
  test('a chain of Sorcerers and Jesters: the first coloured card counts', () => {
    assert.equal(ledSuit(trick(jes(), wiz(), jes(), num('clubs', 3), num('hearts', 12)), true), 'clubs');
    assert.equal(ledSuit(trick(wiz(), jes()), true), null); // no colour yet: anything goes
  });
  test('right after the Sorcerer (no colour yet) anything may be played', () => {
    assert.equal(legalPlays(hand, trick(wiz()), { colourAfterWizardLead: true }).length, 4);
  });
  test('official rule (off): after a Sorcerer lead nobody has to follow', () => {
    assert.equal(legalPlays(hand, trick(wiz(), num('hearts', 7)), { colourAfterWizardLead: false }).length, 4);
  });
  test('the Sorcerer still wins the trick', () => {
    assert.equal(trickWinnerIndex(trick(wiz(), num('hearts', 7), num('hearts', 13)), 'spades'), 0);
  });
});

describe('trump', () => {
  test('highest trump wins over higher led-suit card', () => {
    assert.equal(trickWinnerIndex(trick(num('hearts', 13), num('spades', 2), num('spades', 5)), 'spades'), 2);
  });
  test('off-suit non-trump never wins', () => {
    assert.equal(trickWinnerIndex(trick(num('hearts', 3), num('clubs', 13)), 'diamonds'), 0);
  });
  test('no trump: highest of led suit wins', () => {
    assert.equal(trickWinnerIndex(trick(num('hearts', 3), num('hearts', 12), num('hearts', 7)), null), 1);
  });
  test('trump led: highest trump wins', () => {
    assert.equal(trickWinnerIndex(trick(num('spades', 3), num('spades', 9), num('hearts', 13)), 'spades'), 1);
  });
});

describe('scoring', () => {
  test('zero bid made exactly = 20', () => assert.equal(scoreForRound(0, 0), 20));
  test('nonzero exact = 20 + 10 per trick', () => assert.equal(scoreForRound(3, 3), 50));
  test('under = −10 per trick of error', () => assert.equal(scoreForRound(3, 1), -20));
  test('over = −10 per trick of error', () => assert.equal(scoreForRound(0, 2), -20));
});

describe('how a bid stands', () => {
  test('it needs more, and there are enough tricks left', () => assert.equal(bidState(2, 1, 1), 'open'));
  test('reached: one more would break it, also a bid of 0 before the first trick', () => {
    assert.equal(bidState(2, 2, 3), 'exact');
    assert.equal(bidState(0, 0, 5), 'exact');
    assert.equal(bidState(1, 1, 0), 'exact');
  });
  test('one too many', () => assert.equal(bidState(0, 1, 4), 'over'));
  test('out of reach before the round is over', () => {
    assert.equal(bidState(3, 1, 1), 'short');
    assert.equal(bidState(1, 0, 0), 'short');
  });
});
