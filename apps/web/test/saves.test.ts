// What a browser keeps, all of it together: damaged, written by a second window, by a newer version, or with no room left.
// Nobody may lose a run, a star, an achievement or a day in a row. The rules of each part: road, daily and streak.test.ts;
// the pages: e2e/saves.spec.ts.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

const box = new Map<string, string>();
/** Nothing new fits in; what is there can still be read and taken out. */
let full = false;
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => box.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new DOMException('no room', 'QuotaExceededError'); box.set(k, v); },
  removeItem: (k: string) => void box.delete(k),
} });
const kept = (key: string): unknown => JSON.parse(box.get(key) ?? 'null');
const keep = (key: string, value: unknown) => void box.set(key, JSON.stringify(value));
beforeEach(() => { box.clear(); full = false; });

const { loadProgress, record } = await import('../src/story.ts');
const { NOTHING, giveUp, loadRuns, readRuns, saveRuns, startOver, startRun } = await import('../src/road.ts');
const { countNow, clearStats, loadStats } = await import('../src/stats.ts');
const { update } = await import('../src/achieved.ts');

describe('two windows', () => {
  test('story mode: what was fought in the other one stays', () => {
    loadProgress(); // this window opens the page …
    keep('jg-bosses', { goblin: { stars: { medium: 3 }, losses: 1 } }); // … and in the other one the goblin is beaten
    const now = record('goblin', 'medium', 1);
    assert.deepEqual([now.goblin!.stars.medium, now.goblin!.losses], [3, 1]);
    record('witch', 'hard', 0);
    assert.deepEqual(Object.entries(loadProgress()).map(([id, b]) => [id, b.stars.medium, b.losses]), [['goblin', 3, 1], ['witch', 0, 1]]);
  });
});

describe('no room left', () => {
  test('days in a row from before D-122 are not thrown away before they are written down', async () => {
    const day = { moves: [], steps: 0, result: { points: 90, hits: 5, rounds: 9 } };
    keep('jg-daily', { '2026-11-01': day, '2026-11-02': day, '2026-11-03': day });
    full = true;
    const page = (n: number) => import(`../src/dailysaves.ts?full${n}`) as Promise<typeof import('../src/dailysaves.ts')>;
    assert.equal((await page(1)).dailyStreak().best, 3);
    assert.ok(box.has('jg-daily'), 'the only place where they are');
    full = false;
    assert.equal((await page(2)).dailyStreak().best, 3);
    assert.deepEqual([kept('jg-daily-played'), box.has('jg-daily')], [{ '2026-11-01': 3 }, false]);
  });
});

describe('damaged', () => {
  test('a seat that leads nowhere is none: nobody waits for a game that never comes', async () => {
    const { loadSession } = await import('../src/connection.ts');
    for (const bad of ['', '{', '5', 'true', '"x"', '[]', '{}', '[null]', '{"token":5,"code":"ABCD"}', '{"token":"","code":"ABCD"}', '{"token":"t"}']) {
      box.set('wizard.session', bad);
      assert.equal(loadSession(), null, bad);
    }
    keep('wizard.session', { token: 't', code: 'ABCD' });
    assert.deepEqual(loadSession(), { token: 't', code: 'ABCD' });
  });
  test('a theme that there is not gives the first one', async () => {
    const { chosenLook, restoreLook } = await import('../src/art/theme.ts');
    for (const bad of ['', 'nobody', 'constructor', '__proto__', 'toString']) {
      box.set('jg-look', bad);
      await restoreLook();
      assert.equal(chosenLook(), 'medieval', bad);
    }
  });
});

