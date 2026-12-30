import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { BATTLE_LESSON, EXTREME_COLOURS, LESSONS, MODE_LESSONS, TRICK_LESSONS, answerTo, applyAction, chooseBotMove, createScenario, currentPlayerId, freeAdvice, getPlayerView, goodMoves, isExtreme, legalPlaysInState, lessonMove, lessonTurn, moveOf, sameMove, startLesson } from '../src/index.ts';
import type { ExtremeLesson, GameState, Lesson, LessonGame, LessonMove, LessonStep } from '../src/index.ts';

function move<G extends LessonGame>(s: G, playerId: string, m: LessonMove): G {
  assert.equal(lessonTurn(s), playerId);
  const r = lessonMove(s, playerId, m);
  assert.ok(r.ok, r.ok ? '' : `${JSON.stringify(m)}: ${r.error.message}`);
  return r.state;
}

/** Everything you could do now, also what the lesson doesn't ask for. */
function possible(g: LessonGame): LessonMove[] {
  const all: LessonMove[] = [];
  if (isExtreme(g)) {
    let sets: Record<string, number>[] = [{}];
    for (const c of EXTREME_COLOURS) sets = sets.flatMap((s) => [0, 1, 2, 3].map((n) => ({ ...s, [c]: n })));
    if (g.phase === 'predict') all.push({ magician: true }, ...sets.map((seals) => ({ seals })));
    if (g.phase === 'returnSeal') all.push(...[...EXTREME_COLOURS, 'white'].map((giveBack) => ({ giveBack })));
  } else {
    const upTo = Array.from({ length: g.hands['you']!.length + 1 }, (_, i) => i);
    const others = g.players.map((p) => p.id).filter((id) => id !== 'you');
    if (g.phase === 'bidding') all.push(...upTo.flatMap((bid) => [{ bid }, ...others.flatMap((target) => upTo.map((tricks) => ({ bid, bet: { target, tricks } })))]));
    if (g.phase === 'adjustBids') all.push({ decline: true }, ...others.flatMap((push) => upTo.flatMap((n) => [{ push, by: n }, { push, by: -n }])));
  }
  if (g.phase === 'playing') all.push(...g.hands.you!.map((c) => ({ play: c.id })));
  return all.filter((m) => lessonMove(g, 'you', m).ok);
}

