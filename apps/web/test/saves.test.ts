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
