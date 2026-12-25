// The Road on the solo page (D-157). Apart from the run itself (roadpage.tsx), because the solo page must not load the table
// for a panel (D-107).
import type { ReactNode } from 'react';
import { lifeWith } from '@wizard/game-engine';
import { NewTag } from './modesign.tsx';
import { loadRuns, scoreText } from './road.ts';
import type { Score } from './road.ts';

const same = (a: Score, b: Score) => a.bosses === b.bosses && a.damage === b.damage;

export function RoadPanel({ onPlay, head }: { onPlay: () => void; /** Its picture and its name. */ head: (name: ReactNode) => ReactNode }) {
  const { run, best, last } = loadRuns();
  return (
    <section className="panel choice" aria-labelledby="solo-road">
      {head(<>The Road{!run && !best && !last && <> <NewTag /></>}</>)}
      <p>Ten bosses, one life, and a keepsake to choose before every fight.</p>
      <p className="muted small choice-note road-stand">
        {!run && !best && !last && <span>No road is like the last one.</span>}
        {run && <span>On the way: {scoreText(run)}, {run.life} of {lifeWith(run.kit)} life</span>}
        {best && <span>{!run && last && same(best, last) ? 'Best and last' : 'Best'}: {scoreText(best)}</span>}
        {!run && best && last && !same(best, last) && <span>Last: {scoreText(last)}</span>}
      </p>
      <button className="primary" onClick={onPlay}>{run ? 'Walk on' : 'Set out'}</button>
    </section>
  );
}
