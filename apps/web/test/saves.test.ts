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
