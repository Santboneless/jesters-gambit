// The Road on the solo page (D-157). Apart from the run itself (roadpage.tsx), because the solo page must not load the table
// for a panel (D-107).
import type { ReactNode } from 'react';
import { DIFFICULTIES } from '@wizard/game-engine';
import { NewTag } from './modesign.tsx';
import { lengthOf, loadRuns } from './road.ts';
import { LEVEL_NAME } from './levelname.ts';

export function RoadPanel({ onPlay, head }: { onPlay: () => void; /** Its picture and its name. */ head: (name: ReactNode) => ReactNode }) {
  const { run, best, last } = loadRuns();
  // The hardest road you have been on says the most.
  const top = DIFFICULTIES.findLast((d) => best[d]);
  return (
    <section className="panel choice" aria-labelledby="solo-road">
      {head(<>The Road{!run && !top && !last && <> <NewTag /></>}</>)}
      <p>Up to 15 bosses, one life, and a keepsake before every fight.</p>
      <p className="muted small choice-note road-stand">
        {!run && !top && !last && <span>No road is like the last one.</span>}
        {run ? <span>On the way ({LEVEL_NAME[run.level]}): {run.bosses} of {lengthOf(run.level)} bosses, {run.life} life</span>
          : top && <span>Best ({LEVEL_NAME[top]}): {best[top]!.bosses} of {lengthOf(top)} bosses</span>}
      </p>
      <button className="primary" onClick={onPlay}>{run ? 'Walk on' : 'Set out'}</button>
    </section>
  );
}
