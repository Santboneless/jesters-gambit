// How far the story is (story mode, boss.tsx): which bosses are beaten, passed by and open, kept in this browser, what helps
// somebody who is stuck (D-198), and the card of each boss.
// Apart from the screens, because the solo page shows it too and must not load the whole mode for that (D-107).
import { BOSSES, DIFFICULTIES } from '@wizard/game-engine';
import type { Boss, BossId, Card, Difficulty } from '@wizard/game-engine';
import { asWritten, bag, withRest } from './newer.ts';
import { storage } from './platform.ts';

type Record_ = {
  stars: Partial<Record<Difficulty, number>>;
  /** All lost battles, and those lost one after the other since the last win. */
  losses: number;
  row: number;
  /** The difficulties at which a battle against it was fought to its end. */
  tried: Difficulty[];
  /** Passed by without having beaten it (D-198). */
  passed?: true;
  /** How it stood when the way became a longer one (D-196), if that had opened the one behind it in the old order: beaten, or lost to three times. */
  before?: 'beaten' | 'lost';
};
export type Progress = Partial<Record<BossId, Record_>>;
const KEY = 'jg-bosses';
/** Everybody along the way. The Sorcerer comes when they are all beaten. */
export const WAY = BOSSES.filter((b) => !b.secret);
/** The way as it was until 30 December 2026, and after how many lost battles the next boss opened by itself. */
const OLD_WAY: readonly BossId[] = ['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon', 'lich', 'jester'];
const OLD_LOSSES = 3;
/** After so many lost battles in a row there is a way out, and after every one that follows. */
export const STUCK = 5;

const count = (v: unknown, most: number) => Math.min(most, Math.max(0, Math.floor(Number(v)) || 0));
const none = (): Record_ => ({ stars: {}, losses: 0, row: 0, tried: [] });
const won = (r: Record_ | undefined) => Object.values(r?.stars ?? {}).some((n) => n > 0);
export function loadProgress(): Progress {
  const p: Progress = {};
  try {
    const raw = JSON.parse(storage.get(KEY) ?? '{}') as Record<string, Partial<Record<keyof Record_, unknown>>> | null;
    for (const b of BOSSES) {
      const r = raw?.[b.id];
      if (!r) continue;
      const stars: Record_['stars'] = {};
      // Before the difficulties there was one number of stars: that was today's medium.
      if (typeof r.stars === 'number') stars.medium = count(r.stars, 3);
      else for (const d of DIFFICULTIES) stars[d] = count((r.stars as Record<string, unknown> | null)?.[d], 3);
      const tried = Array.isArray(r.tried) ? (r.tried as unknown[]) : [];
      p[b.id] = {
        stars, losses: count(r.losses, 1e6), row: count(r.row, 1e6), tried: DIFFICULTIES.filter((d) => stars[d] || tried.includes(d)),
        ...(r.passed === true ? { passed: true } : {}),
      };
      // A save from before counts no losses in a row.
      const then = r.row !== undefined ? r.before : !OLD_WAY.includes(b.id) ? null : won(p[b.id]) ? 'beaten' : p[b.id]!.losses >= OLD_LOSSES ? 'lost' : null;
      if (then === 'beaten' || then === 'lost') p[b.id]!.before = then;
    }
  } catch { /* unreadable: start afresh */ }
  return p;
}
/** Changes one of them, on top of what is there now, because another window may have fought in the meantime. */
function change(id: BossId, how: (was: Record_) => Record_): Progress {
  const p = loadProgress();
  const next = { ...p, [id]: how(p[id] ?? none()) };
  const there = asWritten(KEY);
  const whole = Object.entries(next).map(([boss, r]) => { const was = bag(there[boss]); return [boss, withRest(was, { ...r, stars: withRest(was['stars'], r.stars), tried: [...new Set([...(Array.isArray(was['tried']) ? was['tried'] as unknown[] : []), ...r.tried])] })]; });
  storage.set(KEY, JSON.stringify(withRest(there, Object.fromEntries(whole) as object)));
  return next;
}
/** A battle is over. */
export const record = (id: BossId, level: Difficulty, stars: number): Progress => change(id, (was) => ({
  ...was,
  stars: { ...was.stars, [level]: Math.max(was.stars[level] ?? 0, stars) },
  losses: was.losses + (stars ? 0 : 1), row: stars ? 0 : was.row + 1,
  tried: DIFFICULTIES.filter((d) => d === level || was.tried.includes(d)),
}));
/** On to the next one, without having beaten this one. */
export const passBy = (id: BossId): Progress => change(id, (was) => ({ ...was, passed: true }));

