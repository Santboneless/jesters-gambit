// Days in a row with the daily deal (D-130): which days count, and what a clock, a second window or damaged data can do to it.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dayToPlay } from '../src/daily.ts';
import type { SavedDay, SavedDays } from '../src/daily.ts';
import { inARow, readPlayed, streakOn, streakText, withDays } from '../src/streak.ts';
import type { Played } from '../src/streak.ts';

const done: SavedDay = { moves: [0], steps: 9, result: { points: 0, hits: 0, rounds: 4 } };
const begun: SavedDay = { moves: [0], steps: 9 };
const all = (day: SavedDay, ...dates: string[]): SavedDays => Object.fromEntries(dates.map((d) => [d, day]));
/** These days played, one after the other. */
const played = (...dates: string[]): Played => dates.reduce((p, d) => withDays(p, all(done, d)), {});

describe('days in a row', () => {
  test('nothing played, the first day, the next ones', () => {
    assert.deepEqual(streakOn({}, '2026-12-24'), { now: 0, best: 0 });
    assert.deepEqual(streakOn(played('2026-12-24'), '2026-12-24'), { now: 1, best: 1 });
    assert.deepEqual(streakOn(played('2026-12-24', '2026-12-25', '2026-12-26'), '2026-12-26'), { now: 3, best: 3 });
  });

  test("today's deal can still be played: yesterday's streak is alive; a day later it is over", () => {
    const p = played('2026-12-24', '2026-12-25');
    assert.deepEqual(streakOn(p, '2026-12-26'), { now: 2, best: 2 });
    assert.deepEqual(streakOn(p, '2026-12-27'), { now: 0, best: 2 });
  });

  test('a missed day begins a new streak, and the longest one stays', () => {
    const p = played('2026-12-20', '2026-12-21', '2026-12-22', '2026-12-24');
    assert.deepEqual(p, { '2026-12-20': 3, '2026-12-24': 1 });
    assert.deepEqual(streakOn(p, '2026-12-24'), { now: 1, best: 3 });
  });

  test('over the end of a month and a year, a leap day, and the nights when the clocks change', () => {
    assert.equal(streakOn(played('2026-12-31', '2027-01-01'), '2027-01-01').now, 2);
    assert.equal(streakOn(played('2027-02-28', '2027-03-01'), '2027-03-01').now, 2);
    assert.equal(streakOn(played('2028-02-28', '2028-03-01'), '2028-03-01').now, 1);
    assert.equal(streakOn(played('2028-02-28', '2028-02-29', '2028-03-01'), '2028-03-01').now, 3);
    for (const [a, b, c] of [['2027-03-27', '2027-03-28', '2027-03-29'], ['2027-10-30', '2027-10-31', '2027-11-01'], ['2027-03-13', '2027-03-14', '2027-03-15'], ['2027-11-06', '2027-11-07', '2027-11-08']] as const) {
      assert.equal(streakOn(played(a, b, c), c).now, 3);
    }
  });

  test('only a finished game counts, and only once a day', () => {
    assert.deepEqual(withDays({}, all(begun, '2026-12-24')), {});
    const p = played('2026-12-24', '2026-12-25');
    assert.deepEqual(withDays(p, all(done, '2026-12-25')), p);
    assert.deepEqual(withDays(p, all(begun, '2026-12-25')), p);
  });

  test("midnight in the middle of a game: it counts for its own day, and the streak lives on until it is finished", () => {
    const days = { ...all(done, '2026-12-22', '2026-12-23'), ...all(begun, '2026-12-24') };
    const up = dayToPlay(days, '2026-12-25');
    assert.equal(up, '2026-12-24');
    assert.equal(streakOn(withDays({}, days), up).now, 2);
    const after = withDays({}, { ...days, ...all(done, '2026-12-24') });
    assert.equal(streakOn(after, dayToPlay({ ...days, ...all(done, '2026-12-24') }, '2026-12-25')).now, 3);
    assert.equal(streakOn(withDays(after, all(done, '2026-12-25')), '2026-12-25').now, 4);
  });

  test('a clock set back or a flight to the west: nothing counts twice, nothing is lost', () => {
    const p = played('2026-12-23', '2026-12-24', '2026-12-25');
    assert.deepEqual(streakOn(p, '2026-12-24'), { now: 2, best: 3 });
    const again = withDays(p, all(done, '2026-12-24'));
    assert.deepEqual(again, p);
    assert.deepEqual(streakOn(again, '2026-12-25'), { now: 3, best: 3 });
  });

  test('a clock that was years ahead: those days are a stretch of their own', () => {
    const p = played('2026-12-23', '2031-01-01', '2026-12-24');
    assert.deepEqual(streakOn(p, '2026-12-24'), { now: 2, best: 2 });
    // Days played in any order close a gap.
    assert.deepEqual(played('2026-12-26', '2026-12-24', '2026-12-25'), { '2026-12-24': 3 });
  });
});

