// The way of story mode (D-196) and the help for those who are stuck (D-198): what is open, where it goes on, what is offered after
// lost battles, which piece of the tale is due (D-205), and how the old story made room for it (D-206).
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { BOSSES, DIFFICULTIES, TALE, bossById } from '@wizard/game-engine';
import type { BossId, Difficulty } from '@wizard/game-engine';

const box = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
beforeEach(() => { box.clear(); box.set('jg-story-anew', '1'); });
const { STUCK, WAY, beginAnew, deckCard, bossCard, everBeaten, hadOldStory, helpFor, isBeaten, isOpen, isPassed, listed, loadProgress, nextStop, passBy, record, storySoFar } = await import('../src/story.ts');
const { arrival, atShelf, due, soFar, toTell, told, wasTold, worldToTell } = await import('../src/tales.ts');
const { everAchieved } = await import('../src/achieved.ts');
const { earned } = await import('../src/covers.ts');

const save = (all: Record<string, unknown>) => void box.set('jg-story', JSON.stringify(all));
const kept = () => JSON.parse(box.get('jg-story')!) as Record<string, Record<string, unknown>>;
const open = () => { const p = loadProgress(); return BOSSES.filter((b) => isOpen(p, b)).map((b) => b.id); };
const lose = (id: BossId, at: Difficulty, times: number) => { for (let i = 0; i < times; i++) record(id, at, 0); return loadProgress(); };
const help = (id: BossId, at: Difficulty) => { const h = helpFor(loadProgress(), bossById(id), at); return !h ? null : 'easier' in h ? h.easier : `on to ${h.on.id}`; };

describe('what is open', () => {
  test('one after the other; lost battles open nothing any more', () => {
    assert.deepEqual(open(), ['goblin']);
    lose('goblin', 'medium', 9);
    assert.deepEqual(open(), ['goblin']);
    record('goblin', 'easy', 1);
    assert.deepEqual(open(), ['goblin', 'golem']);
    passBy('golem');
    assert.deepEqual(open(), ['goblin', 'golem', 'giant']);
  });
  test('he comes when all sixteen are beaten, not when one was only passed by', () => {
    for (const b of WAY) if (b.id !== 'dragon') record(b.id, 'medium', 1);
    passBy('dragon');
    const p = loadProgress();
    assert.deepEqual([listed(p).length, isPassed(p, bossById('dragon')), nextStop(p)!.id], [16, true, 'dragon']);
    assert.deepEqual([storySoFar().beaten, storySoFar().total, storySoFar().next!.id], [15, 16, 'dragon']);
    record('dragon', 'easy', 1);
    assert.deepEqual([listed(loadProgress()).length, isPassed(loadProgress(), bossById('dragon')), nextStop(loadProgress())!.id, storySoFar().secret], [17, false, 'wizard', true]);
    record('wizard', 'easy', 1);
    assert.equal(nextStop(loadProgress()), null);
    assert.deepEqual([storySoFar().beaten, storySoFar().total], [17, 17]);
  });
  test('after a boss it goes on behind it, or else where something was left', () => {
    for (const id of ['goblin', 'golem', 'queen'] as const) record(id, 'medium', 1);
    const next = (after: BossId) => nextStop(loadProgress(), bossById(after))!.id;
    assert.deepEqual([next('goblin'), next('queen')], ['giant', 'witch']);
    passBy('giant');
    assert.deepEqual([next('goblin'), nextStop(loadProgress())!.id], ['witch', 'witch']);
  });
});

