// The boss run on the solo page (D-134). Apart from the run itself (bossrun.tsx), because the solo page must not load the
// table for a panel (D-107).
import { loadRuns, scoreText } from './bossrun.ts';
import type { Score } from './bossrun.ts';

const same = (a: Score, b: Score) => a.bosses === b.bosses && a.points === b.points;

export function BossRunPanel({ onPlay }: { onPlay: () => void }) {
  const { run, best, last } = loadRuns();
  return (
    <section className="panel choice solo-small" aria-labelledby="solo-run">
      <h2 id="solo-run">Boss run</h2>
      <p>The bosses one after another, with one life. How far do you get?</p>
      {(run || best) && (
        <p className="muted small">
          {run && <span>This run: {scoreText(run)}</span>}
          {best && <span>{!run && last && same(best, last) ? 'Best and last' : 'Best'}: {scoreText(best)}</span>}
          {!run && best && last && !same(best, last) && <span>Last: {scoreText(last)}</span>}
        </p>
      )}
      <button className="primary" onClick={onPlay}>{run ? 'Continue the run' : 'Start a run'}</button>
    </section>
  );
}
