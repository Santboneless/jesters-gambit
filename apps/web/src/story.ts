// How far the story is (story mode, boss.tsx): which bosses are beaten and open, kept in this browser, and the card of each.
// Apart from the screens, because the solo page shows it too and must not load the whole mode for that (D-107).
import { BOSSES, DIFFICULTIES } from '@wizard/game-engine';
import type { Boss, BossId, Card, Difficulty } from '@wizard/game-engine';
import { asWritten, bag, withRest } from './newer.ts';
import { storage } from './platform.ts';

/** After this many lost battles against a boss the next one opens anyway: nobody gets stuck. */
export const OPEN_AFTER_LOSSES = 3;

type Record_ = { stars: Partial<Record<Difficulty, number>>; losses: number };
export type Progress = Partial<Record<BossId, Record_>>;
const KEY = 'jg-bosses';
/** The nine of the list. The Sorcerer comes when they are all beaten. */
export const NINE = BOSSES.filter((b) => !b.secret);

const count = (v: unknown, most: number) => Math.min(most, Math.max(0, Math.floor(Number(v)) || 0));
export function loadProgress(): Progress {
  const p: Progress = {};
  try {
    const raw = JSON.parse(storage.get(KEY) ?? '{}') as Record<string, { stars?: unknown; losses?: unknown }> | null;
    for (const b of BOSSES) {
      const r = raw?.[b.id];
      if (!r) continue;
      const stars: Record_['stars'] = {};
      // Before the difficulties there was one number of stars: that was today's medium.
      if (typeof r.stars === 'number') stars.medium = count(r.stars, 3);
      else for (const d of DIFFICULTIES) stars[d] = count((r.stars as Record<string, unknown> | null)?.[d], 3);
      p[b.id] = { stars, losses: count(r.losses, 1e6) };
    }
  } catch { /* unreadable: start afresh */ }
  return p;
}
/** A battle is over: written down on top of what is there now, because another window may have fought in the meantime. */
export function record(id: BossId, level: Difficulty, stars: number): Progress {
  const p = loadProgress();
  const was = p[id] ?? { stars: {}, losses: 0 };
  const next = { ...p, [id]: { stars: { ...was.stars, [level]: Math.max(was.stars[level] ?? 0, stars) }, losses: was.losses + (stars ? 0 : 1) } };
  const there = asWritten(KEY);
  const whole = Object.entries(next).map(([boss, r]) => { const was = bag(there[boss]); return [boss, withRest(was, { ...r, stars: withRest(was['stars'], r.stars) })]; });
  storage.set(KEY, JSON.stringify(withRest(there, Object.fromEntries(whole) as object)));
  return next;
}
/** Beaten at any difficulty. */
export const isBeaten = (p: Progress, b: Boss) => Object.values(p[b.id]?.stars ?? {}).some((n) => n > 0);
export const allBeaten = (p: Progress) => NINE.every((b) => isBeaten(p, b));
export function isOpen(p: Progress, b: Boss): boolean {
  if (b.secret) return allBeaten(p);
  const before = NINE[NINE.findIndex((x) => x.id === b.id) - 1];
  return !before || isBeaten(p, before) || (p[before.id]?.losses ?? 0) >= OPEN_AFTER_LOSSES;
}

/** For the solo page: how far the story is, who comes next, and three faces for the picture. */
export function storySoFar(): { beaten: number; total: number; next: Boss | null; faces: Boss[]; secret: boolean } {
  const p = loadProgress();
  const list = allBeaten(p) ? BOSSES : NINE;
  // The first boss still to beat that is open; the picture shows it between its neighbours.
  const i = list.findIndex((b) => !isBeaten(p, b) && isOpen(p, b));
  const mid = Math.min(NINE.length - 2, Math.max(1, i < 0 ? NINE.length - 2 : i));
  return { beaten: list.filter((b) => isBeaten(p, b)).length, total: list.length, next: list[i]?.secret ? null : (list[i] ?? null), faces: NINE.slice(mid - 1, mid + 2), secret: !!list[i]?.secret };
}

const SUIT_OF: Partial<Record<BossId, 'hearts' | 'diamonds' | 'clubs' | 'spades'>> = {
  goblin: 'clubs', witch: 'clubs', crusader: 'diamonds', basilisk: 'clubs', hydra: 'spades', sphinx: 'diamonds', dragon: 'hearts', lich: 'spades',
  queen: 'hearts', golem: 'diamonds', kraken: 'spades', giant: 'clubs', siren: 'hearts', demon: 'hearts', king: 'diamonds',
};
export function bossCard(boss: Boss): Card {
  if (typeof boss.card !== 'number') return { id: `boss-${boss.id}`, kind: boss.card };
  return { id: `boss-${boss.id}`, kind: 'number', suit: SUIT_OF[boss.id] ?? 'hearts', rank: boss.card };
}
