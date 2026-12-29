// Free play, the story's battles and Sealed Fate go on after a reload (D-191): whatever is saved leads to the same table, and
// what doesn't is thrown away. The pages: e2e/savegame.spec.ts.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { BOSSES, DIFFICULTIES, createConfig, createExtremeConfig, createRng } from '@wizard/game-engine';
import type { ConfigOptions, GameConfig, GameState, Player } from '@wizard/game-engine';

const box = new Map<string, string>();
const tab = new Map<string, string>();
let full = false;
const boxOf = (m: Map<string, string>) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new DOMException('no room', 'QuotaExceededError'); m.set(k, v); },
  removeItem: (k: string) => void m.delete(k),
});
Object.assign(globalThis, { localStorage: boxOf(box), sessionStorage: boxOf(tab) });
beforeEach(() => { box.clear(); tab.clear(); full = false; });

const { YOU } = await import('../src/daily.ts');
const { begin, further, isOver, keep, nextStep, read, sit, sitting, waiting, write, yourMove } = await import('../src/savegame.ts');
type Kind<F, S> = import('../src/savegame.ts').Kind<F, S>;
type Table<F, S> = import('../src/savegame.ts').Table<F, S>;
const { BATTLE, FREE } = await import('../src/savekinds.ts');
const { SEALED_GAME } = await import('../src/savesealed.ts');
const { countNow, loadStats } = await import('../src/stats.ts');
const { storage } = await import('../src/platform.ts');

const seats = (n: number, more: object = { bot: true }): Player[] => Array.from({ length: n }, (_, i) => (i === 1 ? { id: YOU, name: 'You' } : { id: `bot${i || 1}`, name: `Bot ${i}`, ...more }));
const free = (n: number, options: Partial<ConfigOptions> = {}, level: 'easy' | 'medium' | 'hard' = 'easy', seed = 7) => {
  const players = seats(n);
  return { players, levels: Object.fromEntries(players.filter((p) => p.id !== YOU).map((p) => [p.id, level])), config: createConfig({ playerCount: n, ...options }), seed };
};
const battle: import('../src/savekinds.ts').BattleFrom = { boss: 'goblin', level: 'easy', name: 'You', dealer: 1, seed: 3 };
/** The next step, yours too: any allowed move. */
function step<F, S>(kind: Kind<F, S>, t: Table<F, S>, rng: () => number): Table<F, S> {
  if (kind.actor(t.state, t.from) !== YOU) return nextStep(kind, t)!;
  const r = yourMove(kind, t, kind.quick(t.state, YOU, rng)!);
  assert.ok(r.ok);
  return r.table;
}
/**
 * Plays it to its end, with the same dice every time. In every phase, and now and then in between, it is
 * saved and read again. `phaseOf` says what is going on; all of that comes back.
 */
function playAll<F, S>(kind: Kind<F, S>, from: F, phaseOf: (s: S) => string, check = true): Set<string> {
  const rng = createRng(3);
  const seen = new Set<string>();
  let t: Table<F, S> = { ...begin(kind, from), id: 'test' };
  for (;;) {
    const now = phaseOf(t.state);
    if (check && (!seen.has(now) || t.moves.length % 60 === 0)) assert.deepEqual(read(kind, write(kind, t)), t);
    seen.add(now);
    if (isOver(kind, t)) return seen;
    assert.ok(t.moves.length < 2000);
    t = step(kind, t, rng);
  }
}

/** The same game with bots that don't think: enough to see what is saved. */
const swift = <F, S>(kind: Kind<F, S>): Kind<F, S> => ({ ...kind, bot: (s, id) => kind.quick(s, id, createRng(6)) });

