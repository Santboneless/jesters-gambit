// All achievements (D-131), from the home page: yours in colour, the others as if pressed into the parchment, with how far you are.
import { useEffect, useRef, useState } from 'react';
import { HONOURS, HONOUR_GROUPS, achieved, isHidden, wayTo } from '@wizard/game-engine';
import type { HonourGroup } from '@wizard/game-engine';
import { loadAchieved, onFound, past, tell, untold } from './achieved.ts';
import { NewTag } from './modesign.tsx';
import { Sprite, mix } from './art/Pixel.tsx';
import { PALETTE } from './art/data.ts';
import type { Grid } from './art/data.ts';
import { SIGNS } from './art/signs.ts';
import { say } from './art/theme.ts';
import { play } from './fx/audio.ts';
import { howOf, notMet } from './honourwords.ts';
import { useLongPage } from './longpage.ts';
import { loadProgress } from './story.ts';
import './achievements.css';
import './stats.css';

const Sign = ({ rows, faded }: { rows: Grid; faded?: boolean }) => <Sprite rows={rows} className="sign" {...(faded ? { palette: FADED } : {})} />;
/** Not yours yet: the sign as if pressed into the parchment. */
const FADED = Object.fromEntries(Object.entries(PALETTE).map(([k, hex]) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return [k, mix('#9c8456', '#eddcb0', (0.3 * r + 0.6 * g + 0.1 * b) / 255)];
}));

const TICK: Grid = ['.......KK', '......KGK', 'KK...KGK.', 'KGK.KGK..', '.KGKGK...', '..KGK....', '...K.....'];

const IDS = Object.keys(HONOUR_GROUPS) as HonourGroup[];

/** Sixty of them in one list are too many to look through (D-199): five parts, one at a time. Left and right turn the page. */
export function AchievementsPage({ onBack }: { onBack: () => void }) {
  const look = () => { const p = past(); return [loadAchieved(p), p] as const; };
  const [[mine, before], setSeen] = useState(look);
  useEffect(() => onFound(() => setSeen(look())), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [met] = useState(loadProgress);
  const have = new Set(achieved(mine));
  /** From a game that you left: nobody has told you yet. */
  const [fresh] = useState(() => new Set(untold()));
  useEffect(() => tell(), []);
  // It opens where there is something new.
  const [group, setGroup] = useState<HonourGroup>(() => HONOURS.find((x) => fresh.has(x.id))?.group ?? 'cards');
  const tabs = useRef<HTMLDivElement>(null);
  const turn = (to: HonourGroup) => { setGroup(to); window.scrollTo(0, 0); play('page'); };
  useLongPage(onBack, (way) => {
    const to = IDS[(IDS.indexOf(group) + way + IDS.length) % IDS.length]!;
    turn(to);
    tabs.current?.querySelector<HTMLElement>(`#honours-${to}`)?.focus({ preventScroll: true });
  });
  return (
    <div className="setup setup-wide roomy achievements">
      <header className="setup-head">
        <h1>Achievements</h1>
        <p className="have"><b>{have.size} of {HONOURS.length}</b><span className="stats-bar" aria-hidden="true"><span style={{ width: `${(have.size / HONOURS.length) * 100}%` }} /></span></p>
      </header>
      <div className="honour-tabs" role="tablist" aria-label="Kinds of achievements" ref={tabs}>
        {IDS.map((g) => {
          const all = HONOURS.filter((x) => x.group === g);
          return (
            <button key={g} role="tab" id={`honours-${g}`} aria-selected={group === g} aria-controls="honours" tabIndex={group === g ? 0 : -1} onClick={() => { if (g !== group) turn(g); }}>
              <span>{HONOUR_GROUPS[g]}</span> <small>{all.filter((x) => have.has(x.id)).length} of {all.length}</small>
              {all.some((x) => fresh.has(x.id)) && <> <NewTag /></>}
            </button>
          );
        })}
      </div>
      <ul id="honours" role="tabpanel" aria-labelledby={`honours-${group}`}>
        {HONOURS.filter((x) => x.group === group).map((x) => {
          const yours = have.has(x.id);
          const stranger = yours ? null : notMet(x, met);
          const hidden = isHidden(x, mine) || !!stranger;
          const way = yours ? null : wayTo(x.id, mine, before);
          return (
            <li key={x.id} className={yours ? 'yours' : ''} data-id={x.id}>
              <Sign rows={SIGNS[hidden ? 'hidden' : x.id]} faded={!yours} />
              <div>
                <h3>{stranger ? 'Somebody you will meet' : hidden ? 'Still a secret' : x.name}{yours && <Sprite rows={TICK} className="tick" label="yours" />}{fresh.has(x.id) && <> <NewTag /></>}</h3>
                <p>{stranger ?? (hidden ? say(x.hint!) : howOf(x))}</p>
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