/** Beaten at any difficulty. */
export const isBeaten = (p: Progress, b: Boss) => won(p[b.id]);
/** Passed by, and not beaten since. */
export const isPassed = (p: Progress, b: Boss) => !!p[b.id]?.passed && !isBeaten(p, b);
export const allBeaten = (p: Progress) => WAY.every((b) => isBeaten(p, b));
/** Somebody is open when the one before is beaten or passed by. Whoever was further once finds everything open up to there, also those who came to the way later. */
export function isOpen(p: Progress, b: Boss): boolean {
  // What was open before the way was a longer one stays open: he, too, for those who had beaten the nine.
  if (b.secret) return allBeaten(p) || OLD_WAY.every((id) => p[id]?.before === 'beaten') || isBeaten(p, b);
  const behind = OLD_WAY.map((id, i) => (p[id]?.before ? WAY.findIndex((x) => x.id === OLD_WAY[i + 1]) : 0));
  const far = Math.max(...behind, ...WAY.map((x, i) => (isBeaten(p, x) || p[x.id]?.passed ? i + 1 : 0)));
  return WAY.findIndex((x) => x.id === b.id) <= far;
}
/** Whom the pages know of: the last one only when he has come. */
export const listed = (p: Progress): readonly Boss[] => (BOSSES.every((b) => !b.secret || isOpen(p, b)) ? BOSSES : WAY);
/** Where the way goes on: the first one that is open and neither beaten nor passed by, then those passed by, and in the end the one who comes last. `after`: rather the first one behind this boss. */
export function nextStop(p: Progress, after?: Boss): Boss | null {
  const left = BOSSES.filter((b) => isOpen(p, b) && !isBeaten(p, b));
  const ahead = left.filter((b) => !isPassed(p, b));
  const from = after ? BOSSES.findIndex((b) => b.id === after.id) : -1;
  return ahead.find((b) => BOSSES.indexOf(b) > from) ?? ahead[0] ?? left[0] ?? null;
}

export type Help = { easier: Difficulty } | { on: Boss };
/**
 * For somebody who has just lost for the fifth time in a row, or more (D-198): the next lower difficulty, if this boss was never
 * fought on any lower one; on Easy, the way on. Nobody comes after the last one on the way before all are beaten.
 */
export function helpFor(p: Progress, boss: Boss, level: Difficulty): Help | null {
  const r = p[boss.id];
  if (!r || r.row < STUCK) return null;
  const lower = DIFFICULTIES.slice(0, DIFFICULTIES.indexOf(level));
  if (lower.length) return lower.some((d) => r.tried.includes(d)) ? null : { easier: lower.at(-1)! };
  const on = isBeaten(p, boss) ? undefined : WAY[WAY.findIndex((b) => b.id === boss.id) + 1];
  return boss.secret || !on ? null : { on };
}

/** For the solo page: how far the story is, who comes next, and three faces for the picture. */
export function storySoFar(): { beaten: number; total: number; next: Boss | null; faces: Boss[]; secret: boolean } {
  const p = loadProgress();
  const list = listed(p);
  // The next one, and the picture shows it between its neighbours.
  const next = nextStop(p);
  const i = next ? WAY.findIndex((b) => b.id === next.id) : -1;
  const mid = Math.min(WAY.length - 2, Math.max(1, i < 0 ? WAY.length - 2 : i));
  return { beaten: list.filter((b) => isBeaten(p, b)).length, total: list.length, next: next?.secret ? null : next, faces: WAY.slice(mid - 1, mid + 2), secret: !!next?.secret };
}

const SUIT_OF: Partial<Record<BossId, 'hearts' | 'diamonds' | 'clubs' | 'spades'>> = {
  goblin: 'clubs', witch: 'clubs', crusader: 'diamonds', basilisk: 'clubs', hydra: 'spades', sphinx: 'diamonds', dragon: 'hearts', lich: 'spades',
  queen: 'hearts', golem: 'diamonds', kraken: 'spades', giant: 'clubs', siren: 'hearts', demon: 'hearts', king: 'diamonds',
};
export function bossCard(boss: Boss): Card {
  if (typeof boss.card !== 'number') return { id: `boss-${boss.id}`, kind: boss.card };
  return { id: `boss-${boss.id}`, kind: 'number', suit: SUIT_OF[boss.id] ?? 'hearts', rank: boss.card };
}
