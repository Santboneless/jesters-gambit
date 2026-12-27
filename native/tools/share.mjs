// What the C# version takes from the web version as data, so that it is written only once:
//   node native/tools/share.mjs            the bosses  → Engine/data/bosses.json, who plays them in the other themes → costumes.json
//                                          the Road: its five bosses, its levels and the keepsakes → road.json
//                                          the lessons → Engine/data/lessons.json
//                                          the examples that play by themselves, and the hand that presses there → Engine/data/showcases.json
//                                          the words of "How to play" and of the Jester's welcome (words.mjs) → Game/data/guide.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { ADVICE, BATTLE_LESSON, BOSSES, EXTREME_COLOURS, KEEPSAKES, LESSONS, MODE_LESSONS, ROAD, ROADS, ROAD_BOSSES, ROAD_HANDS, SHOWCASES, TRICK_LESSONS, WORTH, answerTo, keepsake, lessonMove, mostOf, sameMove, startLesson } from '../../packages/game-engine/src/index.ts';
import * as engine from '../../packages/game-engine/src/index.ts';
import { HAND } from '../../apps/web/src/art/modesigns.ts';
import { PALETTE } from '../../apps/web/src/art/data.ts';
import { howToPlay, welcome } from './words.mjs';
import * as clockwork from '../../apps/web/src/themes/clockwork/bosses.ts';
import * as clockworkRoad from '../../apps/web/src/themes/clockwork/roadbosses.ts';

const at = (p) => new URL(p, import.meta.url);
mkdirSync(at('../Engine/data/'), { recursive: true });
mkdirSync(at('../Game/data/'), { recursive: true });
writeFileSync(at('../Engine/data/bosses.json'), JSON.stringify(BOSSES, null, 1) + '\n');
const costumes = { clockwork: { story: clockwork.STORY, bosses: { ...clockwork.BOSSES, ...clockworkRoad.ROAD_BOSSES } } };
writeFileSync(at('../Engine/data/costumes.json'), JSON.stringify(costumes, null, 1) + '\n');

