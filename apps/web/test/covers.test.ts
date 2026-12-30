// Card backs, tablecloths, coins, plates and titles that are earned (D-133, D-200): when they are yours, what can be chosen, and what a choice that no longer counts gives.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ACHIEVEMENTS, BOSSES } from '@wizard/game-engine';
import { PALETTE, SUIT_COLOURS } from '../src/art/data.ts';
import { CLOTH_EMBLEMS } from '../src/art/covers.ts';
import { COVERS, coversFor } from '../src/coverlist.ts';
import { sides } from '../src/coin.ts';
import { BACKS, CLOTHS, COINS, FRAMES, LISTS, chooseCover, chosenCover, earned } from '../src/covers.ts';
import { OLD_TABLE } from '../src/oldhall.ts';

const saves = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => saves.get(k) ?? null, setItem: (k: string, v: string) => void saves.set(k, v), removeItem: (k: string) => void saves.delete(k) } });
beforeEach(() => saves.clear());
const achieve = (...ids: string[]) => saves.set('jg-achievements', JSON.stringify({ have: Object.fromEntries(ids.map((id) => [id, 'game'])), modes: [] }));
const beat = (...ids: string[]) => saves.set('jg-bosses', JSON.stringify(Object.fromEntries(ids.map((id) => [id, { stars: { easy: 1 }, losses: 0 }]))));

test('a new player has none, and gets each by its own reason only', () => {
  assert.equal(earned().size, 0);
  for (const c of COVERS) {
    saves.clear();
    if ('boss' in c.by) beat(c.by.boss);
    else achieve(c.by.achievement);
    assert.ok(earned().has(c.id), c.id);
    // A beaten boss is a won game too.
    assert.deepEqual([...earned()].filter((id) => id !== c.id), 'boss' in c.by ? ['crown', 'title-start'] : [], `${c.id} brings nothing else`);
  }
});

test('older saves have at once what they prove: a won game, beaten bosses', () => {
  saves.set('jg-bosses', JSON.stringify(Object.fromEntries(BOSSES.filter((b) => !b.secret).map((b) => [b.id, { stars: 2, losses: 1 }])))); // as saved before there were difficulties
  assert.deepEqual([...earned()].sort(), ['arms', 'cap', 'coin-copper', 'crown', 'moth', 'royal', 'sand', 'scales', 'title-guest', 'title-start', 'water', 'window']);
  beat('witch');
  assert.ok(earned().has('moth'));
  saves.set('jg-bosses', JSON.stringify({ witch: { stars: { easy: 0 }, losses: 9 } }));
  saves.delete('jg-achievements');
  assert.equal(earned().size, 0, 'nine lost battles are not a win');
});

test('what the achievements that left the list had opened stays open, and is not new a second time (D-199)', () => {
  achieve('daily', 'week', 'friends');
  assert.deepEqual([...earned()].sort(), ['days', 'night']);
  assert.equal(chooseCover('cloth', 'night'), 'night');
  assert.deepEqual(coversFor(new Set(['gold']), new Set()).map((c) => c.id), ['night']);
});

test('choosing: yours is kept, what you have not earned is refused, the default is always free', () => {
  achieve('win', 'gold');
  assert.equal(chosenCover('back'), null);
  assert.equal(chooseCover('back', 'crown'), 'crown');
  assert.equal(chooseCover('back', 'scales'), 'crown', 'not earned: the choice stays');
  assert.equal(chooseCover('back', 'night'), 'crown', 'a cloth is no card back');
  assert.equal(chooseCover('cloth', 'night'), 'night');
  assert.deepEqual([chosenCover('back'), chosenCover('cloth')], ['crown', 'night']);
  assert.equal(chooseCover('back', null), null);
  assert.equal(saves.has('jg-back'), false);
  assert.equal(chosenCover('cloth'), 'night');
  achieve('dice', 'five', 'start');
  for (const [kind, id, not] of [['coin', 'coin-silver', 'coin-moon'], ['frame', 'frame-copper', 'frame-silver'], ['title', 'title-start', 'title-walk']] as const) {
    assert.deepEqual([chosenCover(kind), chooseCover(kind, id), chooseCover(kind, not), saves.get(`jg-${kind}`)], [null, id, id, id]);
  }
});

test('a saved choice that no longer counts gives the default', () => {
  for (const bad of ['unknown', '', 'night', 'constructor', '{"a":1}', 'scales']) {
    achieve('win', 'gold');
    saves.set('jg-back', bad);
    assert.equal(chosenCover('back'), null, bad);
  }
  saves.set('jg-back', 'crown');
  assert.equal(chosenCover('back'), 'crown');
  saves.clear();
  saves.set('jg-back', 'crown');
  saves.set('jg-achievements', 'not JSON');
  assert.equal(chosenCover('back'), null, 'the achievement is gone');
});

