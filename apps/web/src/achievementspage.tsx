// All achievements (D-131), from the home page: yours in colour, the others as if pressed into the parchment, with how far you are.
import { useEffect, useRef, useState } from 'react';
import { HONOURS, HONOUR_GROUPS, WHERE, achieved, isHidden, wayTo } from '@wizard/game-engine';
import type { Achievement, HonourGroup, Where } from '@wizard/game-engine';
import { loadAchieved, onFound, past, tell, untold } from './achieved.ts';
import { ModeSign, NewTag } from './modesign.tsx';
import type { SignId } from './art/modesigns.ts';
import { Sprite, mix } from './art/Pixel.tsx';
import { PALETTE } from './art/data.ts';
import type { Grid } from './art/data.ts';
import { SIGNS } from './art/signs.ts';
import { say } from './art/theme.ts';
import { PageHead } from './pagehead.tsx';
import { play } from './fx/audio.ts';
import { howOf, notMet } from './honourwords.ts';
import { choose, ready, useKeys } from './keys.ts';
import { rectOf } from './rect.ts';
import { TipItem } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';
import { TICK } from './menuicons.ts';
import { loadProgress } from './story.ts';
import './achievements.css';
import './stats.css';

const Sign = ({ rows, faded }: { rows: Grid; faded?: boolean }) => <Sprite rows={rows} className="sign" {...(faded ? { palette: FADED } : {})} />;
/** Not yours yet: the sign as if pressed into the parchment. */
const FADED = Object.fromEntries(Object.entries(PALETTE).map(([k, hex]) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return [k, mix('#9c8456', '#eddcb0', (0.3 * r + 0.6 * g + 0.1 * b) / 255)];
}));

const SIGN_OF: Record<Where, SignId> = { story: 'story', free: 'round', road: 'road', daily: 'daily', weekly: 'weekly', online: 'online', sealed: 'extreme' };
/** Where it can be had (D-208), and what the table has to be like. One that is still a secret doesn't say. */
function whereOf(x: Achievement, hidden: boolean): { tip: RuleTip; words: string } {
  const say = (title: string, words: string) => ({ tip: { title, points: [], more: <p>{words}</p> }, words });
  if (hidden) return say('Where?', 'That is a part of the secret.');
  if (!x.where.length) return say('Where?', 'In no game. It was hidden on a page.');
  return {
    tip: { title: 'Where', points: [], more: <><ul className="where">{x.where.map((w) => <li key={w}><ModeSign id={SIGN_OF[w]} />{WHERE[w]}</li>)}</ul>{x.when && <p>{x.when}</p>}</> },
    words: `Where: ${x.where.map((w) => WHERE[w]).join(', ')}. ${x.when ?? ''}`,
  };
}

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
  const list = useRef<HTMLUListElement>(null);
  const inside = () => !!list.current?.contains(document.activeElement);
  /** Left and right turn the page, but among the achievements they lead from one to the next (App.tsx), as up and down do. */
  const beside = (way: 1 | -1) => (): void | false => {
    if (inside()) return false;
    const to = IDS[(IDS.indexOf(group) + way + IDS.length) % IDS.length]!;
    turn(to);
    tabs.current?.querySelector<HTMLElement>(`#honours-${to}`)?.focus({ preventScroll: true });
  };
  /** The first arrow chooses what is in sight, not what is at the top. */
  const into = (): void | false => {
    const at = document.activeElement;
    if (at instanceof HTMLElement && at !== document.body && ready(at) && at.closest('.achievements')) return false;
    choose([...list.current!.querySelectorAll<HTMLElement>('[data-choose]')].find((li) => rectOf(li).top > 70));
  };
  useKeys({ Escape: onBack, ArrowRight: beside(1), ArrowLeft: beside(-1), ArrowDown: into, ArrowUp: into });
  const sum = <p className="have"><b>{have.size} of {HONOURS.length}</b><span className="stats-bar" aria-hidden="true"><span style={{ width: `${(have.size / HONOURS.length) * 100}%` }} /></span></p>;
  return (
    <div className="setup setup-wide roomy achievements">
      <PageHead title="Achievements" onBack={onBack}>{sum}</PageHead>
      {/* On a narrow screen it stands below the head, which then keeps to one line. */}
      {sum}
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
      <ul id="honours" ref={list} role="tabpanel" aria-labelledby={`honours-${group}`}>
        {HONOURS.filter((x) => x.group === group).map((x) => {
          const yours = have.has(x.id);
          const stranger = yours ? null : notMet(x, met);
          const hidden = isHidden(x, mine) || !!stranger;
          const way = yours ? null : wayTo(x.id, mine, before);
          const where = whereOf(x, hidden && !stranger);
          return (
            <TipItem key={x.id} className={yours ? 'yours' : ''} data-id={x.id} tips={[where.tip]} unseen={where.words}>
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
            </TipItem>
          );
        })}
      </ul>
    </div>
  );
}
