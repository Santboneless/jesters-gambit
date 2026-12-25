// The Road on the solo page (D-157). Apart from the run itself (roadpage.tsx), because the solo page must not load the table
// for a panel (D-107).
import { lifeWith } from '@wizard/game-engine';
import { loadRuns, scoreText } from './road.ts';
import type { Score } from './road.ts';

const same = (a: Score, b: Score) => a.bosses === b.bosses && a.damage === b.damage;

export function RoadPanel({ onPlay }: { onPlay: () => void }) {
  const { run, best, last } = loadRuns();
  return (
    <section className="panel choice solo-small" aria-labelledby="solo-road">
      <h2 id="solo-road">The Road</h2>
      <p>One life against all the bosses, and a new keepsake before every fight.</p>
      {(run || best) && (
        <p className="muted small">
          {run && <span>On the way: {scoreText(run)}, {run.life} of {lifeWith(run.kit)} life</span>}
          {best && <span>{!run && last && same(best, last) ? 'Best and last' : 'Best'}: {scoreText(best)}</span>}
          {!run && best && last && !same(best, last) && <span>Last: {scoreText(last)}</span>}
        </p>
      )}
      <button className="primary" onClick={onPlay}>{run ? 'Walk on' : 'Set out'}</button>
    </section>
  );
}
