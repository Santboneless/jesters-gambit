// What the bots remember of their games against you (D-138): free play, the story and the boss run, on this device only.
// It is for what they say (rivallines.ts) and for your record on the statistics page. How a bot bids and plays never looks
// here, and the daily deal and the weekly challenge neither write nor read it: their bots are the same for everybody.
// Pure except for the last lines (test/rivals.test.ts).
import type { PlayerView } from '@wizard/game-engine';
import { storage } from './platform.ts';

/** How it went for you. Even: as many points, and no dice between the two of you. */
export type Outcome = 'ahead' | 'behind' | 'even';
/** One game against one bot, seen from you. Everything in it can be read off the score sheet, but for the Jester. */
export type Meeting = {
  name: string;
  outcome: Outcome;
  /** So many points lay between you. Null in teams and in battles, where other things count. */
  margin: number | null;
  /** Who won the whole game: you, this bot, or (null) somebody else. */
  won: 'you' | 'bot' | null;
  /** You were level, and the dice decided between you. */
  dice: boolean;
  /** Before the last round it was the other way round. */
  turned: boolean;
  /** Every one of your bids came true, in five rounds or more. */
  flawless: boolean;
  /** In this round (0: none) your last card was a Jester, and with that trick the bot had one more than it bid. */
  jester: number;
};
/** `run`: so many games in a row went like the last one. Games that were even are neither ahead nor behind. */
export type Rival = { name: string; games: number; ahead: number; behind: number; run: number; last: Omit<Meeting, 'name'> };
export type Rivals = {
  /** The one you met last is at the end. */
  met: readonly Rival[];
  /** The last games that were counted, so that each counts once. */
  counted: readonly string[];
  /** The last lines that were said, so that they aren't said again soon. */
  said: readonly string[];
  /** The game whose first words are decided: loading the page again doesn't bring others. */
  greeted: string;
};

/** Twelve bots and ten bosses in each of two themes make 32. */
const MOST = 40;
const NAME = 40;
const COUNTED = 40;
/** At most two lines are said in a game: none comes back within ten. */
export const SAID = 24;
/** "All your bids came true" is something from here on. */
const MANY_ROUNDS = 5;

export const nobody = (): Rivals => ({ met: [], counted: [], said: [], greeted: '' });
export const rivalIn = (r: Rivals, name: string): Rival | undefined => r.met.find((m) => m.name === name);

// ---- what a game was --------------------------------------------------------------------------
/** At the end of a round: did the last trick, with your Jester in it, give a bot one more than it bid? */
export function jesterAtEnd(view: PlayerView): { id: string; round: number } | null {
  const r = view.history.at(-1);
  const trick = view.lastTrick;
  if (!r || !trick || !view.you || r.round !== view.round || !['roundOver', 'gameOver', 'duel'].includes(view.phase)) return null;
  // Under chaos a bid and the cards for it belong to two people.
  if (r.chaos || trick.winner === view.you || !trick.cards.some((c) => c.playerId === view.you && c.card.kind === 'jester')) return null;
  return r.tricksWon[trick.winner] === r.bids[trick.winner]! + 1 ? { id: trick.winner, round: r.round } : null;
}

const flawless = ({ history, you }: Pick<PlayerView, 'history' | 'you'>): boolean =>
  history.length >= MANY_ROUNDS && history.every((r) => !r.chaos && r.bids[you!] === r.tricksWon[you!]);

/** A finished game against each bot that played against you. `jesters`: by player, the last round in which jesterAtEnd saw one. */
export function meetings(view: PlayerView, jesters: Readonly<Record<string, number>> = {}): Meeting[] {
  const { you, players, winner, history } = view;
  const me = players.find((p) => p.id === you);
  if (view.phase !== 'gameOver' || !me) return [];
  const teams = view.teamScores;
  const before = history.at(-2)?.totals;
  return players.filter((p) => p.id !== you && !(teams && p.team === me.team)).map((p) => {
    const [mine, theirs] = teams ? [teams[me.team!]!, teams[p.team!]!] : [me.score, p.score];
    const won = teams ? (view.winnerTeam === me.team ? 'you' : view.winnerTeam === p.team ? 'bot' : null) : winner === you ? 'you' : winner === p.id ? 'bot' : null;
    const outcome = mine > theirs ? 'ahead' : mine < theirs ? 'behind' : won === 'you' ? 'ahead' : won === 'bot' ? 'behind' : 'even';
    const lead = before && !teams ? before[you!]! - before[p.id]! : 0;
    return {
      name: p.name, outcome, won,
      margin: teams ? null : Math.abs(mine - theirs),
      dice: mine === theirs && won !== null,
      turned: (outcome === 'ahead' && lead < 0) || (outcome === 'behind' && lead > 0),
      flawless: flawless(view),
      jester: jesters[p.id] ?? 0,
    };
  });
}

