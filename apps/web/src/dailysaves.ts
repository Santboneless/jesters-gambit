// Where the days of the daily deal are kept (D-109), the weeks of the weekly challenge (D-137), and how many days in a row
// were played (D-130). Without anything for the
// screen, so that any page can ask.
import { dayToPlay, localDay, readDays } from './daily.ts';
import type { SavedDays } from './daily.ts';
import { storage } from './platform.ts';
import { readPlayed, streakOn, withDays } from './streak.ts';
import type { Played, Streak } from './streak.ts';

/** Under a new name since the days have four rounds (D-122): what was saved of a longer game fits no deal any more. */
const KEY = 'jg-daily-4';
const OLD_KEY = 'jg-daily';
/** All days ever played: the list above forgets the old ones. */
const PLAYED = 'jg-daily-played';
/** The weeks of the weekly challenge, each under its Monday, written like the days. */
const WEEKS = 'jg-weekly';

export const today = () => localDay(new Date());
export const load = (): SavedDays => readDays(storage.get(KEY));
/** The days that were played, with those that only the list of games knows (saved before there was a streak, or by another window). */
export const loadPlayed = (): Played => withDays(readPlayed(storage.get(PLAYED)), load());

export const loadWeeks = (): SavedDays => readDays(storage.get(WEEKS));
export const saveWeeks = (weeks: SavedDays): void => { storage.set(WEEKS, JSON.stringify(weeks)); };

export function save(days: SavedDays): void {
  // First the days played: the list of games may be about to forget its oldest one.
  const played = JSON.stringify(withDays(loadPlayed(), days));
  if (played !== (storage.get(PLAYED) ?? '{}')) storage.set(PLAYED, played);
  storage.set(KEY, JSON.stringify(days));
}

// The games of nine rounds can't be opened any more, but their days were played.
const old = storage.get(OLD_KEY);
if (old !== null) {
  storage.set(PLAYED, JSON.stringify(withDays(loadPlayed(), readDays(old))));
  if (storage.keeps(PLAYED)) storage.remove(OLD_KEY); // where nothing more fits, the days are only here
}

/** Days in a row with the daily deal, as of now, and the longest streak. For the solo page, and for whoever else wants to know. */
export function dailyStreak(): Streak {
  return streakOn(loadPlayed(), dayToPlay(load(), today()));
}
