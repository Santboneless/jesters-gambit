import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, applyAction, chooseBotMove, createScenario, currentPlayerId, freeAdvice, getPlayerView, legalPlaysInState } from '../src/index.ts';
import type { GameState, LessonMove } from '../src/index.ts';

function move(s: GameState, playerId: string, m: LessonMove): GameState {
  assert.equal(currentPlayerId(s), playerId);
  const r = applyAction(s, 'bid' in m ? { type: 'bid', playerId, bid: m.bid } : { type: 'play', playerId, cardId: m.play });
  assert.ok(r.ok, r.ok ? '' : r.error.message);
  return r.state;
}

describe('the tutorial', () => {
  for (const lesson of LESSONS) {
    test(`"${lesson.title}": every move is allowed, and you end with exactly your bid`, () => {
      let s = createScenario(lesson.scene);
      for (const step of lesson.steps) {
        if ('by' in step) s = move(s, step.by, step.move);
        else if ('you' in step) {
          // There is something to say about every other allowed move, unless there is none (or the card is pointed out).
          if ('play' in step.you && legalPlaysInState(s, 'you').length > 1) assert.ok(step.instead, step.say);
          s = move(s, 'you', step.you);
        }
      }
      if (lesson.free) return assert.equal(s.phase, 'bidding');
      assert.equal(s.phase, 'roundOver');
      assert.ok(s.history[0]!.scoreDelta.you! > 0);
      assert.ok(!('by' in lesson.steps.at(-1)!) && 'next' in lesson.steps.at(-1)!, 'ends with a word and a button');
    });
  }
  test('nothing the Jester says is too long for a phone', () => {
    for (const l of LESSONS) for (const step of l.steps) {
      if ('say' in step) assert.ok(step.say.length <= 185, `${l.id}: ${step.say.length} ${step.say}`);
      if ('instead' in step) assert.ok(step.instead!.length <= 150, `${l.id}: ${step.instead}`);
    }
  });
  test('the scores the Jester names are the real ones', () => {
    const play = (id: string) => {
      const l = LESSONS.find((x) => x.id === id)!;
      return l.steps.reduce((s, st) => ('by' in st ? move(s, st.by, st.move) : 'you' in st ? move(s, 'you', st.you) : s), createScenario(l.scene)).history[0]!.scoreDelta;
    };
    assert.deepEqual(play('goal'), { you: 30, pip: 20, kay: -10 });
    assert.equal(play('follow').you, 30);
    assert.deepEqual(play('trump'), { you: 30, pip: -10, kay: 30 });
    assert.equal(play('afterwizard').you, 20);
  });
  test('the last round can be won with the bid the Jester suggests', () => {
    let hits = 0;
    for (let i = 0; i < 20; i++) {
      let s = createScenario(LESSONS.at(-1)!.scene);
      while (s.phase !== 'roundOver') {
        const id = currentPlayerId(s)!;
        assert.ok(freeAdvice(s).length <= 185);
        if (s.phase === 'bidding' && id === 'you') s = move(s, id, { bid: 2 });
        else {
          const m = chooseBotMove(getPlayerView(s, id), 'medium', { rng: () => ((i * 7919 + s.completedTricks.length * 31 + s.currentTrick.length * 17) % 101) / 101 })!;
          const r = applyAction(s, { ...m, playerId: id });
          assert.ok(r.ok);
          s = r.state;
        }
      }
      if (s.tricksWon.you === 2) hits++;
      assert.match(freeAdvice(s), s.tricksWon.you === 2 ? /Exactly 2/ : /You said 2/);
    }
    assert.ok(hits >= 10, `${hits} of 20`);
  });
});
