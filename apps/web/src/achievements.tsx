// The achievements on the screen (D-131): what a game brought, with its results, and the list on the statistics page. What
// they are and when you get one: achievements.ts in the engine; where they are kept: achieved.ts.
import { useLayoutEffect, useRef, useState } from 'react';
import { ACHIEVEMENTS, achieved, gameOf, isHidden, wayTo, witness } from '@wizard/game-engine';
import type { Achievement, AchievementId, BossId, ExtremeView, PlayerView, Seen } from '@wizard/game-engine';
import { loadAchieved, past, update } from './achieved.ts';
import { Sprite, mix } from './art/Pixel.tsx';
import { PALETTE } from './art/data.ts';
import type { Grid } from './art/data.ts';
import { SIGNS } from './art/signs.ts';
import { say } from './art/theme.ts';
import { beatenBosses, coversFor } from './coverlist.ts';
import type { Cover } from './coverlist.ts';
import { loadProgress } from './story.ts';
import './achievements.css';

// What was proven before is written down once, before the first table: so it is never taken for something a game brought.
loadAchieved();

/** What the table needs besides the view, to know whose game it is. Without it (lessons, a daily deal played again) nothing counts. */
export type GameRecord = Omit<Seen, 'view'>;

/** What a game has brought: achievements, and the card backs and tablecloths that came with them or with a boss (D-133). */
export type News = { ids: readonly AchievementId[]; covers: readonly Cover[] };
const NONE: News = { ids: [], covers: [] };

/** Looks at the table after every trick and round, and at the end. Returns what this game has brought, once it is over. */
export function useAchievements(record: GameRecord | null | undefined, view: PlayerView | ExtremeView): News {
  const [news, setNews] = useState(NONE);
  /** Beaten before this battle: the story writes this one down as soon as it is over. */
  const before = useRef<{ id: string; bosses: ReadonlySet<BossId> }>(undefined);
  const over = view.phase === 'gameOver';
  const trick = view.lastTrick?.cards.map((c) => c.card.id).join() ?? '';
  useLayoutEffect(() => {
    const now = record ? update((a) => witness(a, { ...record, view }, past())) : null;
    if (record && before.current?.id !== record.id) before.current = { id: record.id, bosses: beatenBosses(loadProgress()) };
    if (!now || !record || !over) return setNews(NONE);
    const ids = achieved(now, gameOf({ id: record.id, view }));
    const boss = record.battle?.stars && !record.battle.run && !before.current!.bosses.has(record.battle.boss) ? [record.battle.boss] : [];
    setNews({ ids, covers: coversFor(new Set(ids), new Set(boss)) });
  }, [record?.id, view.you, view.phase, view.round, trick, view.history.length, record?.botRounds?.length, record?.battle?.stars, record?.daily?.streak?.now]); // eslint-disable-line react-hooks/exhaustive-deps
  return news;
}

const all: readonly Achievement[] = ACHIEVEMENTS;
const byId = (id: AchievementId) => all.find((x) => x.id === id)!;
const Sign = ({ rows, faded }: { rows: Grid; faded?: boolean }) => <Sprite rows={rows} className="sign" {...(faded ? { palette: FADED } : {})} />;
/** Not yours yet: the sign as if pressed into the parchment. */
const FADED = Object.fromEntries(Object.entries(PALETTE).map(([k, hex]) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return [k, mix('#9c8456', '#eddcb0', (0.3 * r + 0.6 * g + 0.1 * b) / 255)];
}));

/** Room for this many beside the results; the rest is on the statistics page. */
const SHOWN = 3;
/** After a game, with its results: quiet, and only if there is something new. */
export function NewAchievements({ ids, covers }: News) {
  if (!ids.length && !covers.length) return null;
  const more = ids.length - SHOWN;
  const title = ids.length > 1 ? 'New achievements' : ids.length ? 'New achievement' : 'New under Theme';
  return (
    <section className="new-achievements" aria-label={title}>
      {ids.length > 0 && <h3>{title}</h3>}
      {ids.length > 0 && <ul>
        {ids.slice(0, SHOWN).map(byId).map((x) => (
          <li key={x.id}><Sign rows={SIGNS[x.id]} /><span><b>{x.name}</b><span className="sr-only">. </span><small>{say(x.how)}</small></span></li>
        ))}
      </ul>}
      {more > 0 && <p className="muted small">and {more} more, on the page <i>Statistics</i></p>}
      {covers.length > 0 && <p className="small new-covers">New under <i>Theme</i>: {covers.map((c, i) => <span key={c.id}>{i > 0 && ', '}{c.kind === 'back' ? 'card back' : 'tablecloth'} <b>“{c.name}”</b></span>)}</p>}
    </section>
  );
}

/** The same for a screen reader (narrator.tsx). */
export function newsWords({ ids, covers }: News): string {
  return [
    ids.length ? `New ${ids.length > 1 ? 'achievements' : 'achievement'}: ${ids.map((id) => byId(id).name).join(', ')}.` : '',
    covers.length ? `New under Theme: ${covers.map((c) => c.name).join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}

const TICK: Grid = ['.......KK', '......KGK', 'KK...KGK.', 'KGK.KGK..', '.KGKGK...', '..KGK....', '...K.....'];

/** On the statistics page: all of them, yours and those still to come. */
export function AchievementList() {
  const [[mine, before]] = useState(() => { const p = past(); return [loadAchieved(p), p] as const; });
  const have = new Set(achieved(mine));
  return (
    <section className="achievements" aria-labelledby="achievements">
      <h2 id="achievements">Achievements <span className="muted">{have.size} of {all.length}</span></h2>
      <ul>
        {all.map((x) => {
          const yours = have.has(x.id);
          const hidden = isHidden(x, mine);
          const way = yours ? null : wayTo(x.id, mine, before);
          return (
            <li key={x.id} className={yours ? 'yours' : ''} data-id={x.id}>
              <Sign rows={SIGNS[hidden ? 'hidden' : x.id]} faded={!yours} />
              <div>
                <h3>{hidden ? 'Still a secret' : x.name}{yours && <Sprite rows={TICK} className="tick" label="yours" />}</h3>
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
    </section>
  );
}
