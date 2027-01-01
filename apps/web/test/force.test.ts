// How hard a blow is (D-209): one measure, from fifty to trillions, for all that is seen and heard of it. The same numbers in C#: native/tools/blow.mjs.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HIT_TIERS, breathOf, burstOf, calmOf, embersOf, forceOf, heatOf, kickOf, noteOf, painOf, shakeOf, sizeOf, stepOf, stopOf, thrownBack, tierOf, tremor } from '../src/force.ts';
import { SETTLE_MS, landing, timing } from '../src/roadsum.ts';

const DAMAGE = [50, 500, 5000, 50_000, 1e6, 5e7, 1e9, 1e12];
const climbs = (of: (n: number) => number, by = 0) => DAMAGE.slice(1).forEach((n, i) => assert.ok(of(n) > of(DAMAGE[i]!) + by, `${of(n)} at ${n} is no more than ${of(DAMAGE[i]!)} before`));

describe('how hard a blow is', () => {
  test('everything grows with the size of the number, all the way up', () => {
    climbs(sizeOf, 0.9);
    climbs(tierOf);
    climbs((n) => shakeOf(sizeOf(n)).far, 1);
    climbs((n) => shakeOf(sizeOf(n)).ms, 20);
    climbs((n) => kickOf(sizeOf(n)).far);
    climbs((n) => stopOf(sizeOf(n)), 5);
    climbs((n) => burstOf(sizeOf(n)).ring, 20);
    climbs((n) => embersOf(sizeOf(n)));
    climbs(stepOf);
    assert.deepEqual([99, 100, 999, 1000, 999_999, 1e6, 1e9, 1e15].map(tierOf), [0, 1, 1, 2, 4, 5, 8, 14]);
    assert.deepEqual(DAMAGE.map(heatOf), ['0', '1', '2', '3', 'million', 'million', 'billion', 'trillion']);
  });
  test('the film of his face goes forwards at every size: otherwise the browser refuses it, and his life would not fall', () => {
    for (const n of [1, 5, 10, 11, 12, 15, 20, 30, 47, 48, 50, 90, 100, 999, 1e4, 1e6, 1e9, 1e15]) for (const share of [0, 0.05, 0.3, 1]) {
      const { at } = thrownBack(forceOf(n, share), stopOf(sizeOf(n)));
      assert.ok(at.every((x, i) => x >= (at[i - 1] ?? 0) && x < 1), `${n}, ${share}: ${at}`);
    }
  });
  test('and nothing ever gets too much: how far it shakes, how long it stands still, what flies, how high it sings', () => {
    for (const n of [0, 1, ...DAMAGE, 1e15, 9e18]) {
      const f = forceOf(n, 5);
      const { sparks, chips, cracks, coins, stars, rings } = burstOf(f);
      assert.ok(shakeOf(f).far < 44 && shakeOf(f).ms <= 900 && shakeOf(f).turn < 1, `${n}`);
      // It is over before the results come, with buttons that must not move away.
      assert.ok(stopOf(f) < 190 && stopOf(f) + shakeOf(f).ms < SETTLE_MS + calmOf(sizeOf(n)) + 130, `${n}`);
      assert.ok(sparks + chips + cracks + coins + stars + rings < 330);
      assert.ok(stepOf(n) <= 22 && noteOf(stepOf(n)).octave <= HIT_TIERS.bell);
      for (const x of landing(f, true)) assert.ok(x.tier <= (HIT_TIERS as Record<string, number>)[x.name]! && x.volume <= 1);
    }
  });
  test('a small blow takes no longer than it always has, and the hugest about a second more', () => {
    const plain = 560 + 220 + 240 + 950;
    const long = (total: number, last = false) => timing({ base: total, parts: [], total, last }).ends;
    for (const n of [0, 20, 90, 300]) assert.equal(long(n), plain);
    assert.ok(long(1e6) > plain + 100 && long(1e6) < plain + 300);
    assert.ok(long(9e15, true) < plain + 1000 && long(1e6, true) > long(1e6));
    assert.ok(breathOf(sizeOf(5000)) === 0 && breathOf(sizeOf(1e6)) > 50);
  });
  test('in the story, where the numbers are small, the part of his life counts, and on you only that', () => {
    assert.ok(forceOf(80, 0.6) > forceOf(80, 0.1) + 0.5);
    assert.ok(painOf(0.6) > painOf(0.2) && painOf(3) === 4);
    assert.equal(forceOf(0, 1), 0);
  });
  test('the table jumps up when it is hit, dies away, and stands where it stood', () => {
    const by = shakeOf(5);
    assert.ok(tremor(by, 0).y < -by.far * 0.99);
    const far = (from: number, to: number) => Math.max(...Array.from({ length: 60 }, (_, i) => { const { x, y } = tremor(by, from + ((to - from) * i) / 60); return Math.hypot(x, y); }));
    assert.ok(far(0, 200) > 2 * far(300, 400) && far(300, 400) > 2 * far(520, by.ms));
    assert.deepEqual(tremor(by, by.ms), { x: 0, y: 0, turn: 0, room: 0 });
  });
});
