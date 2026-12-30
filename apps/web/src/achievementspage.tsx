// All achievements (D-131), from the home page: yours in colour, the others as if pressed into the parchment, with how far you are.
import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, achieved, isHidden, wayTo } from '@wizard/game-engine';
import type { Achievement } from '@wizard/game-engine';
import { loadAchieved, onFound, past, tell, untold } from './achieved.ts';
import { NewTag } from './modesign.tsx';
import { Sprite, mix } from './art/Pixel.tsx';
import { PALETTE } from './art/data.ts';
import type { Grid } from './art/data.ts';
import { SIGNS } from './art/signs.ts';
import { say } from './art/theme.ts';
import { useLongPage } from './longpage.ts';
import './achievements.css';
import './stats.css';

const all: readonly Achievement[] = ACHIEVEMENTS;
const Sign = ({ rows, faded }: { rows: Grid; faded?: boolean }) => <Sprite rows={rows} className="sign" {...(faded ? { palette: FADED } : {})} />;
/** Not yours yet: the sign as if pressed into the parchment. */
const FADED = Object.fromEntries(Object.entries(PALETTE).map(([k, hex]) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return [k, mix('#9c8456', '#eddcb0', (0.3 * r + 0.6 * g + 0.1 * b) / 255)];
}));

const TICK: Grid = ['.......KK', '......KGK', 'KK...KGK.', 'KGK.KGK..', '.KGKGK...', '..KGK....', '...K.....'];

export function AchievementsPage({ onBack }: { onBack: () => void }) {
  useLongPage(onBack);
  const look = () => { const p = past(); return [loadAchieved(p), p] as const; };
  const [[mine, before], setSeen] = useState(look);
  useEffect(() => onFound(() => setSeen(look())), []); // eslint-disable-line react-hooks/exhaustive-deps
  const have = new Set(achieved(mine));
  /** From a game that you left: nobody has told you yet. */
  const [fresh] = useState(() => new Set(untold()));
  useEffect(() => tell(), []);
  return (
    <div className="setup setup-wide roomy achievements">
      <header className="setup-head">
        <h1>Achievements</h1>
        <p className="have"><b>{have.size} of {all.length}</b><span className="stats-bar" aria-hidden="true"><span style={{ width: `${(have.size / all.length) * 100}%` }} /></span></p>
      </header>
      <ul>
        {all.map((x) => {
          const yours = have.has(x.id);
          const hidden = isHidden(x, mine);
          const way = yours ? null : wayTo(x.id, mine, before);
          return (
            <li key={x.id} className={yours ? 'yours' : ''} data-id={x.id}>
              <Sign rows={SIGNS[hidden ? 'hidden' : x.id]} faded={!yours} />
              <div>
                <h3>{hidden ? 'Still a secret' : x.name}{yours && <Sprite rows={TICK} className="tick" label="yours" />}{fresh.has(x.id) && <> <NewTag /></>}</h3>
                <p>{say(hidden ? x.hint! : x.how)}</p>
                {way && (
                  <p className="so-far">
                    <span className="stats-bar" aria-hidden="true"><span style={{ width: `${(way.done / way.of) * 100}%` }} /></span>
                    <span>{way.done} of {way.of}</span>
                  </p>
                )}
                {way?.left && way.done > 0 && <p className="left">Still to play: {way.left.join(', ')}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}