test('every one has a reason that exists and a name of its own, and none hangs on a secret achievement', () => {
  const all = Object.values(LISTS).flat();
  assert.equal(all.length, COVERS.length);
  assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  // Within a kind: there can be a coin and a plate of silver.
  for (const list of Object.values(LISTS)) assert.equal(new Set(list.map((c) => c.name)).size, list.length);
  // No two for the same thing, so that there is always something to look forward to.
  assert.equal(new Set(all.map((c) => JSON.stringify(c.by))).size, all.length);
  for (const { by } of all) {
    if ('boss' in by) assert.ok(BOSSES.some((b) => b.id === by.boss && !b.secret));
    else assert.ok(ACHIEVEMENTS.some((a) => a.id === by.achievement && !('hint' in a)));
  }
});

test('the drawings are whole: 48x70 or 32x32, with colours for every letter', () => {
  for (const { id, art } of BACKS) {
    assert.ok(art.rows.length === 70 && art.rows.every((r) => r.length === 48), id);
    for (const c of new Set(art.rows.join(''))) assert.ok(c in art.colours || c in PALETTE, `${id}: ${c}`);
  }
  for (const g of Object.values(CLOTH_EMBLEMS)) assert.ok(g.length === 32 && g.every((r) => r.length === 32));
});

test('the coin in another metal: the same picture, with other metal only', () => {
  const plain = sides(null).crown;
  for (const { id, art } of COINS) {
    const other = sides(art).crown;
    assert.equal(other.length, plain.length);
    let [same, new_] = [0, 0];
    for (let i = 0; i < plain.length; i += 4) {
      assert.equal(other[i + 3], plain[i + 3]);
      if (plain[i + 3]) { if ([0, 1, 2].every((k) => other[i + k] === plain[i + k])) same++; else new_++; }
    }
    assert.ok(same > 300 && new_ > 900, `${id}: ${same} the same, ${new_} new`);
  }
  assert.deepEqual(sides(null).crown, plain);
});

test('a frame is never taken for the golden ring of whose turn it is', () => {
  for (const { id, art } of FRAMES) assert.ok(apart(art.main, '#f4c542') > 0.12, `${id}: ${apart(art.main, '#f4c542').toFixed(3)}`);
});

// ---- cards stay as readable as on the old green cloth ----
const channels = (hex: string) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
const light = (hex: string) => { const [r, g, b] = channels(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
/** How different two colours look (Oklab). */
const lab = (hex: string) => {
  const [r, g, b] = channels(hex);
  const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt) as [number, number, number];
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.026 * l + 0.7828 * m - 0.8087 * s] as const;
};
const apart = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]!));

test('contrast: plates, words and every suit stand out from each cloth at least as well as from the old one', () => {
  const suits = Object.values(SUIT_COLOURS).slice(0, 4).map((s) => s.main);
  const worst = (cloth: readonly string[], of: (tone: string) => number) => Math.min(...cloth.map(of));
  const nearest = (cloth: readonly string[]) => worst(cloth, (t) => Math.min(...suits.map((s) => apart(s, t))));
  for (const { id, art } of CLOTHS) {
    for (const [i, tone] of art.cloth.entries()) assert.ok(light(tone) <= light(OLD_TABLE.cloth[i]!), `${id}, step ${i}: ${light(tone).toFixed(4)} against ${light(OLD_TABLE.cloth[i]!).toFixed(4)}`);
    for (const paper of ['#ecdcb3', '#f3e6c8', '#f7ecd2']) assert.ok(worst(art.cloth, (t) => contrast(paper, t)) >= worst(OLD_TABLE.cloth, (t) => contrast(paper, t)), id);
    if (process.env['SHOW']) console.log(id, 'plate', worst(art.cloth, (t) => contrast('#ecdcb3', t)).toFixed(2), 'old', worst(OLD_TABLE.cloth, (t) => contrast('#ecdcb3', t)).toFixed(2), 'suit', nearest(art.cloth).toFixed(3), 'old', nearest(OLD_TABLE.cloth).toFixed(3), 'suit contrast', suits.map((s) => worst(art.cloth.slice(1, 5), (t) => contrast(s, t)).toFixed(2)).join(' '), 'old', suits.map((s) => worst(OLD_TABLE.cloth.slice(1, 5), (t) => contrast(s, t)).toFixed(2)).join(' '));
    assert.ok(nearest(art.cloth) >= nearest(OLD_TABLE.cloth), `${id}: a suit is closer to this cloth than Verdant is to the green one`);
  }
});