describe('from a newer version, opened by this one', () => {
  test('story mode: its bosses and its difficulties stay', () => {
    keep('jg-bosses', { goblin: { stars: { easy: 2, nightmare: 3 }, losses: 1, met: true }, vampire: { stars: { hard: 1 }, losses: 4 } });
    record('goblin', 'easy', 3);
    record('witch', 'easy', 0);
    const all = kept('jg-bosses') as Record<string, { stars: Record<string, number>; losses: number }>;
    assert.deepEqual([all['goblin']!.stars['easy'], all['goblin']!.stars['nightmare'], all['witch']!.losses], [3, 3, 1]);
    assert.deepEqual(all['vampire'], { stars: { hard: 1 }, losses: 4 });
    assert.deepEqual(Object.keys(loadProgress()), ['goblin', 'witch']);
  });
  test('statistics and achievements: what it counts stays', () => {
    keep('jg-stats', { bots: { games: 2, wins: 1, bids: [], bestRound: 30, bestGame: 60 }, ghosts: { games: 7 }, row: 1, longestRow: 1, counted: [] });
    countNow({ id: 'g', against: 'bots', you: 'you', config: {}, won: true, history: [{ round: 1, dealer: 'x', trumpSuit: null, bids: { you: 1, x: 0 }, tricksWon: { you: 1, x: 0 }, scoreDelta: { you: 30, x: 20 }, totals: { you: 30, x: 20 } }] });
    assert.equal(loadStats().bots.games, 3);
    clearStats();
    assert.deepEqual([loadStats().bots.games, (kept('jg-stats') as Record<string, unknown>)['ghosts']], [0, { games: 7 }]);
    keep('jg-achievements', { have: { later: 'g9' }, modes: ['chess', 'chaos'], shown: 4 });
    update((a) => ({ have: { ...a.have, win: 'g' }, modes: ['teams', ...a.modes] }));
    assert.deepEqual(kept('jg-achievements'), { have: { later: 'g9', win: 'g' }, modes: ['teams', 'chaos', 'chess'], shown: 4 });
  });
  test('the Road: its best stays, and a run on a road that is not known here waits', () => {
    const theirs = { ...startRun(NOTHING, 5, 9, 'easy'), level: 'endless', bosses: 21 };
    keep('jg-road', { run: theirs, best: { easy: { bosses: 2, damage: 9 }, endless: { bosses: 30, damage: 1 } }, last: null });
    assert.equal(loadRuns().run, null, 'not taken for another road');
    // A run of this version comes, goes on and ends in between.
    saveRuns({ ...loadRuns(), run: startRun(loadRuns(), 6, 1, 'easy') });
    saveRuns(startOver(loadRuns(), 7, 2, 'hard'));
    saveRuns(giveUp(loadRuns()));
    assert.deepEqual(kept('jg-road'), { run: null, best: { easy: { bosses: 2, damage: 9 }, endless: { bosses: 30, damage: 1 } }, last: null, waiting: theirs });
    // As the newer version will find it, which knows that road: it goes on, and doesn't wait any more.
    const known = { ...theirs, level: 'hard', bosses: 3, picked: 3 };
    keep('jg-road', { ...(kept('jg-road') as object), waiting: known });
    assert.deepEqual(loadRuns().run, known);
    saveRuns(loadRuns());
    assert.deepEqual([(kept('jg-road') as { run: unknown }).run, 'waiting' in (kept('jg-road') as object)], [known, false]);
  });
  test('what was saved before there were four roads is written anew, not kept beside it', () => {
    keep('jg-road', { run: null, best: { bosses: 4, damage: 500 }, last: null });
    saveRuns(loadRuns());
    assert.deepEqual(kept('jg-road'), { run: null, best: { medium: { bosses: 4, damage: 500 } }, last: null });
  });
});

test('a run whose number was damaged leaves room for the next one', () => {
  for (const began of [Number.MAX_SAFE_INTEGER, 1e300, -1]) {
    const saved = readRuns(JSON.stringify({ ...NOTHING, run: { ...startRun(NOTHING, 1, 1, 'easy'), began }, last: { bosses: 1, damage: 5, began, level: 'easy' } }));
    const next = startOver(saved, 1_766_700_000_000, 2, 'easy');
    assert.deepEqual(readRuns(JSON.stringify(next)).run, next.run, String(began));
  }
});
