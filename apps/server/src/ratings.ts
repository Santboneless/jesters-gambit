// Ranked play (R01): the Elo ratings of everyone who has finished a ranked match on this server.
//
// There are no accounts. A browser makes up a long random key and keeps it; the server knows a player only by the hash of
// that key, so the ratings file can't be used to play as someone else, and the hash is never sent to anybody.
import { createHash } from 'node:crypto';
import { MAX_RANKED_HISTORY, START_RATING } from '@wizard/shared-types';
import type { LadderRow, RankedMatch, RankedProfile } from '@wizard/shared-types';

/** How far one match can move a rating: more at first, so that newcomers soon stand where they belong. */
const K_NEW = 40;
const K = 24;
const NEW_FOR = 10;
export const MIN_RATING = 100;

/** The chance that `a` finishes ahead of `b`. 200 points more: about three times in four. */
export const expected = (a: number, b: number): number => 1 / (1 + 10 ** ((b - a) / 400));

/**
 * Elo for a whole table: everyone is compared with each of the others as if they had played them alone, and the average
 * counts. `place` 1 is the winner; the same place is a draw.
 */
export function rate(table: readonly { rating: number; games: number; place: number }[]): number[] {
  return table.map((p, i) => {
    const others = table.filter((_, j) => j !== i);
    const score = others.reduce((sum, o) => sum + (p.place < o.place ? 1 : p.place > o.place ? 0 : 0.5) - expected(p.rating, o.rating), 0);
    return Math.max(MIN_RATING, Math.round(p.rating + ((p.games < NEW_FOR ? K_NEW : K) * score) / others.length));
  });
}

/** Places from final scores: 1, 2, 2, 4. `first`: who won the dice duel. Whoever is `absent` comes after everybody else. */
export function places(players: readonly { id: string; score: number; absent: boolean }[], first: string | null): Map<string, number> {
  const worth = (p: (typeof players)[number]) => [p.absent ? 0 : 1, p.absent ? 0 : p.score, !p.absent && p.id === first ? 1 : 0];
  const ahead = (a: number[], b: number[]) => {
    const i = a.findIndex((x, n) => x !== b[n]);
    return i >= 0 && a[i]! > b[i]!;
  };
  return new Map(players.map((p) => [p.id, 1 + players.filter((o) => ahead(worth(o), worth(p))).length]));
}

/** What a browser's key looks like (apps/web/src/ranked.tsx makes it). */
export const isRankKey = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(v);
export const rankId = (key: string): string => createHash('sha256').update(key).digest('base64url');

export type RatedPlayer = { id: string; name: string; rating: number; best: number; games: number; wins: number; history: (RankedMatch & { match: string })[] };

export class RatingBook {
  private players = new Map<string, RatedPlayer>();
  private readonly save: () => void;

  constructor(opts: { players?: RatedPlayer[]; save?: () => void } = {}) {
    for (const p of opts.players ?? []) this.players.set(p.id, p);
    this.save = opts.save ?? (() => {});
  }

  all(): RatedPlayer[] {
    return [...this.players.values()];
  }

  ratingOf(id: string): number {
    return this.players.get(id)?.rating ?? START_RATING;
  }

  /**
   * Writes a match into the book and returns each player's rating before and after it. A match counts once: if the server
   * stopped right after saving it and the end is played again, the answer is the one from before.
   */
  record(match: string, at: number, table: readonly { id: string; name: string; place: number }[]): { before: number; after: number }[] {
    const known = table.map((t) => this.players.get(t.id)?.history.find((h) => h.match === match));
    if (known.every((h) => h !== undefined)) return known.map((h) => ({ before: h.rating - h.change, after: h.rating }));
    const rows = table.map((t): RatedPlayer => this.players.get(t.id) ?? { id: t.id, name: t.name, rating: START_RATING, best: START_RATING, games: 0, wins: 0, history: [] });
    const next = rate(rows.map((r, i) => ({ rating: r.rating, games: r.games, place: table[i]!.place })));
    const results = rows.map((r, i) => ({ before: r.rating, after: next[i]! }));
    rows.forEach((r, i) => {
      const { place, name } = table[i]!;
      const after = next[i]!;
      this.players.set(r.id, {
        ...r,
        name,
        rating: after,
        best: Math.max(r.best, after),
        games: r.games + 1,
        wins: r.wins + (place === 1 ? 1 : 0),
        history: [...r.history, { match, at, place, of: table.length, rating: after, change: after - r.rating }].slice(-MAX_RANKED_HISTORY),
      });
    });
    this.save();
    return results;
  }

  private ladder(): RatedPlayer[] {
    return this.all().sort((a, b) => b.rating - a.rating || b.games - a.games || (a.id < b.id ? -1 : 1));
  }

  /** The best `n`, and how many there are. `me` marks one's own row. */
  top(n: number, me: string | null): { rows: LadderRow[]; players: number } {
    const all = this.ladder();
    return { players: all.length, rows: all.slice(0, n).map((p, i) => ({ place: i + 1, name: p.name, rating: p.rating, games: p.games, wins: p.wins, me: p.id === me })) };
  }

  /** Someone's own page. Before the first match: the starting rating and no place. */
  profile(id: string): RankedProfile {
    const p = this.players.get(id);
    if (!p) return { rating: START_RATING, best: START_RATING, games: 0, wins: 0, place: null, history: [] };
    return {
      rating: p.rating, best: p.best, games: p.games, wins: p.wins,
      place: this.ladder().indexOf(p) + 1,
      history: p.history.map(({ match: _, ...h }) => h),
    };
  }
}

// ---- who plays with whom ------------------------------------------------------------------------

export type Waiting = { id: string; rating: number; since: number };
/** Tables have three or four players. With three, wait this long for a fourth. */
export const FOURTH_AFTER_MS = 15_000;
/** How far apart ratings may be; the longer you wait, the further. After ANYONE_AFTER_MS it no longer matters. */
const WINDOW = 150;
const WINDOW_PER_S = 10;
export const ANYONE_AFTER_MS = 45_000;

/** The next table, or null while nobody fits. Whoever has waited longest goes first and gets the nearest ratings. */
export function pickTable(queue: readonly Waiting[], now: number): string[] | null {
  for (const p of [...queue].sort((a, b) => a.since - b.since)) {
    const waited = now - p.since;
    const reach = waited >= ANYONE_AFTER_MS ? Infinity : WINDOW + (waited / 1000) * WINDOW_PER_S;
    const gap = (o: Waiting) => Math.abs(o.rating - p.rating);
    const near = queue.filter((o) => o !== p && gap(o) <= reach).sort((a, b) => gap(a) - gap(b) || a.since - b.since);
    if (near.length >= 3 || (near.length === 2 && waited >= FOURTH_AFTER_MS)) return [p, ...near.slice(0, 3)].map((o) => o.id);
  }
  return null;
}
