import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MODE_LESSONS, SHOWCASES, YOU_ID, applyAction, battlePlayers, battleState, bossAt, bossById, isExtreme, lessonMove, lessonTurn, lifeWith, powerFits, roadBattle, roadBoss, roadOffer, roadOrder, startLesson } from '../src/index.ts';
import type { GameState, LessonGame, LessonMove, Showcase, ShowId } from '../src/index.ts';

function move<G extends LessonGame>(s: G, by: string, m: LessonMove): G {
  assert.equal(lessonTurn(s), by, `${by} ${JSON.stringify(m)}`);
  const r = lessonMove(s, by, m);
  assert.ok(r.ok, r.ok ? '' : `${JSON.stringify(m)}: ${r.error.message}`);
  return r.state;
}
/** The scene played to its end. */
const played = ({ scene, beats }: Showcase): LessonGame => beats.reduce((g, b) => ('by' in b ? move(g, b.by, b.move) : g), startLesson({ scene }));
const show = (id: ShowId) => SHOWCASES.find((s) => s.id === id)!;
const text = (s: Showcase) => s.beats.map((b) => ('say' in b ? b.say : '')).join('\n');

describe('examples that play by themselves (D-158)', () => {
  test('one for the game itself, for the two ways to fight the bosses, and for every additional mode', () => {
    assert.deepEqual(SHOWCASES.map((s) => s.id).sort(), ['round', 'story', 'road', ...new Set(MODE_LESSONS.map((l) => l.mode))].sort());
  });
  for (const s of SHOWCASES) {
    test(`"${s.title}": every move is allowed, and it ends with the results`, () => {
      assert.equal(played(s).phase, 'roundOver');
      assert.ok('say' in s.beats.at(-1)!, 'the last word is about the results');
      assert.ok(!('on' in s.beats.at(-1)!));
    });
  }
  test('short: few words, and none of them too long for a phone', () => {
    for (const s of SHOWCASES) {
      const words = s.beats.flatMap((b) => ('say' in b ? [b.say] : []));
      assert.ok(words.length >= 4 && words.length <= 9, `${s.id}: ${words.length}`);
      for (const w of words) {
        assert.ok(w.length <= 140, `${s.id}: ${w.length} ${w}`);
        assert.doesNotMatch(w, /—/);
      }
      assert.ok(words.join('').length <= 620, `${s.id}: ${words.join('').length}`);
    }
  });

  /** What he says about the results, and what the engine makes of it. */
  const ends: Record<ShowId, { points: Record<string, number>; says: RegExp }> = {
    round: { points: { you: 30, pip: -10, kay: 30 }, says: /20 points, and 10 for your trick. Pip said 2 and won 1, so he loses 10/ },
    story: { points: { you: 30, guest1: 20, boss: -10, guest2: 20 }, says: /You scored 30, so he loses 30. And he missed his own bid: 10 more/ },
    road: { points: { you: 50, guest1: -10, boss: 20, guest2: 20 }, says: /50 points, and the Horn adds 30/ },
    wheel: { points: { you: 60, pip: 40, kay: -20 }, says: /60 points instead of 30! Sir Kay was one off and pays 20/ },
    halfblind: { points: { you: 30, pip: 20, kay: -10 }, says: /30 for you. Sir Kay .* loses 10/ },
    teams: { points: { you: 30, pip: 20, ada: 30, kay: -10 }, says: /Team A has 60, Team B only 10/ },
    sidebets: { points: { you: 40, pip: 10, kay: -10 }, says: /30 for your bid and 10 for your bet. Pip had bet on Sir Kay, and that cost him 10/ },
    sword: { points: { you: 50, pip: 20, kay: -10 }, says: /3 of 3 are 50 points. Sir Kay .* 10 points less/ },
    chaos: { points: { you: 50, pip: 30, kay: 10 }, says: /30 because Pip won the 1 you had bid, and 20 because you kept Sir Kay's 0/ },
    stacked: { points: { you: 40, pip: 20, kay: -10 }, says: /Both tricks are yours: 40 points/ },
    big: { points: { you: 30, pip: 20, kay: 20, ada: -10, gus: 20, wanda: 30, ivo: 20 }, says: /^30 points/m },
    extreme: { points: { you: 0, pip: 3, kay: 2 }, says: /0 points/ },
  };
  test('the points he names are the real ones', () => {
    for (const s of SHOWCASES) {
      const g = played(s);
      assert.deepEqual(isExtreme(g) ? g.history[0]!.penalty : g.history[0]!.scoreDelta, ends[s.id].points, s.id);
      assert.match(text(s), ends[s.id].says, s.id);
    }
  });

  test('the battle: Grik loses 40, and you nothing', () => {
    const s = show('story');
    const boss = bossAt(bossById(s.boss!), 'medium');
    assert.deepEqual(s.scene.players.map((p) => p.id), battlePlayers(boss, 'You').map((p) => p.id));
    const b = battleState(boss, (played(s) as GameState).history);
    assert.equal(b.blows[0]!.round, 1); // the bars of a battle count its rounds
    assert.deepEqual([b.blows[0]!.toBoss, b.blows[0]!.toYou, b.winner], [40, 0, null]);
  });
  test('the Road: a keepsake that could be offered there, the Spyglass at its moment, and one round is enough for Wanda', () => {
    const s = show('road');
    const { beaten, life, kit } = s.road!;
    const boss = roadBoss(s.boss!, beaten, kit, 'medium');
    assert.deepEqual(s.scene.players.map((p) => p.id), battlePlayers(boss, 'You').map((p) => p.id));
    assert.deepEqual((s.scene as { rules?: object }).rules, boss.options);
    assert.ok(life <= lifeWith(kit));
    const took = s.beats.flatMap((b) => ('take' in b ? [b.take] : []));
    assert.deepEqual(took, ['horn']);
    // There is a road on which she stands there and the Horn is one of the three: the web app looks for it.
    assert.ok(Array.from({ length: 300 }, (_, i) => i + 1).some((seed) => roadOrder(seed, 'medium')[beaten] === s.boss && roadOffer(seed, beaten, kit).includes(took[0]!)));
    // Everything before the first move at the table happens before the first bid.
    const first = s.beats.findIndex((b) => 'by' in b);
    const used = s.beats.findIndex((b) => 'use' in b);
    assert.ok(used > 0 && used < first && s.beats.findIndex((b) => 'take' in b) < used);
    assert.ok(powerFits(startLesson({ scene: s.scene }) as GameState, 'spyglass'));
    // He says that nothing of hers beats your trumps.
    assert.ok(s.scene.hands['boss']!.every((id) => !id.startsWith('Z') && !['S11', 'S12', 'S13'].includes(id)));
    const g = played(s) as GameState;
    const b = roadBattle(boss, { life, beads: 0, burnt: 0, beaten, seed: 1 }, [...kit, ...took], [{ result: g.history[0]!, tricks: g.completedTricks }]);
    assert.equal(b.winner, 'you');
    assert.deepEqual(b.blows[0]!.deeds, [{ id: 'horn', hit: 30 }]);
    assert.equal(b.blows[0]!.toBoss, 80);
    assert.ok(b.you < life && b.you > 0, 'on with the life that is left');
  });
  test('a move that the rules don\'t know is refused, so a scene can\'t go wrong in silence', () => {
    const g = startLesson({ scene: show('round').scene }) as GameState;
    assert.ok(!lessonMove(g, YOU_ID, { bid: 1 }).ok);
    assert.ok(!applyAction(g, { type: 'play', playerId: 'pip', cardId: 'H13' }).ok);
  });
});
