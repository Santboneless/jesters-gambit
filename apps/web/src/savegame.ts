// Games against bots that go on after a reload (D-191): free play, a battle of the story, and Sealed Fate. As in the daily deal
// (daily.ts) and on the Road (road.ts), what is saved is not the table but where it comes from, and the moves, which are
// played again. Here are those of the bots as well: a strong bot thinks up to ten milliseconds, and a long game has eight
// hundred moves. So nobody thinks twice, and bots that learn something new don't change a game that is on.
//
// Of every kind one game is kept, the last one that was begun. Everything here is without the screen, so that a test can play
// it (test/savegame.test.ts). The kinds: savekinds.ts and savesealed.ts; at the table: usesave.tsx.
import { createRng } from '@wizard/game-engine';
import type { EngineError, PlayerId } from '@wizard/game-engine';
import { YOU, seedFrom } from './daily.ts';
import { bag } from './newer.ts';
import { storage, tabStorage } from './platform.ts';
import { newGameId } from './stats.ts';

/** A move without whose it is: that says the table. The dealer's is `startNextRound`. */
export type Move = { type: string };
type Done<S> = { ok: true; state: S } | { ok: false; error: EngineError };

/** How a kind of game goes. `F`: where a game of it comes from, everything that was chosen and drawn before the first card. `S`: its table. */
export type Kind<F, S> = {
  /** Where it is kept. */
  key: string;
  deal(from: F): S;
  /** Who has to move; null between two rounds, and at the end. */
  actor(s: S, from: F): PlayerId | null;
  over(s: S, from: F): boolean;
  /** `id`: null for the dealer. */
  apply(s: S, id: PlayerId | null, move: Move, from: F): Done<S>;
  /** A bot's move, with dice from this text and the place in the game: it makes no difference how often it is asked, or when. */
  bot(s: S, id: PlayerId, dice: string, from: F): Move | null;
  /** Any allowed move, found quickly: for trying out the rules. */
  quick(s: S, id: PlayerId, rng: () => number): Move | null;
  /** So many rounds are tried. */
  tried: number;
  /** What the rules say that these rounds don't show. */
  more?(from: F): unknown;
  /** Another one whenever somebody else has to move. */
  place(s: S, id: PlayerId | null): string;
  /** How long a bot waits before it moves. */
  wait(s: S): number;
};
/** A game that is on. `id`: for the statistics, the same after a reload. */
export type Table<F, S> = { readonly id: string; readonly from: F; readonly state: S; readonly moves: readonly Move[] };

// ---- playing ----------------------------------------------------------------------------------
export const begin = <F, S>(kind: Kind<F, S>, from: F): Table<F, S> => ({ id: newGameId(), from, state: kind.deal(from), moves: [] });
export const isOver = <F, S>(kind: Kind<F, S>, t: Table<F, S>): boolean => kind.over(t.state, t.from);

type Moved<F, S> = { ok: true; table: Table<F, S> } | { ok: false; error: EngineError };
function move<F, S>(kind: Kind<F, S>, t: Table<F, S>, id: PlayerId | null, m: Move): Moved<F, S> {
  const r = kind.apply(t.state, id, m, t.from);
  return r.ok ? { ok: true, table: { ...t, state: r.state, moves: [...t.moves, m] } } : r;
}
export const yourMove = <F, S>(kind: Kind<F, S>, t: Table<F, S>, m: Move): Moved<F, S> => move(kind, t, YOU, m);
/** The next step if it isn't yours: a bot's move, or the next deal. Null when it is your turn or the game is over. */
export function nextStep<F, S>(kind: Kind<F, S>, t: Table<F, S>): Table<F, S> | null {
  const id = kind.actor(t.state, t.from);
  if (id === YOU || isOver(kind, t)) return null;
  const m = id === null ? { type: 'startNextRound' } : kind.bot(t.state, id, `${kind.key} ${t.id}`, t.from);
  const r = m && move(kind, t, id, m);
  return r && r.ok ? r.table : null;
}

// ---- is it still the same game? ---------------------------------------------------------------
/**
 * What there is in it, in one order, without names (they go with the theme) and without what is off or empty: when a newer
 * version has one more rule and it is off, this is still the same.
 */
function plain(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v !== 'object' || v === null) return v;
  const there = Object.entries(v).filter(([k]) => k !== 'name').map(([k, x]) => [k, plain(x)] as const)
    .filter(([, x]) => x !== null && x !== undefined && x !== false && !(typeof x === 'object' && !Object.keys(x).length));
  return Object.fromEntries(there.sort(([a], [b]) => (a < b ? -1 : 1)));
}
const printOf = (v: unknown): number => seedFrom(JSON.stringify(plain(v)));

