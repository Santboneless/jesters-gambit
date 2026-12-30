// The way of story mode (D-196) and the help for those who are stuck (D-198): what is open, also in saves from before, where it
// goes on, what is offered after lost battles, and which piece of the tale is due.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { BOSSES, DIFFICULTIES, TALE, bossById } from '@wizard/game-engine';
import type { BossId, Difficulty } from '@wizard/game-engine';

const box = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
beforeEach(() => box.clear());
const { STUCK, WAY, allBeaten, helpFor, isBeaten, isOpen, isPassed, listed, loadProgress, nextStop, passBy, record, storySoFar } = await import('../src/story.ts');
const { due, soFar, toTell, told, wasTold } = await import('../src/tales.ts');

const save = (all: Record<string, unknown>) => void box.set('jg-bosses', JSON.stringify(all));
const kept = () => JSON.parse(box.get('jg-bosses')!) as Record<string, Record<string, unknown>>;
const open = () => { const p = loadProgress(); return BOSSES.filter((b) => isOpen(p, b)).map((b) => b.id); };
const upTo = (id: BossId) => WAY.slice(0, WAY.findIndex((b) => b.id === id) + 1).map((b) => b.id);
const beaten = { stars: { easy: 0, medium: 1, hard: 0, challenge: 0 }, losses: 0 };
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
  test('who had beaten five in the old order finds all of them open, the next one of that order, and the newcomers in between', () => {
    save({ goblin: beaten, witch: beaten, crusader: beaten, basilisk: beaten, hydra: beaten });
    assert.deepEqual(open(), upTo('sphinx'));
    // The first newcomer is where it goes on, and beating it takes nothing away.
    assert.equal(nextStop(loadProgress())!.id, 'golem');
    record('golem', 'medium', 2);
    assert.deepEqual(open(), upTo('sphinx'));
    assert.equal(nextStop(loadProgress())!.id, 'giant');
  });
  test('the dragon came late in the old order: the Lich after her stays open, and everybody before him', () => {
    save(Object.fromEntries(['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon'].map((id) => [id, beaten])));
    assert.deepEqual(open(), upTo('lich'));
  });
  test('opened by three lost battles before: it stays open, whatever is fought from now on', () => {
    save({ goblin: { stars: 2, losses: 1 }, witch: { stars: 0, losses: 3 } });
    assert.deepEqual(open(), upTo('crusader'));
    record('witch', 'medium', 0);
    record('goblin', 'medium', 0);
    assert.deepEqual(open(), upTo('crusader'));
  });
  test('all nine of the old order beaten: the Sorcerer has been there, and stays', () => {
    const nine = Object.fromEntries(['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon', 'lich', 'jester'].map((id) => [id, beaten]));
    save(nine);
    assert.equal(open().length, 17);
    assert.ok(!allBeaten(loadProgress()));
    record('golem', 'easy', 3);
    assert.equal(open().length, 17);
    assert.equal(nextStop(loadProgress())!.id, 'giant');
    // The same nine beaten today bring nobody.
    box.clear();
    for (const id of Object.keys(nine) as BossId[]) record(id, 'easy', 1);
    assert.equal(listed(loadProgress()).length, 16);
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
  test('a save from before knows the difficulties by their stars, and begins to count', () => {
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
      save({ goblin: { stars: { easy: 1 }, losses: 2, row: junk, tried: junk, passed: junk, before: junk } });
      const r = loadProgress().goblin!;
      assert.ok(Number.isInteger(r.row) && r.row >= 0 && r.tried.every((d) => DIFFICULTIES.includes(d)) && !r.passed && !r.before, JSON.stringify(junk));
    }
  });
});

describe('the tale', () => {
  test('the beginning, once; then only what has just happened, and it waits until it is told', () => {
    assert.deepEqual(toTell()!.pages.map((p) => p.text), TALE.begin);
    told('begin');
    assert.equal(toTell(), null);
    due('goblin');
    assert.deepEqual(toTell()!.pages.map((p) => [p.title, p.text]), [['The Old Road', TALE.stops.goblin.after]]);
    told('goblin');
    assert.equal(toTell(), null);
    due('by');
    assert.equal(toTell()!.pages[0]!.text, TALE.by);
    told('by');
    due('by');
    assert.equal(toTell(), null, 'the long way round is told once');
    due('wizard');
    assert.deepEqual(toTell()!.pages.map((p) => p.text), [TALE.stops.wizard.after, ...TALE.end]);
  });
  test('it can be read again as far as somebody has come', () => {
    record('goblin', 'easy', 1);
    told('golem');
    const p = loadProgress();
    assert.deepEqual(soFar(p, listed(p)).map((s) => [s.id, s.texts.length]), [['begin', 3], ['goblin', 2], ['golem', 1]]);
    assert.ok(wasTold('golem') && !wasTold('giant'));
  });
  test('damaged, or from a newer version: nothing is lost, nothing breaks', () => {
    for (const bad of ['', '{', '7', '[]', '{"told":5,"due":"x"}', '{"told":[null,3],"due":[null,"nobody","toString"]}']) {
      box.set('jg-tale', bad);
      assert.equal(toTell()!.what, 'begin', bad);
      told('begin');
      assert.equal(toTell(), null, bad);
    }
    box.set('jg-tale', '{"told":["begin","moon"],"due":[],"voice":"deep"}');
    told('goblin');
    assert.deepEqual(JSON.parse(box.get('jg-tale')!), { told: ['begin', 'moon', 'goblin'], due: [], voice: 'deep' });
  });
  test('isBeaten is only about stars', () => assert.ok(!isBeaten(passBy('goblin'), bossById('goblin'))));
});