describe('saved and played again, in every phase', () => {
  const phase = (g: GameState) => g.phase;
  test('a plain game, and one with trump chosen by the dealer', () => {
    assert.deepEqual([...playAll(FREE, free(4, { rounds: 6 }), phase)].sort(), ['bidding', 'gameOver', 'playing', 'roundOver']);
    assert.ok([...Array(20).keys()].some((seed) => playAll(FREE, free(3, { rounds: 5, trumpRule: 'standard' }, 'easy', seed), phase, seed < 4).has('chooseTrump')));
  });
  test('with every mode', () => {
    for (const mode of ['halfBlind', 'sideBets', 'doubleEdge', 'chaos', 'wild', 'stacked'] as const) {
      const seen = playAll(FREE, free(3, { rounds: 5, modifiers: { [mode]: true } }), phase);
      if (mode === 'doubleEdge') assert.ok(seen.has('adjustBids'));
    }
    playAll(FREE, free(6, { rounds: 4, extraSuits: ['white', 'black'], cardsPerColour: 9, modifiers: { teams: true, halfBlind: true, sideBets: true, doubleEdge: true } }), phase);
    playAll(FREE, free(4, { rounds: 4, decks: 3, modifiers: { stacked: true, chaos: true, sideBets: true } }), phase);
  });
  test('a tie at the end: every toss of the coin', () => {
    const tie = [...Array(200).keys()].find((seed) => playAll(FREE, free(3, { rounds: 1 }, 'easy', seed), phase, false).has('duel'));
    assert.ok(tie !== undefined);
    assert.ok(playAll(FREE, free(3, { rounds: 1 }, 'easy', tie), phase).has('duel'));
  });
  test('the ten bosses', () => {
    BOSSES.forEach(({ id: boss }, i) => {
      const from = { boss: boss as 'goblin', level: DIFFICULTIES[i % 4]!, name: 'You', dealer: 2, seed: 11 };
      assert.ok(playAll(swift(BATTLE), from, (s) => s.game.phase).has('roundOver'), boss);
    });
    playAll(BATTLE, { ...battle, boss: 'lich' }, (s) => s.game.phase);
  });
  test('a drawn battle: the coin between the two of you', () => {
    const at = (seed: number) => ({ ...battle, level: 'challenge' as const, seed });
    const drawn = (s: { drawn: boolean }) => (s.drawn ? 'drawn' : '');
    const seed = [...Array(500).keys()].find((seed) => playAll(swift(BATTLE), at(seed), drawn, false).has('drawn'));
    assert.ok(seed !== undefined, 'none of them was a draw');
    assert.ok(playAll(swift(BATTLE), at(seed), drawn).has('drawn'));
  });
  test('Sealed Fate', () => {
    for (const n of [3, 4, 5]) playAll(swift(SEALED_GAME), { players: seats(n, {}), config: createExtremeConfig(n), seed: 5 }, (g) => g.phase, n === 3);
  });
});

test('after a reload the bots do what they would have done', () => {
  for (const level of ['easy', 'medium', 'hard'] as const) {
    let a = begin(FREE, free(4, { rounds: 3 }, level));
    const rng = createRng(1);
    while (!isOver(FREE, a)) {
      const b = read(FREE, write(FREE, a))!;
      if (FREE.actor(a.state, a.from) !== YOU) assert.deepEqual(nextStep(FREE, b), nextStep(FREE, a));
      a = step(FREE, a, rng);
    }
  }
  const sphinx: typeof battle = { ...battle, boss: 'sphinx', level: 'hard' };
  let a = begin(BATTLE, sphinx);
  for (let i = 0; i < 40; i++) {
    if (BATTLE.actor(a.state, a.from) !== YOU) assert.deepEqual(nextStep(BATTLE, read(BATTLE, write(BATTLE, a))!), nextStep(BATTLE, a));
    a = step(BATTLE, a, createRng(i));
  }
});

/** A game in its third round. */
function later<F, S>(kind: Kind<F, S>, from: F, steps = 40): Table<F, S> {
  let t = begin(kind, from);
  const rng = createRng(2);
  for (let i = 0; i < steps; i++) t = step(kind, t, rng);
  return t;
}