/**
 * What the rules make of this game: its first rounds, played by anybody. A version in which cards are dealt, bids counted or
 * tricks won in another way comes to another number, and the games from before end there, instead of going on with rules that
 * they didn't begin with.
 */
function rulesOf<F, S>(kind: Kind<F, S>, from: F): number {
  let s = kind.deal(from);
  const rng = createRng(1);
  for (let deals = 1; !kind.over(s, from);) {
    const id = kind.actor(s, from);
    if (id === null && ++deals > kind.tried) break;
    const m = id === null ? { type: 'startNextRound' } : kind.quick(s, id, rng);
    const r = m && kind.apply(s, id, m, from);
    if (!r || !r.ok) break;
    s = r.state;
  }
  return printOf([s, kind.more?.(from)]);
}
const known = new WeakMap<object, number>();
function rulesFor<F, S>(kind: Kind<F, S>, from: F): number {
  const there = known.get(from as object);
  if (there !== undefined) return there;
  const now = rulesOf(kind, from);
  known.set(from as object, now);
  return now;
}

// ---- what is kept -----------------------------------------------------------------------------
type Saved = { id: string; from: unknown; moves: readonly Move[]; over: boolean; /** The table that the moves lead to. */ table: number; rules: number };
/** Of all of it, as it is written. So anything that is damaged is found before a card is dealt. */
const sumOf = (key: string, { id, from, moves, over, table, rules }: Saved): number => seedFrom(JSON.stringify([key, id, from, moves, over, table, rules]));

export function write<F, S>(kind: Kind<F, S>, t: Table<F, S>): string {
  const saved: Saved = { id: t.id, from: t.from, moves: t.moves, over: isOver(kind, t), table: printOf(t.state), rules: rulesFor(kind, t.from) };
  return JSON.stringify({ ...saved, sum: sumOf(kind.key, saved) });
}
function peek(key: string, raw: string | null): Saved | null {
  try {
    const v = bag(JSON.parse(raw ?? 'null')) as unknown as Saved & { sum: unknown };
    return typeof v.id === 'string' && Array.isArray(v.moves) && v.sum === sumOf(key, v) ? v : null;
  } catch { return null; }
}
/** The game that was written; null if it is damaged, or if this version doesn't come to the same table. */
export function read<F, S>(kind: Kind<F, S>, raw: string | null): Table<F, S> | null {
  const saved = peek(kind.key, raw);
  if (!saved) return null;
  try {
    const from = saved.from as F;
    if (rulesFor(kind, from) !== saved.rules) return null;
    let state = kind.deal(from);
    for (const m of saved.moves) {
      const r = kind.apply(state, kind.actor(state, from), m, from);
      if (!r.ok) return null;
      state = r.state;
    }
    return printOf(state) === saved.table ? { id: saved.id, from, state, moves: saved.moves } : null;
  } catch { return null; } // from a version that had something that this one hasn't
}

/** The game that waits to be continued. */
export function waiting<F, S>(kind: Kind<F, S>): Table<F, S> | null {
  const raw = storage.get(kind.key);
  const saved = peek(kind.key, raw);
  return saved && !saved.over ? read(kind, raw) : null;
}
/** The same game, played further in another window. */
export function further<F, S>(kind: Kind<F, S>, t: Table<F, S>): Table<F, S> | null {
  const raw = storage.get(kind.key);
  const saved = peek(kind.key, raw);
  return saved?.id === t.id && saved.moves.length > t.moves.length ? read(kind, raw) : null;
}
/**
 * Writes the game down. `known`: it is already there, finished, so whoever wrote it has also counted it. `other`: another game
 * was begun since, in another window, and that one is kept now; this one can be played to its end, but it isn't saved any more.
 */
export function keep<F, S>(kind: Kind<F, S>, t: Table<F, S>): 'kept' | 'known' | 'other' {
  const saved = peek(kind.key, storage.get(kind.key));
  if (saved?.id === t.id && saved.over && saved.moves.length === t.moves.length) return 'known';
  // A new game takes the place of the old one: before that somebody was asked (usesave.tsx).
  if (saved && saved.id !== t.id && !saved.over && t.moves.length) return 'other';
  storage.set(kind.key, write(kind, t));
  return 'kept';
}

// ---- the table you sit at in this tab: a page that is loaded again goes straight back to it -----
const satAt = (kind: { key: string }): string => `${kind.key}-sat`;
export const sit = (kind: { key: string }, id: string | null): void => (id === null ? tabStorage.remove(satAt(kind)) : tabStorage.set(satAt(kind), id));
export function sitting<F, S>(kind: Kind<F, S>): Table<F, S> | null {
  const id = tabStorage.get(satAt(kind));
  const t = id === null ? null : waiting(kind);
  return t?.id === id ? t : null;
}
