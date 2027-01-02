// The tale of story mode (D-196): the words are in packages/game-engine/src/tale.ts and themes/*/tale.ts, the book that tells it
// in book.tsx (D-205). Here: which piece is still to be told, kept in this browser. Every piece is told once, at the moment it
// belongs to; all of it can be read again ("The tale so far").
import { TALE, bossById } from '@wizard/game-engine';
import type { BossId, Tale } from '@wizard/game-engine';
import type { PlaceId } from './art/places.ts';
import { LOOKS, PACKS, chosenLook, inCostume } from './art/theme.ts';
import type { LookId } from './art/theme.ts';
import { asWritten, withRest } from './newer.ts';
import { storage } from './platform.ts';
import { TALE_KEY, isBeaten, isPassed } from './story.ts';
import type { Progress } from './story.ts';

/** `world:medieval`: what kind of world this look is; `begin`; a boss's id: you have come to its place; `by`: you have passed somebody by. */
type Told = string;
/** `due`: a boss that fell for the first time, or `by`: what comes then waits for the next look at the way, even if that is tomorrow. */
type Kept = { told: Told[]; due: string[] };

/** As the chosen look tells it. */
export const taleNow = (): Tale => PACKS[chosenLook()]?.tale ?? TALE;

const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const load = (): Kept => { const { told, due } = asWritten(TALE_KEY); return { told: words(told), due: words(due) }; };
const save = (k: Kept) => storage.set(TALE_KEY, JSON.stringify(withRest(asWritten(TALE_KEY), k)));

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
export const worldOf = (look: LookId): Told => `world:${look}`;
/** Nothing has been told yet: the two books stand on their shelf. */
export const atShelf = (): boolean => !load().told.some((t) => t === 'begin' || t.startsWith('world:'));

/** One page of the book: its picture, its title and the words. `what`: the piece it belongs to. */
export type Page = { id: string; what: Told; title: string; text: string; place: PlaceId };
const END = 'The End';
const world = (t: Tale, look: LookId): Page[] => t.world.map((text, i) => ({ id: `world${i}`, what: worldOf(look), title: LOOKS[look].name, text, place: `world${i}` as PlaceId }));
const begin = (t: Tale): Page[] => t.begin.map((text, i) => ({ id: `begin${i}`, what: 'begin', title: t.letter, text, place: `begin${Math.min(2, i)}` as PlaceId }));
const end = (t: Tale, what: Told): Page[] => t.end.map((text, i) => ({ id: `end${i}`, what, title: END, text, place: `end${Math.min(2, i)}` as PlaceId }));
const by = (t: Tale): Page => ({ id: 'by', what: 'by', title: 'The Long Way Round', text: t.by, place: 'by' });
/** What you find where a boss sits, and what happens when it is beaten. */
const arrive = (t: Tale, id: BossId): Page => ({ id, what: id, title: t.stops[id].place, text: t.stops[id].arrive, place: id });
const after = (t: Tale, id: BossId): Page => ({ ...arrive(t, id), id: `${id}+`, text: t.stops[id].after });

/** What comes of it: a boss that fell, or one you have passed by. */
function follows(what: Told): Page[] {
  const t = taleNow();
  if (what === 'by') return [by(t)];
  const boss = what as BossId;
  return [after(t, boss), ...(bossById(boss).secret ? end(t, boss) : [])];
}
/** What is to be told now, page by page: the world of the book that was opened and the beginning, or what has just happened. */
export function toTell(): { what: Told; pages: Page[] } | null {
  const t = taleNow();
  const k = load();
  if (!k.told.includes('begin')) return { what: 'begin', pages: [...(k.told.includes(worldOf(chosenLook())) ? [] : world(t, chosenLook())), ...begin(t)] };
  const what = k.due.find((d) => d === 'by' || Object.hasOwn(t.stops, d));
  if (!what) return null;
  return { what, pages: follows(what) };
}
/** Everything that waits to be told, in the order in which it happened. */
export const allToTell = (): Page[] => load().due.filter((d) => d === 'by' || Object.hasOwn(taleNow().stops, d)).flatMap(follows);
/** The other book is opened later on: its world, if it hasn't been told. */
export const worldToTell = (): Page[] => (wasTold(worldOf(chosenLook())) ? [] : world(taleNow(), chosenLook()));
/** You come to its place: told once, before you meet it. */
export const arrival = (id: BossId): Page[] => (wasTold(id) ? [] : [arrive(taleNow(), id)]);

/** A part of the book that can be read again. `who`: the boss of that place. */
export type Chapter = { id: Told; title: string; who?: string; place: PlaceId; pages: Page[] };
/** Everything that has been told so far, in the order of the way. */
export function soFar(p: Progress, list: readonly { id: BossId }[]): Chapter[] {
  const t = taleNow();
  const k = load();
  const stops = list.flatMap(({ id }): Chapter[] => {
    const boss = bossById(id);
    const beaten = isBeaten(p, boss);
    if (!beaten && !k.told.includes(id) && !isPassed(p, boss)) return [];
    return [{ id, title: t.stops[id].place, who: inCostume(boss).name, place: id, pages: [arrive(t, id), ...(beaten ? [after(t, id)] : [])] }];
  });
  const over = list.some(({ id }) => bossById(id).secret && isBeaten(p, bossById(id)));
  const look = chosenLook();
  const part = (id: Told, pages: Page[]): Chapter => ({ id, title: pages[0]!.title, place: pages[0]!.place, pages: pages.map((x) => ({ ...x, what: id })) });
  return [part(worldOf(look), world(t, look)), part('begin', begin(t)), ...stops, ...(k.told.includes('by') ? [part('by', [by(t)])] : []), ...(over ? [part('end', end(t, 'end'))] : [])];
}
