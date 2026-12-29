// The deal (D-159): who gets a card when. How it looks is tried in e2e/feel.spec.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dealPlan, fromDealer, landings } from '../src/feel.ts';

const seats = (n: number, dealer: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isDealer: i === dealer }));

test('from the dealer\'s left on, the dealer last', () => {
  assert.deepEqual(fromDealer(seats(4, 1)), ['p2', 'p3', 'p0', 'p1']);
  assert.deepEqual(fromDealer(seats(3, 2)), ['p0', 'p1', 'p2']);
});

test('you get all of your cards one after the other, in time for the trump, and the air never gets crowded', () => {
  for (let players = 3; players <= 12; players++) for (let cards = 1; cards <= 20; cards++) for (const dealer of [0, 1, players - 1]) {
    const order = fromDealer(seats(players, dealer));
    const plan = dealPlan({ order, you: 'p0', cards });
    const lands = landings({ order, you: 'p0', cards });
    const what = `${players} players, ${cards} cards, dealer ${dealer}`;
    assert.equal(lands.length, cards, what);
    assert.deepEqual(plan.filter((f) => f.to === 'p0').map((f) => f.card), Array.from({ length: cards }, (_, i) => i), what);
    assert.ok(lands.every((t, i) => i === 0 || t > lands[i - 1]!), what);
    assert.ok(lands[0]! >= 600 && lands.at(-1)! <= 1500, `${what}: ${lands.at(-1)}`); // the bids are locked for 1600 ms
    assert.ok(plan.length <= 44 + players, `${what}: ${plan.length}`);
    // Everybody else sees something fly to them, and the dealer doesn't deal to himself (unless it is you).
    for (const id of order.slice(0, -1)) assert.ok(plan.some((f) => f.to === id), what);
    if (order.at(-1) !== 'p0') assert.ok(!plan.some((f) => f.to === order.at(-1)), what);
  }
});