describe('help after five lost battles in a row', () => {
  test('a lower difficulty, if this boss was never fought on any lower one; again after every further loss', () => {
    lose('goblin', 'hard', STUCK - 1);
    assert.equal(help('goblin', 'hard'), null);
    lose('goblin', 'hard', 1);
    assert.equal(help('goblin', 'hard'), 'medium');
    lose('goblin', 'hard', 1);
    assert.equal(help('goblin', 'hard'), 'medium');
    record('goblin', 'easy', 0);
    assert.equal(help('goblin', 'hard'), null);
    assert.equal(help('goblin', 'medium'), null);
  });
  test('on Easy the next boss, also when the row began higher up; a win ends the row', () => {
    lose('goblin', 'medium', 4);
    assert.equal(help('goblin', 'medium'), null);
    lose('goblin', 'easy', 1);
    assert.equal(help('goblin', 'easy'), 'on to golem');
    record('goblin', 'easy', 1);
    lose('goblin', 'easy', 4);
    assert.equal(help('goblin', 'easy'), null);
    lose('goblin', 'easy', 1);
    assert.equal(help('goblin', 'easy'), null, 'beaten already: the next one is open');
  });
  test('nobody comes after the Jester or the Sorcerer, but an easier battle there is', () => {
    for (const id of ['jester', 'wizard'] as const) {
      lose(id, 'easy', 7);
      assert.equal(help(id, 'easy'), null);
      box.clear();
      lose(id, 'challenge', 5);
      assert.equal(help(id, 'challenge'), 'hard');
    }
  });
  test('difficulties with stars were tried, whatever else is written there', () => {
    save({ goblin: { stars: { easy: 1, medium: 0, hard: 0, challenge: 0 }, losses: 20 } });
    assert.deepEqual([loadProgress().goblin!.row, loadProgress().goblin!.tried], [0, ['easy']]);
    lose('goblin', 'medium', 5);
    assert.equal(help('goblin', 'medium'), null);
  });
  test('what a newer version writes there stays', () => {
    save({ goblin: { stars: { easy: 2, nightmare: 3 }, losses: 1, row: 1, tried: ['easy', 'nightmare'], mood: 'sulking' }, vampire: { stars: { hard: 1 }, losses: 4 } });
    record('goblin', 'medium', 0);
    passBy('goblin');
    assert.deepEqual(kept(), {
      goblin: { stars: { easy: 2, medium: 0, hard: 0, challenge: 0, nightmare: 3 }, losses: 2, row: 2, tried: ['easy', 'nightmare', 'medium'], passed: true, mood: 'sulking' },
      vampire: { stars: { hard: 1 }, losses: 4 },
    });
  });
  test('junk in the new fields is nothing', () => {
    for (const junk of [null, 'x', -4, {}, [1, null], 1e99]) {
      save({ goblin: { stars: { easy: 1 }, losses: 2, row: junk, tried: junk, passed: junk } });
      const r = loadProgress().goblin!;
      assert.ok(Number.isInteger(r.row) && r.row >= 0 && r.tried.every((d) => DIFFICULTIES.includes(d)) && !r.passed, JSON.stringify(junk));
    }
  });
});

describe('the tale', () => {
  test('first the shelf; then the world of the book that was opened and the letter, once; then only what has just happened', () => {
    assert.ok(atShelf());
    assert.deepEqual(toTell()!.pages.map((p) => [p.what, p.place, p.text]), [...TALE.world.map((x, i) => ['world:medieval', `world${i}`, x]), ...TALE.begin.map((x, i) => ['begin', `begin${i}`, x])]);
    // Read as far as the letter: the world isn't told again, and the shelf doesn't come back.
    told('world:medieval');
    assert.ok(!atShelf());
    assert.deepEqual([toTell()!.pages.map((p) => p.text), worldToTell()], [TALE.begin, []]);
    told('begin');
    assert.equal(toTell(), null);
    due('goblin');
    assert.deepEqual(toTell()!.pages.map((p) => [p.title, p.place, p.text]), [['The Old Road', 'goblin', TALE.stops.goblin.after]]);
    told('goblin');
    assert.equal(toTell(), null);
    due('by');
    assert.deepEqual(toTell()!.pages.map((p) => [p.place, p.text]), [['by', TALE.by]]);
    told('by');
    due('by');
    assert.equal(toTell(), null, 'the long way round is told once');
    due('wizard');
    assert.deepEqual(toTell()!.pages.map((p) => [p.place, p.text]), [['wizard', TALE.stops.wizard.after], ...TALE.end.map((x, i) => [`end${i}`, x])]);
    assert.deepEqual([...new Set(toTell()!.pages.map((p) => p.what))], ['wizard'], 'one piece: it is told when all of it was read');
  });
  test('what you find at a place is told when you come there, once', () => {
    assert.deepEqual(arrival('golem').map((p) => [p.title, p.place, p.text]), [['The Quarry', 'golem', TALE.stops.golem.arrive]]);
    told('golem');
    assert.deepEqual(arrival('golem'), []);
  });
  test('it can be read again as far as somebody has come', () => {
    told('begin');
    record('goblin', 'easy', 1);
    told('golem');
    const p = loadProgress();
    assert.deepEqual(soFar(p, listed(p)).map((s) => [s.id, s.title, s.pages.length]), [['world:medieval', 'The Old Kingdom', 2], ['begin', 'The Letter', 3], ['goblin', 'The Old Road', 2], ['golem', 'The Quarry', 1]]);
    assert.ok(soFar(p, listed(p)).every((c) => c.pages.every((x) => x.what === c.id)));
    assert.ok(wasTold('golem') && !wasTold('giant'));
    told('by');
    for (const b of BOSSES) record(b.id, 'easy', 1);
    assert.deepEqual(soFar(loadProgress(), listed(loadProgress())).slice(-3).map((s) => s.id), ['wizard', 'by', 'end']);
  });
  test('damaged, or from a newer version: nothing is lost, nothing breaks', () => {
    for (const bad of ['', '{', '7', '[]', '{"told":5,"due":"x"}', '{"told":[null,3],"due":[null,"nobody","toString"]}']) {
      box.set('jg-story-tale', bad);
      assert.equal(toTell()!.what, 'begin', bad);
      told('begin');
      assert.equal(toTell(), null, bad);
    }
    box.set('jg-story-tale', '{"told":["begin","moon"],"due":[],"voice":"deep"}');
    told('goblin');
    assert.deepEqual(JSON.parse(box.get('jg-story-tale')!), { told: ['begin', 'moon', 'goblin'], due: [], voice: 'deep' });
  });
  test('isBeaten is only about stars', () => assert.ok(!isBeaten(passBy('goblin'), bossById('goblin'))));
});

