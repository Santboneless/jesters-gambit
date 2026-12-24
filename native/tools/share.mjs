// What the C# version takes from the web version as data, so that it is written only once:
//   node native/tools/share.mjs            the bosses  → Engine/data/bosses.json, who plays them in the other themes → costumes.json
//                                          the lessons → Engine/data/lessons.json
//                                          the words of "How to play" and of the Jester's welcome (words.mjs) → Game/data/guide.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { ADVICE, BOSSES, LESSONS, MODE_LESSONS, answerTo, lessonMove, sameMove, startLesson } from '../../packages/game-engine/src/index.ts';
import { howToPlay, welcome } from './words.mjs';
import * as clockwork from '../../apps/web/src/themes/clockwork/bosses.ts';

const at = (p) => new URL(p, import.meta.url);
mkdirSync(at('../Engine/data/'), { recursive: true });
mkdirSync(at('../Game/data/'), { recursive: true });
writeFileSync(at('../Engine/data/bosses.json'), JSON.stringify(BOSSES, null, 1) + '\n');
const costumes = { clockwork: { story: clockwork.STORY, bosses: clockwork.BOSSES } };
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

// ---- the lessons ---------------------------------------------------------------------------------------
const YOU = 'you';
/** Every move the rules allow here. */
function possible(g) {
  const upTo = Array.from({ length: g.round + 1 }, (_, i) => i);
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
// Wizard Extreme isn't in the C# version (NATIVE.md).
const modes = MODE_LESSONS.filter((l) => l.mode !== 'extreme');
writeFileSync(at('../Engine/data/lessons.json'), lines({ lessons: LESSONS.map(shared), modes: modes.map(shared), advice: ADVICE }) + '\n');

// ---- How to play ---------------------------------------------------------------------------------------
// Chapters about what isn't here: Wizard Extreme and, until step 4, playing online. And a few words that are only true there.
const guide = howToPlay(['extreme', 'online'], [
  ['bigger tables, changes to the base rules and a different game', 'bigger tables and changes to the base rules'],
  ['When you set up a game (solo, or the host in an online lobby), press', 'When you set up a game in free play, press'],
  ['The panel stays closed unless something in it is switched on, and it lists what is on, so everybody at the table knows.', 'Below the button you read what is on.'],
  ['In solo, pick the size under {b Big table}; online, just have 7 to 12 players (or bots) in the room.', 'In free play, choose 6 to 11 bots under {b Opponents}.'],
  [' On a phone, the seats become small chips so your cards still fit on the screen.', ''],
  ['The host can also choose', 'You can also choose'],
]);
writeFileSync(at('../Game/data/guide.json'), lines({ welcome: welcome(), ...guide }) + '\n');

console.log(`${BOSSES.length} bosses, also in ${Object.keys(costumes).join(', ')}, ${LESSONS.length} + ${modes.length} lessons, ${guide.parts.map((p) => p.chapters.length).join(' + ')} chapters`);