/** What fits in a line stays in one, so that a change is easy to see. */
function lines(v, indent = '') {
  const short = JSON.stringify(v);
  if (typeof v !== 'object' || v === null || short.length + indent.length <= 160) return short;
  const more = `${indent} `;
  const parts = Array.isArray(v) ? v.map((x) => lines(x, more)) : Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${JSON.stringify(k)}: ${lines(x, more)}`);
  const [open, close] = Array.isArray(v) ? '[]' : '{}';
  return `${open}\n${parts.map((p) => more + p).join(',\n')}\n${indent}${close}`;
}

// ---- the Road (D-157, D-162): a keepsake in the words for one of them, for two, and so on
const keepsakes = KEEPSAKES.map(({ gain, when, ...k }) => ({ ...k, most: mostOf(k.id), words: Array.from({ length: mostOf(k.id) }, (_, i) => { const many = keepsake(k.id, i + 1); return [many.gain, many.when]; }) }));
writeFileSync(at('../Engine/data/road.json'), lines({ road: ROAD, levels: ROADS, hands: ROAD_HANDS, worth: WORTH, keepsakes, bosses: ROAD_BOSSES }) + '\n');

// ---- the lessons ---------------------------------------------------------------------------------------
const YOU = 'you';
/** Every move the rules allow here. */
function possible(g) {
  const upTo = Array.from({ length: g.hands[YOU].length + 1 }, (_, i) => i);
  const others = g.players.map((p) => p.id).filter((id) => id !== YOU);
  const moves = g.phase === 'bidding' ? upTo.flatMap((bid) => [{ bid }, ...others.flatMap((target) => upTo.map((tricks) => ({ bid, bet: { target, tricks } })))])
    : g.phase === 'adjustBids' ? [{ decline: true }, ...others.flatMap((push) => upTo.flatMap((n) => [{ push, by: n }, { push, by: -n }]))]
    : g.hands[YOU].map((c) => ({ play: c.id }));
  return moves.filter((m) => lessonMove(g, YOU, m).ok);
}
/** A lesson as it is. Where an answer depends on the move (a function), every other possible move gets its answer here. */
function shared(lesson) {
  let g = startLesson(lesson);
  const steps = lesson.steps.map((step) => {
    if ('next' in step) return step;
    const { instead, ...rest } = step;
    let made = step;
    if (typeof instead === 'function') {
      const answers = new Map();
      for (const m of possible(g).filter((m) => ![step.you, ...(step.also ?? [])].some((good) => sameMove(good, m)))) {
        const says = answerTo(step, m);
        answers.set(says, [...(answers.get(says) ?? []), m]);
      }
      made = { ...rest, answers: [...answers].map(([say, to]) => ({ say, to })) };
    }
    const r = lessonMove(g, step.by ?? YOU, step.move ?? step.you);
    if (!r.ok) throw new Error(`${lesson.id}: ${r.error.message}`);
    g = r.state;
    return made;
  });
  return { ...lesson, steps };
}
/** A move of Sealed Fate: seals are their place in the list of colours. */
const sealedMove = (m) => ('seals' in m ? { seals: EXTREME_COLOURS.map((c) => m.seals[c] ?? 0) } : 'giveBack' in m ? { giveBack: m.giveBack === 'white' ? 5 : EXTREME_COLOURS.indexOf(m.giveBack) } : m);
/** Its players, by their seat, with their cards. */
const sealedScene = (scene) => ({ players: scene.players, dealer: scene.dealer, hands: scene.players.map((p) => scene.hands[p.id]) });
/** A lesson of Sealed Fate: players are their seat. An answer that depends on the move is one for the doomsayer and one for everything else. */
function sealed(lesson) {
  const { scene } = lesson;
  const seat = (id) => scene.players.findIndex((p) => p.id === id);
  const move = sealedMove;
  let g = startLesson(lesson);
  const steps = lesson.steps.map((step) => {
    if ('next' in step) return { say: step.say, next: step.next, pool: step.at === 'pool', plates: Array.isArray(step.at) ? step.at.map(seat) : [] };
    if (step.also) throw new Error(`${lesson.id}: several good moves are not known in Sealed Fate yet`);
    const r = lessonMove(g, step.by ?? YOU, step.move ?? step.you);
    if (!r.ok) throw new Error(`${lesson.id}: ${r.error.message}`);
    g = r.state;
    if (step.by) return { by: seat(step.by), move: move(step.move) };
    const { say, instead, show } = step;
    return { you: move(step.you), say, ...(typeof instead === 'function' ? { instead: instead({ seals: {} }), doom: instead({ magician: true }) } : { instead }), show };
  });
  return { id: lesson.id, title: lesson.title, about: lesson.about, ...sealedScene(scene), steps };
}
const modes = MODE_LESSONS.filter((l) => l.mode !== 'extreme');
const seals = MODE_LESSONS.filter((l) => l.mode === 'extreme');
writeFileSync(at('../Engine/data/lessons.json'), lines({ lessons: LESSONS.map(shared), tricks: TRICK_LESSONS.map(shared), battle: shared(BATTLE_LESSON), modes: modes.map(shared), sealed: seals.map(sealed), advice: ADVICE }) + '\n');

// ---- the examples (D-158) --------------------------------------------------------------------------------
/** A picture of letters, with the colours of the letters in it. */
const sign = (rows) => ({ colours: Object.fromEntries([...new Set(rows.join(''))].filter((c) => PALETTE[c]).sort().map((c) => [c, PALETTE[c]])), rows });
/** As they are; in Sealed Fate, seals are their place in the list of colours. */
const example = ({ scene, beats, ...show }) => ('game' in scene ? { ...show, sealed: sealedScene(scene), beats: beats.map((b) => ('move' in b ? { ...b, move: sealedMove(b.move) } : b)) } : { ...show, scene, beats });
// `yours`: the one that can be played as well. Until the browser's new menus are joined there is none, and what was taken over from them stays.
const joined = 'YOURS' in engine;
if (joined) writeFileSync(at('../Engine/data/showcases.json'), lines({ yours: engine.YOURS, hand: sign(HAND), shows: SHOWCASES.map(example) }) + '\n');

// ---- How to play ---------------------------------------------------------------------------------------
// With other words where only those of the browser are different: Sealed Fate has a place of its own here, and isn't played online.
const guide = howToPlay([], [
  ["Play it against bots (in free play, under Additional game modes and options) or online (the host chooses it as the room's game).", 'Play it against bots: {b Sealed Fate} on the Solo page.'],
  ['bigger tables, changes to the base rules and a different game', 'bigger tables and changes to the base rules'],
  ['The panel stays closed unless something in it is switched on, and it lists what is on, so everybody at the table knows.', 'Below the button you read what is on.'],
  ['In solo, pick the size under {b Big table}; online, just have 7 to 12 players (or bots) in the room.', 'In free play, choose 6 to 11 bots under {b Opponents}; online, just have 7 to 12 players (or bots) in the room.'],
  ['One player creates a room and shares', '{b Play online} on the Solo page: one player creates a room and shares'],
  ['(or the 4-letter room code).', '(or the 4-letter room code). The link opens in a browser; to play here, paste it.'],
  ['Lost connection or refreshed the page? You come straight back to your seat and your cards.', 'Lost connection? You come straight back to your seat and your cards. Closed the program? Press {b Back to your room} on the Solo page.'],
  ['{b Solo} on the home page.', '{b Free play} on the Solo page.'],
]);
writeFileSync(at('../Game/data/guide.json'), lines({ welcome: welcome(), ...guide }) + '\n');

console.log(`${BOSSES.length} bosses, also in ${Object.keys(costumes).join(', ')}, ${LESSONS.length} + ${TRICK_LESSONS.length} + 1 + ${modes.length} + ${seals.length} lessons, ${SHOWCASES.length} examples, ${guide.parts.map((p) => p.chapters.length).join(' + ')} chapters`);
