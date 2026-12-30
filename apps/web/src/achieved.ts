// The achievements on this device (D-131). Which there are, and what proves one, is decided in the engine (achievements.ts);
// here they are kept, next to what the statistics, the story and the daily deal have saved. On the screen: achievements.tsx.
import { EXTRA_MODES, achieved, catchUp, find, readAchieved, witness } from '@wizard/game-engine';
import type { Achieved, AchievementId, FoundId, Past, Seen } from '@wizard/game-engine';
import { mostInARun, walked } from './road.ts';
import { dailyStreak, load as loadDays } from './dailysaves.ts';
import { asWritten, withRest } from './newer.ts';
import { storage } from './platform.ts';
import { loadStats } from './stats.ts';
import { loadProgress } from './story.ts';

const KEY = 'jg-achievements';

export const past = (): Past => ({ stats: loadStats(), story: loadProgress(), streak: dailyStreak(), days: Object.values(loadDays()).flatMap((d) => d.result ?? []), run: mostInARun(), walked: walked() });

/** Read again before every change, because another tab may have added something. It is a set, so nothing can count twice. */
export function update(change: (a: Achieved) => Achieved): Achieved {
  const before = readAchieved(storage.get(KEY));
  const after = change(before);
  if (after === before) return after;
  const there = asWritten(KEY);
  const newer = (Array.isArray(there['modes']) ? there['modes'] : []).filter((m) => typeof m === 'string' && !Object.hasOwn(EXTRA_MODES, m));
  storage.set(KEY, JSON.stringify(withRest(there, { ...after, modes: [...after.modes, ...newer] })));
  return after;
}
/** A game that ended without you at the table (online): the same look at it, and nothing is said. */
export const lookBack = (seen: Seen): void => void update((a) => witness(a, seen, past()));
/** An easter egg was found (D-195), and whoever found it is told right there. True the first time. */
export function found(id: FoundId): boolean {
  let first = false;
  update((a) => { const b = find(a, id); first = b !== a; return b; });
  if (first) { untold(); tell([id]); for (const f of looking) f(); }
  return first;
}
const looking = new Set<() => void>();
/** The page of the achievements shows it at once. */
export const onFound = (f: () => void): (() => void) => { looking.add(f); return () => looking.delete(f); };
/** With what older saves prove. */
export const loadAchieved = (p: Past = past()): Achieved => update((a) => catchUp(a, p));

/** Those you have been told of, with the results of a game or on their page. A game that you left tells you nothing (#36). */
const TOLD = 'jg-told';
export function untold(): AchievementId[] {
  const mine = yourAchievements();
  const text = storage.get(TOLD);
  if (text === null) return tell(mine), [];
  let told: unknown = null;
  try { told = JSON.parse(text); } catch { /* damaged: all of them are known */ }
  if (!Array.isArray(told)) return tell(mine), [];
  return mine.filter((id) => !told.includes(id));
}
export function tell(ids: readonly AchievementId[] = yourAchievements()): void {
  let told: unknown = [];
  try { told = JSON.parse(storage.get(TOLD) ?? '[]'); } catch { /* damaged */ }
  storage.set(TOLD, JSON.stringify([...new Set([...(Array.isArray(told) ? told : []), ...ids])]));
}

/** Which achievements this player has, for whatever they may open ("nine", "week" …; the list: ACHIEVEMENTS in the engine). */
export const yourAchievements = (): AchievementId[] => achieved(loadAchieved());
