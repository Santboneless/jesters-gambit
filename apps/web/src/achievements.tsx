// The achievements on the screen (D-131): what a game brought, with its results. The list of all of them is a page of its own
// (achievementspage.tsx). What they are and when you get one: achievements.ts in the engine; where they are kept: achieved.ts.
import { useLayoutEffect, useRef, useState } from 'react';
import { HONOURS, achieved, gameOf, witness } from '@wizard/game-engine';
import type { AchievementId, BossId, ExtremeView, PlayerView, Seen } from '@wizard/game-engine';
import { loadAchieved, past, tell, untold, update } from './achieved.ts';
import { Sprite } from './art/Pixel.tsx';
import { SIGNS } from './art/signs.ts';
import { beatenBosses, coversFor } from './coverlist.ts';
import type { Cover } from './coverlist.ts';
import { howOf } from './honourwords.ts';
import { loadProgress } from './story.ts';
import './achievements.css';

// What was proven before is written down once, before the first table: so it is never taken for something a game brought.
loadAchieved();
untold();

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
    const game = gameOf({ id: record.id, view });
    const ids = achieved(now, game);
    if (ids.length) tell(ids);
    const boss = record.battle?.stars && !record.battle.run && !before.current!.bosses.has(record.battle.boss) ? [record.battle.boss] : [];
    // Two ways can lead to the same one (D-196): it is new only once.
    const had = coversFor(new Set(Object.keys(now.have).filter((id) => now.have[id] !== game)), before.current!.bosses);
    setNews({ ids, covers: coversFor(new Set(ids), new Set(boss)).filter((c) => !had.includes(c)) });
  }, [record?.id, view.you, view.phase, view.round, trick, view.history.length, record?.botRounds?.length, record?.battle?.stars]); // eslint-disable-line react-hooks/exhaustive-deps
  return news;
}

const byId = (id: AchievementId) => HONOURS.find((x) => x.id === id)!;
/** Room for this many beside the results; the rest is on the page of the achievements. */
const SHOWN = 3;
/** After a game, with its results: quiet, and only if there is something new. */
export function NewAchievements({ ids, covers }: News) {
  if (!ids.length && !covers.length) return null;
  const more = ids.length - SHOWN;
  const title = ids.length > 1 ? 'New achievements' : ids.length ? 'New achievement' : 'New in Settings';
  return (
    <section className="new-achievements" aria-label={title}>
      {ids.length > 0 && <h3>{title}</h3>}
      {ids.length > 0 && <ul>
        {ids.slice(0, SHOWN).map(byId).map((x) => (
          <li key={x.id}><Sprite rows={SIGNS[x.id]} className="sign" /><span><b>{x.name}</b><span className="sr-only">. </span><small>{howOf(x)}</small></span></li>
        ))}
      </ul>}
      {more > 0 && <p className="muted small">and {more} more, on the page <i>Achievements</i></p>}
      {covers.length > 0 && <p className="small new-covers">New in <i>Settings</i>: {covers.map((c, i) => <span key={c.id}>{i > 0 && ', '}{c.kind === 'back' ? 'card back' : 'tablecloth'} <b>“{c.name}”</b></span>)}</p>}
    </section>
  );
}

/** The same for a screen reader (narrator.tsx). */
export function newsWords({ ids, covers }: News): string {
  return [
    ids.length ? `New ${ids.length > 1 ? 'achievements' : 'achievement'}: ${ids.map((id) => byId(id).name).join(', ')}.` : '',
    covers.length ? `New in Settings: ${covers.map((c) => c.name).join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}
