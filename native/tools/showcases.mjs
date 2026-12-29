// The examples that play by themselves (showcases.ts, D-158) for parity.mjs: how each of them stands after every beat, as the
// browser version works it out (after() in apps/web/src/showcase.tsx). Tests/ShowcaseTests.cs plays them in C# from its own
// data and has to get the same tables, blows and seals.
import { SHOWCASES, battleState, bossAt, bossById, createScenario, isExtreme, lessonMove, roadOffer, roadOrder, startLesson } from '../../packages/game-engine/src/index.ts';
import { NOTHING, choose, openFight, startRun, step, yourMove } from '../../apps/web/src/road.ts';
import { whole } from './road.mjs';
import { describe as sealed } from './sealed.mjs';

/** A run on which this fight and this choice really come next. */
function roadRun(show) {
  const { beaten, life, kit } = show.road;
  const takes = show.beats.flatMap((b) => ('take' in b ? [b.take] : []));
  let seed = 1;
  while (roadOrder(seed, 'medium')[beaten] !== show.boss || !takes.every((id) => roadOffer(seed, beaten, kit).includes(id))) seed++;
  return { ...startRun(NOTHING, 1, seed, 'medium'), bosses: beaten, picked: beaten, kit, life, damage: 96 };
}
const right = (r) => { if (!r.ok) throw new Error(r.error.message); return r; };

/** Lines for games.txt: X id, then the hash of how it stands after each beat. */
export function* showLines({ describe, hash }) {
  for (const show of SHOWCASES) {
    let run = show.road ? roadRun(show) : null;
    let fight = null;
    let game = startLesson(show);
    const text = () => fight ? whole(fight, describe) : run ? `${run.seed} ${run.life}` : isExtreme(game) ? sealed(game) : describe(game, show.boss ? battleState(bossAt(bossById(show.boss), 'medium'), game.history) : null);
    const words = ['X', show.id];
    for (const b of show.beats) {
      if ('take' in b) { run = choose(run, b.take); fight = { ...openFight(run, 'You'), game: createScenario(show.scene) }; }
      else if ('use' in b) fight = right(yourMove(fight, { type: 'power', id: b.use, target: b.who })).fight;
      else if ('by' in b) { const next = right(lessonMove(fight?.game ?? game, b.by, b.move)).state; if (fight) fight = step(fight, next); else game = next; }
      words.push(hash(text()));
    }
    yield words.join(' ');
  }
}