describe('the story begins anew for everybody (D-206)', () => {
  const OLD = {
    'jg-bosses': { goblin: { stars: { easy: 2, medium: 0 }, losses: 3, row: 0, tried: ['easy'] }, witch: { stars: 3, losses: 1 }, dragon: { stars: {}, losses: 9, row: 9, passed: true } },
    'jg-tale': { told: ['begin', 'goblin'], due: ['witch'] }, 'jg-battle': { any: 'thing' }, 'jg-wizard-seen': 1, 'jg-boss-met': 'goblin witch',
  };
  const old = () => { box.clear(); for (const [k, v] of Object.entries(OLD)) box.set(k, JSON.stringify(v)); };
  const gone = () => Object.keys(OLD).filter((k) => box.has(k));

  test('progress, tale, the battle that waits and the entrances are gone; the Road, statistics and choices are not', () => {
    old();
    for (const [k, v] of [['jg-road', '{"run":null}'], ['jg-stats', '{"row":4}'], ['jg-back', 'moth'], ['jg-boss-level', 'hard'], ['jg-look', 'medieval']] as const) box.set(k, v);
    everAchieved();
    assert.deepEqual(gone(), []);
    assert.deepEqual([loadProgress(), open(), storySoFar().beaten, atShelf(), hadOldStory()], [{}, ['goblin'], 0, true, true]);
    assert.deepEqual([box.get('jg-road'), box.get('jg-stats'), box.get('jg-back'), box.get('jg-boss-level')], ['{"run":null}', '{"row":4}', 'moth', 'hard']);
  });
  test('what the old story had proven and opened stays, also before anything was rewritten', () => {
    old();
    assert.deepEqual([...everBeaten()].sort(), ['goblin', 'witch']);
    assert.ok(earned().has('moth'), 'the card back of the witch');
    assert.ok(everAchieved().includes('boss'), 'an achievement that only the old progress proves');
    assert.deepEqual(gone(), []);
    assert.ok(earned().has('moth') && everAchieved().includes('boss'));
    // Beaten again it is nothing new, and a boss that was only passed by opens nothing.
    record('witch', 'easy', 1);
    assert.deepEqual([...everBeaten()].sort(), ['goblin', 'witch']);
    assert.ok(!earned().has('scales'));
  });
  test('it happens once: neither an old window nor an old file brings the old state back, and the new one stays', () => {
    old();
    beginAnew();
    record('goblin', 'medium', 3);
    told('begin');
    const now = [box.get('jg-story'), box.get('jg-story-tale')];
    for (const [k, v] of Object.entries(OLD)) box.set(k, JSON.stringify(v));
    box.set('jg-bosses', JSON.stringify(Object.fromEntries(BOSSES.map((b) => [b.id, { stars: { hard: 3 }, losses: 0 }]))));
    beginAnew();
    everAchieved();
    assert.deepEqual([box.get('jg-story'), box.get('jg-story-tale')], now);
    assert.deepEqual([open(), [...everBeaten()].sort(), atShelf()], [['goblin', 'golem'], ['goblin', 'witch'], false]);
  });
  test('nobody who had not played hears of it, and damaged saves are no story', () => {
    for (const saves of [{}, { 'jg-tale': '{"told":["begin"]}', 'jg-wizard-seen': '1' }, { 'jg-bosses': '{' }, { 'jg-bosses': '[]' }, { 'jg-bosses': 'null' }]) {
      box.clear();
      for (const [k, v] of Object.entries(saves)) box.set(k, v);
      assert.equal(hadOldStory(), false);
      beginAnew();
      assert.equal(hadOldStory(), false, JSON.stringify(saves));
      assert.deepEqual([box.has('jg-story-old'), box.get('jg-story-anew')], [false, '1']);
    }
  });
  test('where nothing can be written down, nothing is thrown away', () => {
    old();
    const { setItem } = globalThis.localStorage;
    globalThis.localStorage.setItem = () => {};
    beginAnew();
    globalThis.localStorage.setItem = setItem;
    assert.equal(gone().length, 5);
  });
});

test('in the story a boss is no card; the cards that call the last one are the ordinary ones', () => {
  for (const b of WAY) assert.ok(bossCard(b).id.startsWith('boss-') && deckCard(b).id.startsWith('deck-') && deckCard(b).kind === bossCard(b).kind);
});
