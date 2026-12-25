// The boss run (D-134): one life, a reload changes nothing, and two windows play the same run.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, getPlayerView } from '@wizard/game-engine';
import { ROAD, battleId, battleOf, better, bossOf, mostInARun, nextStep, openFight, readRuns, scoreOf, scoreText, startRun, wentOn, withFight, yourMove } from '../src/bossrun.ts';
import type { Fight, Run, Saved } from '../src/bossrun.ts';

const NOTHING: Saved = { run: null, best: null, last: null };
const reload = (s: Saved): Saved => readRuns(JSON.stringify(s));

/** Your move: as a hard bot would play, or (to lose) always the lowest bid and the first card. */
function play(f: Fight, well = true): Fight {
  const v = getPlayerView(f.game, YOU_ID);
  const move = well || v.phase !== 'playing'
    ? chooseBotMove(v, 'hard', { rng: createRng(f.run.steps), seen: cardsPlayedThisRound(f.game) })!
    : { type: 'play' as const, cardId: v.legalCardIds[0]! };
  const r = yourMove(f, !well && move.type === 'bid' ? { ...move, bid: v.handSize } : move);
  // "As many tricks as cards" isn't always allowed.
  if (!r.ok && !well) { const other = yourMove(f, { ...move, type: 'bid', bid: v.handSize - 1 } as never); assert.ok(other.ok); return other.fight; }
  assert.ok(r.ok, JSON.stringify(move));
  return r.fight;
}
/** Every table of a battle, from the deal to the end. */
function tables(run: Run, well = true): Fight[] {
  const all = [openFight(run, 'Ana')];
  while (!battleOf(all.at(-1)!).winner) {
    assert.ok(all.length < 2000, 'the battle does not end');
    all.push(nextStep(all.at(-1)!) ?? play(all.at(-1)!, well));
  }
  return all;
}
const winner = (f: Fight) => battleOf(f).winner;
/** A run whose first battle is won by good play. */
const run = Array.from({ length: 20 }, (_, i) => startRun(NOTHING, 1000, i)).find((r) => winner(tables(r).at(-1)!) === 'you')!;
const won = tables(run);
const lost = tables(run, false);

