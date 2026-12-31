// How far the story is (story mode, boss.tsx): which bosses are beaten, passed by and open, kept in this browser, what helps
// somebody who is stuck (D-198), the story that was there before it was written anew (D-206), and the card of each boss.
// Apart from the screens, because the solo page shows it too and must not load the whole mode for that (D-107).
import './art/bossart.ts';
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
};
export type Progress = Partial<Record<BossId, Record_>>;
/** Where it is kept: how far the story is, what has been told of it (tales.ts), and that the last one has made his entrance. The battle that waits: savekinds.ts. */
const KEY = 'jg-story';
export const TALE_KEY = 'jg-story-tale';
export const LAST_KEY = 'jg-story-last';
/** Everybody along the way. The Sorcerer comes when they are all beaten. */
export const WAY = BOSSES.filter((b) => !b.secret);
/** After so many lost battles in a row there is a way out, and after every one that follows. */
export const STUCK = 5;

const count = (v: unknown, most: number) => Math.min(most, Math.max(0, Math.floor(Number(v)) || 0));
const none = (): Record_ => ({ stars: {}, losses: 0, row: 0, tried: [] });
const won = (r: Record_ | undefined) => Object.values(r?.stars ?? {}).some((n) => n > 0);
function read(key: string): Progress {
  const p: Progress = {};
  const raw = asWritten(key);
  for (const b of BOSSES) {
    if (!raw[b.id]) continue;
    const r = bag(raw[b.id]);
    const stars: Record_['stars'] = {};
    // In the old story, before the difficulties, there was one number of stars: that was today's medium.
    if (typeof r['stars'] === 'number') stars.medium = count(r['stars'], 3);
    else for (const d of DIFFICULTIES) stars[d] = count(bag(r['stars'])[d], 3);
    const tried = Array.isArray(r['tried']) ? (r['tried'] as unknown[]) : [];
    p[b.id] = {
      stars, losses: count(r['losses'], 1e6), row: count(r['row'], 1e6), tried: DIFFICULTIES.filter((d) => stars[d] || tried.includes(d)),
      ...(r['passed'] === true ? { passed: true } : {}),
    };
  }
  return p;
}
export const loadProgress = (): Progress => read(KEY);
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
/** Somebody is open when the one before is beaten or passed by. Whoever was further once finds everything open up to there. */
export function isOpen(p: Progress, b: Boss): boolean {
  if (b.secret) return allBeaten(p) || isBeaten(p, b);
  const far = Math.max(0, ...WAY.map((x, i) => (isBeaten(p, x) || p[x.id]?.passed ? i + 1 : 0)));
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

// ---- the story begins anew for everybody (D-206) ------------------------------------------------
// On 31 December 2026 the story had changed so much that it began again. It is kept under new names since, so nothing that an old
// window or an old file still brings can come back into it. Of the old one there is left what it had opened (card backs and the
// like), and that there was one. The Road, the statistics and the achievements know nothing of this.
/** That it has begun anew here, and the bosses that were beaten before that: only there if somebody had played. */
const ANEW = 'jg-story-anew';
const OLD = 'jg-story-old';
const OLD_KEYS = ['jg-bosses', 'jg-tale', 'jg-battle', 'jg-wizard-seen', 'jg-boss-met'] as const;
/** Before it begins anew, the old progress: once, for the achievements that it proves (achieved.ts). Null: that is behind us. */
export const oldProgress = (): Progress | null => (storage.get(ANEW) ? null : read(OLD_KEYS[0]));
/** Once in every browser. */
export function beginAnew(): void {
  const was = oldProgress();
  if (!was) return;
  if (Object.keys(was).length > 0 || storage.get('jg-battle')) storage.set(OLD, JSON.stringify({ beaten: BOSSES.filter((b) => isBeaten(was, b)).map((b) => b.id) }));
  storage.set(ANEW, '1');
  // Only when that is written down: where nothing can be kept, nothing is thrown away either.
  if (storage.get(ANEW)) for (const k of OLD_KEYS) storage.remove(k);
}
/** Somebody played the old story here. */
export const hadOldStory = (): boolean => !!storage.get(OLD) || Object.keys(oldProgress() ?? {}).length > 0;
/** Beaten now or in the old story: what a boss has once opened stays open (coverlist.ts). */
export function everBeaten(): Set<BossId> {
  const [now, was] = [loadProgress(), oldProgress() ?? {}];
  const old = asWritten(OLD)['beaten'];
  return new Set(BOSSES.filter((b) => isBeaten(now, b) || isBeaten(was, b) || (Array.isArray(old) && old.includes(b.id))).map((b) => b.id));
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
/** The card it is on for those who play freely. With an id that begins with "boss-" it is painted as itself (cardart.ts); `deck`: the ordinary card. */
export const deckCard = (boss: Boss): Card => ({ ...bossCard(boss), id: `deck-${boss.id}` });
export function bossCard(boss: Boss): Card {
  if (typeof boss.card !== 'number') return { id: `boss-${boss.id}`, kind: boss.card };
  return { id: `boss-${boss.id}`, kind: 'number', suit: SUIT_OF[boss.id] ?? 'hearts', rank: boss.card };
}