describe('what doesn\'t fit is thrown away', () => {
  test('damaged in any place, cut off, or something else altogether', () => {
    const kinds = [[FREE, later(FREE, free(4))], [BATTLE, later(BATTLE, battle)], [SEALED_GAME, later(SEALED_GAME, { players: seats(3, {}), config: createExtremeConfig(3), seed: 5 })]] as unknown as [Kind<object, unknown>, Table<object, unknown>][];
    const rng = createRng(8);
    const JUNK = [null, -1, 0, 1.5, 1e15, 1e308, 'x', '', '__proto__', {}, [], [null], true, { length: 3 }];
    for (const [kind, t] of kinds) {
      const good = write(kind, t);
      assert.ok(read(kind, good));
      type Place = [Record<string, unknown>, string];
      const places = (v: unknown): Place[] => (typeof v === 'object' && v ? Object.entries(v).flatMap(([k, x]) => [[v, k] as Place, ...places(x)]) : []);
      for (let i = 0; i < 300; i++) {
        const copy = JSON.parse(good) as object;
        const all = places(copy);
        const [o, k] = all[Math.floor(rng() * all.length)]!;
        const was = JSON.stringify(copy);
        if (rng() < 0.2) delete o[k]; else o[k] = JUNK[Math.floor(rng() * JUNK.length)];
        if (JSON.stringify(copy) !== was) assert.equal(read(kind, JSON.stringify(copy)), null, `${k}`);
        assert.equal(read(kind, good.slice(0, Math.floor(rng() * good.length))), null);
      }
      for (const bad of [null, '', 'null', '5', '[]', '{}', '{"id":"x","moves":[]}', '"x"']) assert.equal(read(kind, bad), null);
      // A save of another kind under this name.
      for (const [other] of kinds) if (other !== kind) assert.equal(read(other, good), null);
    }
  });
  /** The same kind of game in a version with another rule. */
  const changed = <F, S>(kind: Kind<F, S>, change: (s: S) => S): Kind<F, S> => ({ ...kind, apply: (...a) => { const r = kind.apply(...a); return r.ok ? { ok: true, state: change(r.state) } : r; } });
  test('from a version with other rules', () => {
    const raw = write(FREE, later(FREE, free(4)));
    const begun = write(FREE, begin(FREE, free(4)));
    // Points are counted in another way.
    const dearer = changed(FREE, (g) => ({ ...g, scores: Object.fromEntries(Object.entries(g.scores).map(([id, n]) => [id, n && n + 1])) }));
    // The cards are dealt in another way.
    const dealt: typeof FREE = { ...FREE, deal: (from) => FREE.deal({ ...from, seed: from.seed + 1 }) };
    for (const kind of [dearer, dealt]) for (const save of [raw, begun]) assert.equal(read(kind, save), null);
    // A boss that has more life now, and one that there isn't any more.
    const fight = write(BATTLE, begin(BATTLE, battle));
    assert.equal(read({ ...BATTLE, more: () => ({ life: 1 }) }, fight), null);
    assert.equal(read({ ...BATTLE, deal: () => { throw new Error('unknown boss'); } }, fight), null);
    assert.ok(read(BATTLE, fight) && read(FREE, raw));
  });
  test('one more rule, switched off, changes nothing; and a setting that came later is kept', () => {
    const t = later(FREE, free(4));
    const newer = changed(FREE, (g) => ({ ...g, stacked: false, decks: {}, piles: null }));
    assert.ok(read(newer, write(FREE, t)));
    const config = { ...createConfig({ playerCount: 4 }), stacked: true, decks: { you: 'kings' } } as GameConfig;
    assert.deepEqual(read(FREE, write(FREE, later(FREE, { ...free(4), config })))!.from.config, config);
  });
});

describe('what is kept', () => {
  test('one game of each kind; a finished one is not offered', () => {
    const t = later(FREE, free(4, { rounds: 5 }));
    keep(FREE, { ...t, moves: [], state: FREE.deal(t.from) });
    assert.equal(keep(FREE, t), 'kept');
    assert.deepEqual(waiting(FREE), t);
    assert.equal(waiting(BATTLE), null);
    let end = t;
    while (!isOver(FREE, end)) end = step(FREE, end, createRng(1));
    assert.equal(keep(FREE, end), 'kept');
    assert.equal(waiting(FREE), null);
    // The same end in a second window: whoever wrote it has counted it.
    assert.equal(keep(FREE, end), 'known');
  });
  test('two windows with the same game: the one that is further counts', () => {
    const here = later(FREE, free(4), 10);
    const there = step(FREE, step(FREE, here, createRng(4)), createRng(4));
    keep(FREE, there);
    assert.deepEqual(further(FREE, here), there);
    assert.equal(further(FREE, there), null);
  });
  test('a new game in one window: the old one in the other no longer writes over it', () => {
    const old = later(FREE, free(4));
    keep(FREE, old);
    const fresh = begin(FREE, free(3));
    assert.equal(keep(FREE, fresh), 'kept');
    assert.equal(further(FREE, old), null);
    assert.equal(keep(FREE, old), 'other');
    assert.equal(waiting(FREE)!.id, fresh.id);
  });
  test('without room nothing breaks: the game is there as long as the page', () => {
    full = true;
    const t = later(FREE, free(4));
    assert.equal(keep(FREE, t), 'kept');
    assert.deepEqual(waiting(FREE), t);
    assert.equal(box.size, 0);
    full = false;
    storage.remove(FREE.key);
  });
  test('the table you sit at in this tab, and only this one', () => {
    const t = later(FREE, free(4));
    keep(FREE, t);
    assert.equal(sitting(FREE), null);
    sit(FREE, t.id);
    assert.deepEqual(sitting(FREE), t);
    keep(FREE, begin(FREE, free(3)));
    assert.equal(sitting(FREE), null);
    sit(FREE, null);
    assert.equal(tab.size, 0);
  });
  test('the statistics count a round once, however often it is loaded', () => {
    const t = later(FREE, free(4, { rounds: 5 }), 60);
    const count = (x: typeof t) => countNow({ id: x.id, against: 'bots', you: YOU, config: x.from.config, history: x.state.history, won: null });
    count(t);
    const before = loadStats();
    assert.ok(before.bots.bids.length);
    count(read(FREE, write(FREE, t))!);
    assert.deepEqual(loadStats(), before);
  });
});