describe('what is kept', () => {
  test('two lists that know different days are put together, whoever wrote last', () => {
    const p = readPlayed('{"2026-12-20":3,"2026-12-21":4,"2026-12-28":1}');
    assert.deepEqual(p, { '2026-12-20': 5, '2026-12-28': 1 });
    assert.deepEqual(withDays(p, all(done, '2026-12-25', '2026-12-26', '2026-12-27')), { '2026-12-20': 9 });
  });

  test('a long time: years of days are a few characters', () => {
    let p: Played = {};
    for (let i = 0; i < 800; i++) p = withDays(p, all(done, new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10)));
    assert.deepEqual(p, { '2026-12-24': 800 });
    assert.deepEqual(readPlayed(JSON.stringify(p)), p);
  });

  test('damaged data never throws and never makes a streak', () => {
    for (const raw of [null, '', '{', 'null', '7', '"x"', '[]', '[3]', '{"2026-02-30":2}', '{"2026-13-01":2}', '{"soon":2}', '{"2026-12-24":0}', '{"2026-12-24":-3}', '{"2026-12-24":1.5}', '{"2026-12-24":"5"}', '{"2026-12-24":null}', '{"2026-12-24":1e15}']) {
      assert.deepEqual(readPlayed(raw), {}, String(raw));
    }
    assert.deepEqual(readPlayed('{"2026-12-24":2,"x":9}'), { '2026-12-24': 2 });
    assert.deepEqual(withDays({}, all(done, '2026-02-31', '2026-12-00')), {});
  });
});

describe('where it is kept', () => {
  // The browser's storage for these tests: dailysaves.ts looks at it when it is loaded, so each test loads it anew.
  const box = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
  let n = 0;
  const saves = () => import(`../src/dailysaves.ts?${n++}`) as Promise<typeof import('../src/dailysaves.ts')>;
  const day = (back: number) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, 12); };
  beforeEach(() => box.clear());

  test('days saved before there was a streak count, also those of nine rounds', async () => {
    const { today } = await saves();
    const { localDay } = await import('../src/daily.ts');
    const [now, one, two] = [today(), localDay(day(1)), localDay(day(2))];
    assert.equal(now, localDay(day(0)));
    box.set('jg-daily', JSON.stringify({ [two]: { ...done, result: { points: 90, hits: 5, rounds: 9 } } }));
    box.set('jg-daily-4', JSON.stringify(all(done, one)));
    const { dailyStreak } = await saves();
    assert.deepEqual(dailyStreak(), { now: 2, best: 2 });
    assert.equal(box.has('jg-daily'), false);
    assert.deepEqual((await saves()).dailyStreak(), { now: 2, best: 2 }); // and they stay
  });

  test('a day that the list of games forgets still counts', async () => {
    const { save, loadPlayed } = await saves();
    box.set('jg-daily-4', JSON.stringify(all(done, '2026-01-01')));
    save(all(done, '2026-01-02'));
    assert.deepEqual(loadPlayed(), { '2026-01-01': 2 });
  });

  test('two windows: what the other one wrote in the meantime stays', async () => {
    const [a, b] = [await saves(), await saves()];
    a.save(all(done, '2026-01-01'));
    b.save(all(done, '2026-01-02'));
    a.save(all(done, '2026-01-02'));
    assert.deepEqual(a.loadPlayed(), { '2026-01-01': 2 });
  });

  test('nothing is written before a game is finished', async () => {
    (await saves()).save(all(begun, '2026-01-01'));
    assert.deepEqual([...box.keys()], ['jg-daily-4']);
  });
});

test('the words: short, and nothing before there is something to tell', () => {
  assert.equal(streakText({ now: 0, best: 0 }), '');
  assert.equal(streakText({ now: 1, best: 1 }), '');
  assert.equal(streakText({ now: 2, best: 2 }), '2 days in a row. Your longest streak so far.');
  assert.equal(streakText({ now: 3, best: 5 }), '3 days in a row. Longest streak: 5 days.');
  assert.equal(streakText({ now: 0, best: 5 }), 'Longest streak: 5 days.');
  assert.equal(streakText({ now: 1, best: 5 }), 'Longest streak: 5 days.');
  assert.equal(inARow({ now: 1, best: 5 }), '');
});
