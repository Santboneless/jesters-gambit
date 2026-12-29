// The Road on the solo page (D-157). Apart from the run itself (roadpage.tsx), because the solo page must not load the table
// for a panel (D-107).
import type { ReactNode } from 'react';
import { ROAD_LEVELS } from '@wizard/game-engine';
import { NewTag } from './modesign.tsx';
import { bossesText, endlessOpen, loadRuns, scoreText } from './road.ts';
import { LEVEL_NAME } from './levelname.ts';

export function RoadPanel({ onPlay, head }: { onPlay: () => void; /** Its picture and its name. */ head: (name: ReactNode) => ReactNode }) {
  const saved = loadRuns();
  const { run, best, last } = saved;
  // The hardest road you have been on says the most.
  const top = ROAD_LEVELS.findLast((d) => best[d]);
  return (
    <section className="panel choice" aria-labelledby="solo-road">
      {head(<>The Road{!run && !top && !last && <> <NewTag /></>}</>)}
      <p>{endlessOpen(saved) ? 'Boss after boss' : 'Up to 15 bosses'}, one life, and a keepsake before every fight.</p>
      <p className="muted small choice-note road-stand">
        {!run && !top && !last && <span>No road is like the last one.</span>}
        {run ? <span>On the way ({LEVEL_NAME[run.level]}): {bossesText(run.bosses, run.level)}, {run.life} life</span>
          : top && <span>Best ({LEVEL_NAME[top]}): {scoreText(best[top]!, top)}</span>}
      </p>
      <button className="primary" onClick={onPlay}>{run ? 'Walk on' : 'Set out'}</button>
    </section>
  );
}
