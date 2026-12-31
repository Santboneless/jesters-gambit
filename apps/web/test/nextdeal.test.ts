// How long until the next cards and the next odd rules (D-207), by the player's own clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mondayOf } from '../src/weekly.ts';
import { localDay } from '../src/daily.ts';
import { nextDeal, untilDeal } from '../src/nextdeal.ts';

test('the next day and the next week begin when the games say so', () => {
  for (let i = 0; i < 400; i++) {
    const now = new Date(2026, 11, 20 + i, i % 24, (i * 7) % 60);
    const [day, week] = [nextDeal('daily', now), nextDeal('weekly', now)];
    assert.notEqual(localDay(day), localDay(now));
    assert.equal(localDay(new Date(day.getTime() - 1)), localDay(now));
    assert.equal(mondayOf(localDay(new Date(week.getTime() - 1))), mondayOf(localDay(now)));
    assert.equal(mondayOf(localDay(week)), localDay(week));
  }
});

test('in days, hours or minutes, whatever fits', () => {
  const thursday = (h: number, m = 0) => new Date(2026, 11, 31, h, m);
  assert.equal(untilDeal('daily', thursday(0)), 'in 24 h');
  assert.equal(untilDeal('daily', thursday(18, 50)), 'in 5 h');
  assert.equal(untilDeal('daily', thursday(23, 0)), 'in 1 h');
  assert.equal(untilDeal('daily', thursday(23, 1)), 'in 59 min');
  assert.equal(untilDeal('daily', new Date(2026, 11, 31, 23, 59, 59, 900)), 'in 1 min');
  assert.equal(untilDeal('weekly', thursday(12)), 'in 4 days');
  assert.equal(untilDeal('weekly', new Date(2027, 0, 2, 13)), 'in 35 h');
  assert.equal(untilDeal('weekly', new Date(2027, 0, 3, 20)), 'in 4 h');
});