/** A battle against a boss: life decides there, not points. */
export const battleMeeting = (name: string, won: boolean, dice: boolean): Meeting =>
  ({ name, outcome: won ? 'ahead' : 'behind', won: won ? 'you' : 'bot', margin: null, dice, turned: false, flawless: false, jester: 0 });

/** With this game written down; the same object if it was already. */
export function withGame(all: Rivals, id: string, game: readonly Meeting[]): Rivals {
  if (!game.length || all.counted.includes(id)) return all;
  let met = [...all.met];
  for (const { name, ...last } of game) {
    const old = rivalIn(all, name);
    const { outcome } = last;
    met = met.filter((m) => m.name !== name);
    met.push({
      name,
      games: (old?.games ?? 0) + 1,
      ahead: (old?.ahead ?? 0) + (outcome === 'ahead' ? 1 : 0),
      behind: (old?.behind ?? 0) + (outcome === 'behind' ? 1 : 0),
      run: old?.last.outcome === outcome ? old.run + 1 : 1,
      last,
    });
  }
  return { ...all, met: met.slice(-MOST), counted: [...all.counted, id].slice(-COUNTED) };
}

/** Nobody knows you any more. The games stay known, so that one still open somewhere isn't counted after all. */
export const forgotten = (all: Rivals): Rivals => ({ ...nobody(), counted: all.counted, greeted: all.greeted });

// ---- what is kept -----------------------------------------------------------------------------
const whole = (v: unknown, least = 0): v is number => Number.isSafeInteger(v) && (v as number) >= least;
const object = (v: unknown) => (typeof v === 'object' && v ? (v as Record<string, unknown>) : {});
const texts = (v: unknown, most: number): string[] => (Array.isArray(v) ? v : []).filter((t): t is string => typeof t === 'string' && t.length <= 80).slice(-most);

/** A bot whose numbers don't fit together says nothing at all rather than something that isn't true. */
function readRival(v: unknown): Rival | null {
  const { name, games, ahead, behind, run, last: l } = object(v);
  const { outcome, margin, won, dice, turned, flawless, jester } = object(l);
  if (typeof name !== 'string' || !name || name.length > NAME) return null;
  if (!whole(games, 1) || !whole(ahead) || !whole(behind) || !whole(run, 1) || ahead + behind > games) return null;
  if (outcome !== 'ahead' && outcome !== 'behind' && outcome !== 'even') return null;
  if (run > { ahead, behind, even: games - ahead - behind }[outcome]) return null;
  if (!(margin === null || whole(margin)) || !(won === null || won === 'you' || won === 'bot') || !whole(jester)) return null;
  if (typeof dice !== 'boolean' || typeof turned !== 'boolean' || typeof flawless !== 'boolean') return null;
  if ((won === 'you' && outcome !== 'ahead') || (won === 'bot' && outcome !== 'behind') || (outcome === 'even' && (dice || turned))) return null;
  return { name, games, ahead, behind, run, last: { outcome, margin, won, dice, turned, flawless, jester } };
}

/** Reads what was saved, leaving out what is damaged. */
export function readRivals(raw: string | null): Rivals {
  let all: Record<string, unknown> = {};
  try { all = object(JSON.parse(raw ?? '{}')); } catch { /* unreadable: nobody knows you */ }
  const met = new Map<string, Rival>();
  for (const v of Array.isArray(all['met']) ? all['met'] : []) {
    const r = readRival(v);
    if (r) met.set(r.name, r);
  }
  return {
    met: [...met.values()].slice(-MOST),
    counted: texts(all['counted'], COUNTED),
    said: texts(all['said'], SAID),
    greeted: texts([all['greeted']], 1)[0] ?? '',
  };
}

const KEY = 'jg-rivals';
// Always read again before writing: another tab may have written in the meantime.
export const loadRivals = (): Rivals => readRivals(storage.get(KEY));
export const saveRivals = (r: Rivals): void => storage.set(KEY, JSON.stringify(r));
export const clearRivals = (): void => { if (storage.get(KEY) !== null) saveRivals(forgotten(loadRivals())); };
