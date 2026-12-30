// The tale of story mode (D-193): the words are in packages/game-engine/src/tale.ts and themes/*/tale.ts, the page in
// storypage.tsx. Here: which piece is still to be told, kept in this browser. Every piece is told once, at the moment it belongs
// to; all of it can be read again ("The tale so far").
import { TALE, bossById } from '@wizard/game-engine';
import type { BossId, Tale } from '@wizard/game-engine';
import { PACKS, chosenLook } from './art/theme.ts';
import { asWritten, withRest } from './newer.ts';
import { storage } from './platform.ts';
import { isBeaten, isPassed } from './story.ts';
import type { Progress } from './story.ts';

const KEY = 'jg-tale';
/** `begin`; a boss's id: you have come to its place; `by`: you have passed somebody by. */
type Told = string;
/** `due`: a boss that fell for the first time, or `by`: what comes then waits for the next look at the way, even if that is tomorrow. */
type Kept = { told: Told[]; due: string[] };

/** As the chosen look tells it. */
export const taleNow = (): Tale => PACKS[chosenLook()]?.tale ?? TALE;

const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const load = (): Kept => { const { told, due } = asWritten(KEY); return { told: words(told), due: words(due) }; };
const save = (k: Kept) => storage.set(KEY, JSON.stringify(withRest(asWritten(KEY), k)));

export const wasTold = (what: Told): boolean => load().told.includes(what);
export function told(what: Told): void {
  const k = load();
  save({ told: [...new Set([...k.told, what])], due: k.due.filter((d) => d !== what) });
}
/** To be told at the next look at the way. */
export function due(what: 'by' | BossId): void {
  const k = load();
  if (what !== 'by' || !k.told.includes('by')) save({ ...k, due: [...new Set([...k.due, what])] });
}

/** One page of the tale. */
export type Page = { id: string; title: string; text: string; boss?: BossId };
const END = 'The End';
const begin = (t: Tale): Page[] => t.begin.map((text, i) => ({ id: `begin${i}`, title: t.letter, text }));
const end = (t: Tale): Page[] => t.end.map((text, i) => ({ id: `end${i}`, title: END, text }));

/** What is to be told now, page by page: the beginning, or what has just happened. */
export function toTell(): { what: string; pages: Page[] } | null {
  const t = taleNow();
  const k = load();
  if (!k.told.includes('begin')) return { what: 'begin', pages: begin(t) };
  const what = k.due.find((d) => d === 'by' || Object.hasOwn(t.stops, d));
  if (!what) return null;
  if (what === 'by') return { what, pages: [{ id: 'by', title: 'The Long Way Round', text: t.by }] };
  const boss = what as BossId;
  return { what, pages: [{ id: `${boss}+`, title: t.stops[boss].place, text: t.stops[boss].after, boss }, ...(bossById(boss).secret ? end(t) : [])] };
}

/** Everything that has been told so far, in the order of the way, for somebody who wants to read it again. */
export function soFar(p: Progress, list: readonly { id: BossId }[]): { id: string; title: string; boss?: BossId; texts: string[] }[] {
  const t = taleNow();
  const k = load();
  const stops = list.flatMap(({ id }) => {
    const [beaten, been] = [isBeaten(p, bossById(id)), k.told.includes(id)];
    if (!beaten && !been && !isPassed(p, bossById(id))) return [];
    return [{ id, title: t.stops[id].place, boss: id, texts: [t.stops[id].arrive, ...(beaten ? [t.stops[id].after] : [])] }];
  });
  const over = list.some(({ id }) => bossById(id).secret && isBeaten(p, bossById(id)));
  return [{ id: 'begin', title: t.letter, texts: [...t.begin] }, ...stops, ...(over ? [{ id: 'end', title: END, texts: [...t.end] }] : [])];
}
