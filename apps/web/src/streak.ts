// Days in a row with the daily deal (D-130). Everything here is pure (test/streak.test.ts); dailysaves.ts keeps it.
//
// What is kept is not a counter but which days were played, as stretches without a gap: {"2026-12-24": 3} is Christmas Eve
// and the two days after it. A day is in there or it isn't, so a second game, a second window or a clock set back can't
// count anything twice, and two lists can always be put together. A day is the date of the deal, not of its last card: a
// game that goes on over midnight counts for the day it was begun.
import type { SavedDays } from './daily.ts';

/** First day of a stretch → how many days it has. */
export type Played = Readonly<Record<string, number>>;
/** `now`: days in a row up to today. As long as today's deal can still be played, up to yesterday. `best`: the most there ever were. */
export type Streak = { now: number; best: number };

const DAY_MS = 86_400_000;
/** Longer than anybody plays: such a number was damaged. */
const MOST = 40_000;
/** Days as numbers, counted in UTC, where every day has 24 hours. NaN for a date that doesn't exist. */
function numberOf(day: string): number {
  const n = Date.parse(`${day}T00:00:00Z`) / DAY_MS;
  return Number.isInteger(n) && dayOf(n) === day ? n : NaN;
}
const dayOf = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

type Stretch = [first: number, length: number];
const stretches = (played: Played): Stretch[] => Object.entries(played).map(([day, length]) => [numberOf(day), length]);

/** Puts stretches in order, and those that touch or overlap together. */
function joined(all: Stretch[]): Played {
  const list: Stretch[] = [];
  for (const [first, length] of all.filter(([n]) => !Number.isNaN(n)).sort((a, b) => a[0] - b[0])) {
    const last = list.at(-1);
    if (last && first <= last[0] + last[1]) last[1] = Math.max(last[1], first + length - last[0]);
    else list.push([first, length]);
  }
  return Object.fromEntries(list.map(([first, length]) => [dayOf(first), length]));
}

/** Reads what was kept, leaving out what is damaged. */
export function readPlayed(raw: string | null): Played {
  let all: unknown;
  try { all = JSON.parse(raw ?? '{}'); } catch { return {}; }
  if (typeof all !== 'object' || all === null || Array.isArray(all)) return {};
  return joined(Object.entries(all).filter((e): e is [string, number] => Number.isInteger(e[1]) && e[1] > 0 && e[1] <= MOST).map(([day, length]) => [numberOf(day), length]));
}

/** With every one of these saved days that has a result. */
export function withDays(played: Played, days: SavedDays): Played {
  return joined([...stretches(played), ...Object.keys(days).filter((day) => days[day]!.result).map((day): Stretch => [numberOf(day), 1])]);
}

/** `day`: the deal that is up (dayToPlay), or the one that was just played. */
export function streakOn(played: Played, day: string): Streak {
  const today = numberOf(day);
  const all = stretches(played);
  const upTo = (n: number) => {
    const s = all.find(([first, length]) => first <= n && n < first + length);
    return s ? n - s[0] + 1 : 0;
  };
  return { now: upTo(today) || upTo(today - 1), best: Math.max(0, ...all.map(([, length]) => length)) };
}

// ---- words ------------------------------------------------------------------------------------
/** "3 days in a row"; one day is no row yet. */
export const inARow = (s: Streak): string => (s.now > 1 ? `${s.now} days in a row` : '');
/** "Longest streak: 5 days."; nothing before there is anything to tell. */
export const longestText = (s: Streak): string => (s.best < 2 ? '' : s.best === s.now ? 'Your longest streak so far.' : `Longest streak: ${s.best} days.`);
/** Both: "3 days in a row. Longest streak: 5 days." */
export const streakText = (s: Streak): string => [inARow(s) && `${inARow(s)}.`, longestText(s)].filter(Boolean).join(' ');
