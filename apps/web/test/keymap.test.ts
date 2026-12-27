// The player's own keys (D-170): what counts of a save, what can be given away and what can't, and who gets which key then.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTIONS, USUAL, bind, changed, keymapOf, refusal, written } from '../src/keymap.ts';
import type { ActionId, Keymap } from '../src/keymap.ts';

/** No key does two things. */
const single = (map: Keymap) => { const keys = Object.values(map).filter(Boolean); assert.equal(new Set(keys).size, keys.length, JSON.stringify(map)); };

test('the usual keys: each does one thing, and none of them is one that always does the same', () => {
  single(USUAL);
  for (const { id, usual } of ACTIONS) if (usual) assert.equal(refusal(usual, id), null, id);
  assert.deepEqual(keymapOf(null), USUAL);
  assert.deepEqual(changed(USUAL), {});
});

test('a free key is simply taken; a taken one changes places, and an arrow is not passed on', () => {
  const x = bind(USUAL, 'scores', 'x');
  assert.deepEqual([x.from, x.map.scores], [null, 'x']);
  assert.deepEqual(changed(x.map), { scores: 'x' });
  const c = bind(USUAL, 'scores', 'c');
  assert.deepEqual([c.from, c.map.scores, c.map.chat], ['chat', 'c', 's']);
  // W, A, S and D to choose with: the scoreboard had the S, and can't have the arrow for it.
  let map = USUAL;
  for (const [id, key] of [['up', 'w'], ['left', 'a'], ['down', 's'], ['right', 'd']] as [ActionId, string][]) { map = bind(map, id, key).map; single(map); }
  assert.deepEqual([map.scores, map.down], ['', 's']);
  assert.equal(bind(map, 'down', 'arrowdown').map.down, 'arrowdown', 'its own arrow can come back');
});

test('Esc, Enter, Tab, the digits, the arrows and the F keys stay what they are, with a word why', () => {
  for (const key of ['escape', 'enter', 'tab', '0', '7', 'arrowup', 'f5', 'shift', 'control', 'dead', '']) assert.ok(refusal(key, 'scores'), key);
  for (const key of [' ', 'x', 'ü', 'é', '+', 'pageup', 'delete']) assert.equal(refusal(key, 'scores'), null, key);
});

test('a save: what somebody chose goes before a usual key, and nonsense counts as nothing', () => {
  assert.deepEqual(keymapOf({ scores: 'r' }), { ...USUAL, scores: 'r', again: '' }, 'written by hand: R can only do one thing');
  for (const broken of ['x', 7, [], { scores: 'escape', rules: 3, chat: 'X', nobody: 'y', sound: '5' }]) assert.deepEqual(keymapOf(broken), USUAL, JSON.stringify(broken));
  for (const twice of [{ scores: 'x', rules: 'x' }, { left: 'arrowright' }, { play: 'p' }]) single(keymapOf(twice));
  const own = bind(bind(USUAL, 'play', 'e').map, 'chat', ' ').map;
  assert.deepEqual(keymapOf(JSON.parse(JSON.stringify(changed(own)))), own, 'saved and read again it is the same');
  assert.deepEqual(keymapOf({ calm: '' }), USUAL);
});

test('as they are written', () => {
  assert.deepEqual([' ', 'arrowleft', 's', 'ü', 'pageup', '', 'home'].map(written), ['Space', '←', 'S', 'Ü', 'Page up', '', 'Home']);
});