/** Plays a lesson in every way it can go (where several moves are good), and returns how the round can end. */
function playThrough(lesson: Lesson | ExtremeLesson): LessonGame[] {
  const go = (g: LessonGame, steps: readonly LessonStep[]): LessonGame[] => {
    const [step, ...rest] = steps;
    if (!step) return [g];
    if ('next' in step) return go(g, rest);
    if ('by' in step) return go(move(g, step.by, step.move), rest);
    const good = goodMoves(g, step);
    assert.ok(good.length > 0, step.say);
    for (const m of possible(g)) {
      if (good.some((x) => sameMove(x, m))) continue;
      assert.ok(step.instead, `nothing to say about ${JSON.stringify(m)}: ${step.say}`);
      const answer = answerTo(step, m);
      assert.ok(answer.length > 10 && answer.length <= 150, `${answer.length}: ${answer}`);
    }
    return good.flatMap((m) => go(move(g, 'you', m), rest));
  };
  return go(startLesson(lesson), lesson.steps);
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
    for (const l of [...LESSONS, ...TRICK_LESSONS, BATTLE_LESSON, ...MODE_LESSONS]) for (const step of l.steps) {
      if ('say' in step) assert.ok(step.say.length <= 185, `${l.id}: ${step.say.length} ${step.say}`);
      if ('say' in step) assert.doesNotMatch(step.say, /—/);
      if ('instead' in step && typeof step.instead === 'string') assert.ok(step.instead.length <= 150, `${l.id}: ${step.instead}`);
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

describe('tricks of the trade, and the first boss (D-158)', () => {
  for (const lesson of [...TRICK_LESSONS, BATTLE_LESSON]) {
    test(`"${lesson.title}": every move is allowed, every other move gets an answer, and you end with exactly your bid`, () => {
      for (const g of playThrough(lesson)) {
        assert.equal(g.phase, 'roundOver');
        assert.ok((g as GameState).history[0]!.scoreDelta.you! > 0);
      }
      assert.ok('next' in lesson.steps.at(-1)!, 'ends with a word and a button');
    });
  }
  /** What the Jester says at the end, and what the engine makes of it. */
  const ends: Record<string, { points: Record<string, number>; says: RegExp }> = {
    bids: { points: { you: 40, pip: -10, kay: 20 }, says: /^40 points/ },
    trumps: { points: { you: 50, pip: 20, kay: 20 }, says: /^3 of 3 are 50 points/ },
    lowlead: { points: { you: 30, pip: 20, kay: -20 }, says: /^30 points for you. Sir Kay won 3 instead of 1, and loses 20/ },
    battle: { points: { you: 30, guest1: 20, boss: -10, guest2: 20 }, says: /^30 points for you: he loses 30. He missed by one, and that costs him 10 more/ },
  };
  test('the scores the Jester names are the real ones', () => {
    for (const lesson of [...TRICK_LESSONS, BATTLE_LESSON]) {
      for (const g of playThrough(lesson)) assert.deepEqual((g as GameState).history[0]!.scoreDelta, ends[lesson.id]!.points, lesson.id);
      const last = lesson.steps.at(-1)!;
      assert.match('say' in last ? last.say : '', ends[lesson.id]!.says);
    }
  });
  test('what he warns of is true: the other card costs you the bid', () => {
    const other = (lesson: Lesson, at: string, play: string, rest: [string, string][]) => {
      let s = createScenario(lesson.scene);
      for (const step of lesson.steps) {
        if ('you' in step && 'play' in step.you && step.you.play === at) break;
        if ('by' in step) s = move(s, step.by, step.move);
        else if ('you' in step) s = move(s, 'you', step.you);
      }
      s = move(s, 'you', { play });
      for (const [by, card] of rest) s = move(s, by, { play: card });
      return s;
    };
    // The Crimson Dragon first: a small trump takes him.
    assert.equal(other(TRICK_LESSONS[1]!, 'S13', 'H13', [['pip', 'S5'], ['kay', 'H2']]).tricksWon.you, 0);
    // The Gold 10 first: a trick too many.
    assert.equal(other(TRICK_LESSONS[2]!, 'D2', 'D10', [['pip', 'D6'], ['kay', 'D8']]).tricksWon.you, 2);
    // The Sorcerer at once: the 3 wins as well.
    assert.equal(other(BATTLE_LESSON, 'H3', 'Z1', [['you', 'H3'], ['guest1', 'D4'], ['boss', 'D12'], ['guest2', 'C7']]).tricksWon.you, 2);
  });
});

describe('the lessons of the additional modes', () => {
  test('one for every mode; two of the same mode follow each other', () => {
    assert.deepEqual([...new Set(MODE_LESSONS.map((l) => l.mode))].sort(), ['big', 'chaos', 'extreme', 'halfblind', 'sidebets', 'stacked', 'sword', 'teams', 'wheel']);
    assert.equal(MODE_LESSONS.filter((l, i) => l.mode !== MODE_LESSONS[i - 1]?.mode).length, 9);
    const ids = [...LESSONS, ...TRICK_LESSONS, BATTLE_LESSON, ...MODE_LESSONS].map((l) => l.id);
    assert.equal(new Set(ids).size, ids.length); // what is done is kept by id
  });
  for (const lesson of MODE_LESSONS) {
    test(`"${lesson.title}": every move is allowed, every other move gets an answer, and you do well`, () => {
      for (const g of playThrough(lesson)) {
        assert.equal(g.phase, 'roundOver');
        if (isExtreme(g)) assert.equal(g.history[0]!.penalty.you, 0);
        else assert.ok(g.history[0]!.scoreDelta.you! > 0);
      }
      assert.ok('next' in lesson.steps.at(-1)!, 'ends with a word and a button');
      const talks = lesson.steps.filter((s) => 'say' in s).length;
      assert.ok(talks >= 4 && talks <= 12, `${talks} steps`);
    });
  }

  /** What he says at the end (his last sentences), and what the engine makes of it. */
  const ends: Record<string, { points: Record<string, number>; says: RegExp }> = {
    halfblind: { points: { you: 30, pip: 20, kay: -10 }, says: /^30 for you, and −10 for Sir Kay/ },
    sidebets: { points: { you: 40, pip: 10, kay: -10 }, says: /^30 for your bid and 10 for your bet: 40! Pip had bet .* lost 10/ },
    sword: { points: { you: 50, pip: 20, kay: -10 }, says: /^3 of 3: 50 points! Sir Kay ended at 1 and won nothing: −10/ },
    chaos: { points: { you: 50, pip: 30, kay: 10 }, says: /^50 points! 30 because Pip won the 1 that YOU had bid, and 20 because you won the 0/ },
    teams: { points: { you: 30, pip: 20, ada: 30, kay: -10 }, says: /30 for you and 30 for Ada make 60 for Team A. Team B has 20 − 10 = 10/ },
    wheel: { points: { you: 60, pip: 40, kay: -20 }, says: /^1 of 1 is 30, and twice that is 60! Sir Kay was one off: −20/ },
    stacked: { points: { you: 40, pip: 20, kay: -10 }, says: /^2 of 2 are 40 points/ },
    big: { points: { you: 30, pip: 20, kay: 20, ada: -10, gus: 20, wanda: 30, ivo: 20 }, says: /^30 points for you/ },
    extreme: { points: { you: 0, pip: 3, kay: 2 }, says: /0 points.* Sir Kay has one coloured seal left: 2 points. Pip won a trick without a seal: black, 3 points/ },
    'extreme-2': { points: { you: 0, pip: 2, kay: 7 }, says: /^0 points again! Pip kept one Gold seal: 2. Sir Kay has all his 7/ },
  };
  test('the scores the Jester names are the real ones', () => {
    assert.deepEqual(Object.keys(ends).sort(), MODE_LESSONS.map((l) => l.id).sort());
    for (const lesson of MODE_LESSONS) {
      const { points, says } = ends[lesson.id]!;
      for (const g of playThrough(lesson)) assert.deepEqual(isExtreme(g) ? g.history[0]!.penalty : g.history[0]!.scoreDelta, points, lesson.id);
      assert.match(lesson.steps.slice(-2).map((s) => ('say' in s ? s.say : '')).join('\n'), new RegExp(says.source, 'm'));
    }
    // What the results are made of, where he explains it.
    const result = (id: string) => (playThrough(MODE_LESSONS.find((l) => l.id === id)!)[0] as GameState).history[0]!;
    assert.deepEqual(result('chaos').chaos, { you: { asBidder: 30, asHolder: 20 }, pip: { asBidder: 0, asHolder: 30 }, kay: { asBidder: 20, asHolder: -10 } });
    assert.deepEqual(result('sidebets').sideBets, { you: { target: 'kay', tricks: 0, points: 10 }, pip: { target: 'kay', tricks: 1, points: -10 } });
    assert.deepEqual([result('sword').originalBids, result('sword').bids], [{ you: 2, pip: 0, kay: 2 }, { you: 3, pip: 0, kay: 1 }]);
  });
  test('what he warns of is true: whoever takes the partner\'s trick with the Sorcerer costs both of them their bid', () => {
    const lesson = MODE_LESSONS.find((l) => l.id === 'teams') as Lesson;
    const at = lesson.steps.findIndex((step) => 'you' in step && 'play' in step.you && step.you.play === 'C4');
    let s = lesson.steps.slice(0, at).reduce((g, step) => ('by' in step ? move(g, step.by, step.move) : 'you' in step ? move(g, 'you', step.you) : g), createScenario(lesson.scene));
    for (const [by, play] of [['you', 'Z1'], ['you', 'C4'], ['pip', 'D2'], ['ada', 'D5'], ['kay', 'D11']] as const) s = move(s, by, { play });
    assert.equal(s.phase, 'roundOver');
    assert.deepEqual([s.history[0]!.scoreDelta.you, s.history[0]!.scoreDelta.ada], [-10, -10]);
    assert.match(answerTo(lesson.steps[at] as Extract<LessonStep, { you: LessonMove }>, { play: 'Z1' }), /it wins as well. −10 for both of you/);
  });
  test('a scene is one that the game could have dealt', () => {
    const { scene } = MODE_LESSONS.find((l) => l.id === 'halfblind') as Lesson;
    assert.throws(() => createScenario({ ...scene, hidden: {} }), /hidden/); // the rules hide one card in round 2
    assert.throws(() => createScenario({ ...scene, hands: { ...scene.hands, pip: ['H4', 'S13'] } }), /dealt twice/);
    assert.throws(() => createScenario({ ...scene, wild: 'chaos' }), /wheel/);
  });
  test('what you do at the table is compared with what the lesson asks', () => {
    assert.ok(sameMove(moveOf({ type: 'bid', bid: 1, sideBet: { target: 'kay', tricks: 0 } }), { bid: 1, bet: { target: 'kay', tricks: 0 } }));
    assert.ok(!sameMove(moveOf({ type: 'bid', bid: 1 }), { bid: 1, bet: { target: 'kay', tricks: 0 } }));
    assert.ok(sameMove(moveOf({ type: 'predict', seals: { hearts: 1, clubs: 0 } }), { seals: { hearts: 1 } }));
    assert.ok(!sameMove(moveOf({ type: 'adjustBid', target: 'kay', delta: -1 }), { push: 'kay', by: 1 }));
    assert.ok(sameMove(moveOf({ type: 'skipAdjust' }), { decline: true }));
  });
});