describe('boss run', () => {
  test('a win moves the run on to the next boss with fresh life, and adds the life you have left', () => {
    const end = won.at(-1)!;
    const s = withFight(NOTHING, end);
    assert.deepEqual(s, { run: { ...run, bosses: 1, points: battleOf(end).you, moves: [], steps: 0 }, best: null, last: null });
    assert.equal(bossOf(s.run!)!.id, ROAD[1]!.id);
    const next = openFight(s.run!, 'Ana');
    assert.equal(battleOf(next).you, ROAD[1]!.life.you);
    assert.notEqual(battleId(s.run!), battleId(run));
    assert.equal(mostInARun(s), 1);
  });

  test('a loss ends it: the life you took counts, best and last are kept, a new run starts from the beginning', () => {
    const end = lost.at(-1)!;
    assert.equal(winner(end), 'boss');
    const b = battleOf(end);
    const s = withFight({ ...NOTHING, best: { bosses: 2, points: 5 } }, end);
    assert.deepEqual(s, { run: null, best: { bosses: 2, points: 5 }, last: { bosses: 0, points: b.max.boss - b.boss, began: run.began } });
    const first = withFight(NOTHING, end);
    assert.deepEqual(first.best, scoreOf(end));
    // Even with a clock that was set back, the next run is a later one.
    const again = startRun(first, 5, 9);
    assert.ok(again.began > run.began);
    assert.equal(wentOn(first, again), false);
  });

  test('a reload at any moment: the same cards, the same bots, the same end', () => {
    for (const all of [won, lost]) {
      const s = all.slice(0, -1).map((f) => reload(withFight(NOTHING, f)));
      for (let i = 0; i < s.length; i += 7) assert.deepEqual(openFight(s[i]!.run!, 'Ana'), all[i]);
      // Lost with the last card on the table: a reload before it is counted ends the same way.
      let f = openFight(s.at(-1)!.run!, 'Ana');
      while (!winner(f)) f = nextStep(f) ?? play(f, all === won);
      assert.deepEqual(scoreOf(f), scoreOf(all.at(-1)!));
    }
  });

  test('a decided battle can not be played again, neither after a reload nor in a second window', () => {
    const over = reload(withFight(NOTHING, lost.at(-1)!));
    // The other window still shows the battle at an earlier moment.
    const old = lost[20]!;
    assert.ok(wentOn(over, old.run));
    assert.equal(withFight(over, old), over);
    assert.equal(withFight(over, won.at(-1)!), over);
    const further = withFight(NOTHING, won.at(-1)!);
    assert.equal(withFight(further, old), further);
    assert.equal(withFight(further, lost.at(-1)!), further);
  });

  test('two windows: whoever is behind takes over what the other one played', () => {
    const ahead = withFight(NOTHING, won.findLast((f) => f.run.moves.length === 5)!);
    const behind = won.find((f) => f.run.moves.length === 3)!;
    assert.ok(wentOn(ahead, behind.run));
    assert.equal(withFight(ahead, behind), ahead);
    assert.equal(wentOn(withFight(NOTHING, behind), ahead.run!), false);
    // A run that ended, and another one begun since: the old one is over.
    const second = startRun(withFight(NOTHING, lost.at(-1)!), 2000, 3);
    assert.ok(wentOn({ ...NOTHING, run: second }, behind.run));
    // Where nothing can be saved (a private window), the game goes on.
    assert.equal(wentOn(NOTHING, behind.run), false);
  });

  test('the last boss of all ends the run as well', () => {
    const end = won.at(-1)!;
    const f: Fight = { ...end, run: { ...end.run, bosses: ROAD.length - 1 } };
    // Its battle is judged by its own life totals, so take one that is won there: no round lost at all.
    const rounds = Array.from({ length: 9 }, (_, i) => ({ ...end.game.history[0]!, round: i + 1, scoreDelta: { you: 100, boss: 0 } }));
    const s = withFight(NOTHING, { ...f, game: { ...end.game, history: rounds } });
    assert.equal(s.run, null);
    assert.equal(s.best!.bosses, ROAD.length);
  });

  test('bosses count more than points, and an equal score is no new best', () => {
    assert.ok(better({ bosses: 3, points: 10 }, { bosses: 2, points: 900 }));
    assert.ok(better({ bosses: 2, points: 11 }, { bosses: 2, points: 10 }));
    assert.ok(!better({ bosses: 2, points: 10 }, { bosses: 2, points: 10 }));
    assert.equal(scoreText({ bosses: 1, points: 1 }), '1 boss, 1 point');
    assert.equal(scoreText({ bosses: 0, points: 40 }), '0 bosses, 40 points');
  });

  test('damaged data: what makes sense stays, and the battle goes on from the last good move', () => {
    for (const raw of [null, '', 'null', '[]', '7', '{"run":5}', '{"run":{"began":1}}', '{"best":{"bosses":-1,"points":2}}', '{"last":{"bosses":1,"points":2}}']) assert.deepEqual(readRuns(raw), NOTHING);
    const at = won.findLast((f) => f.run.moves.length === 4)!;
    const bad = { ...at.run, moves: [...at.run.moves.slice(0, 2), { type: 'play', cardId: 'nonsense' }, ...at.run.moves.slice(3)], steps: 999 };
    assert.equal(openFight(readRuns(JSON.stringify({ run: bad })).run!, 'Ana').run.moves.length, 2);
    assert.equal(readRuns(JSON.stringify({ run: { ...at.run, moves: [at.run.moves[0], null, 3] } })).run!.moves.length, 1);
    for (const odd of [{ type: 'bid', bid: 'x' }, { type: 'bid' }, { type: 'what' }, { type: 'startNextRound' }]) openFight(readRuns(JSON.stringify({ run: { ...at.run, moves: [odd] } })).run!, 'Ana');
  });
});
