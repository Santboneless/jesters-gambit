// What a round did in a fight, for the story and for the Road (D-197): what the boss itself had to do with your blow, why it hurt
// you, in a few plain words, and the history of the whole fight. Pure text and numbers; on the screen: fightresult.tsx, blow.tsx.
import { MATE_ID, YOU_ID, isBossSide } from '@wizard/game-engine';
import type { Battle, Blows, Boss, RoadBlows, RoundResult } from '@wizard/game-engine';

/** What the boss itself did to your blow, after your keepsakes: it missed its bid, some of it bounced off, its guests missed theirs, or it was in a fury. */
export type BossDid = { what: 'slip' | 'armour' | 'shame' | 'fury'; hit?: number; times?: number };
export function bossDid({ slip, bounced, shamed, toBoss }: Pick<Blows, 'slip' | 'bounced' | 'shamed' | 'toBoss'>, fierce: boolean): BossDid[] {
  return [
    ...(slip ? [{ what: 'slip', hit: Math.round(slip) } as const] : []),
    ...(bounced ? [{ what: 'armour', hit: -bounced } as const] : []),
    ...(shamed ? [{ what: 'shame', hit: shamed } as const] : []),
    ...(fierce && toBoss ? [{ what: 'fury', times: 1.5 } as const] : []),
  ];
}
/** In this round every blow counted one and a half times: the fire has started, or it had risen again before. */
export const isFierce = (boss: Boss, before: readonly Blows[], round: number): boolean => before.some((b) => b.rose) || (boss.fierceFrom !== undefined && round >= boss.fierceFrom);

/** What you scored, and what your partner did, if you have one: both count by halves. */
export function yourPoints(boss: Boss, r: RoundResult): { you: number; mate: number; share: number } {
  return { you: r.scoreDelta[YOU_ID] ?? 0, mate: boss.mate ? (r.scoreDelta[MATE_ID] ?? 0) : 0, share: boss.mate ? 1 / 2 : 1 };
}

export type Bite = { points: number; counts: number; heads: number; further: boolean };
/** What the boss's side scored, and what your life feels of it, wherever that isn't the same: far down the Road it counts for more, and of three heads each counts a third. As it is before your keepsakes and any fire. */
export function biteIn(boss: Boss, r: RoundResult): Bite | null {
  const sides = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).map(([, d]) => d);
  const might = boss.might ?? 1;
  const points = sides.reduce((n, d) => n + Math.max(0, d), 0);
  if (!points || (might === 1 && sides.length === 1)) return null;
  return { points, counts: Math.round((points / sides.length) * might), heads: sides.length, further: might > 1 };
}

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
const its = (name: string) => `${name}${name.endsWith('s') ? "'" : "'s"}`;
/** The boss kept the bid it played for: otherwise its points came from a side bet, or from somebody else's cards. */
const kept = (r: RoundResult): number | null => (!r.chaos && r.bids['boss'] !== undefined && r.bids['boss'] === (r.tricksWon['boss'] ?? 0) ? r.bids['boss'] : null);

/** Why the round cost you life. Nobody sees the points of the others in a fight, so this says it. `r`: the round; empty if nothing hurt you. */
export function whyHurt(boss: Boss, r: RoundResult): string[] {
  const out: string[] = [];
  const bite = biteIn(boss, r);
  const scored = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).reduce((n, [, d]) => n + Math.max(0, d), 0);
  const bid = kept(r);
  if (scored && !bite) out.push(bid === null ? `${boss.name} scored ${points(scored)}.` : `${boss.name} kept a bid of ${bid}: ${points(scored)} against you.`);
  if (bite) {
    if (bite.heads === 1 && bid !== null) out.push(`${boss.name} kept a bid of ${bid}.`);
    const whose = boss.mate ? `Half of the ${points(bite.points)} of ${[boss.name, ...boss.heads].join(' and ')}` : `${bite.heads > 1 ? 'A third of ' : ''}${its(boss.name)} ${points(bite.points)}`;
    out.push(`${whose} ${bite.heads > 1 ? 'counts' : 'count'} as ${bite.counts}${bite.further ? ' this far down the road' : ''}.`);
  }
  // That your own bid cost you something is what the sign above says; it is said here when something else did, too.
  const { you, mate } = yourPoints(boss, r);
  const lost = Math.max(0, -you) + Math.max(0, -mate);
  if (boss.mate && lost) out.push(`Half of the ${points(lost)} ${you < 0 && mate < 0 ? `you and ${boss.mate}` : you < 0 ? 'you' : boss.mate} lost ${mate < 0 ? 'hurts you' : 'counts'}${out.length ? ' too' : ''}: ${lost / 2}.`);
  else if (lost && scored) out.push(`You lost ${lost} yourself.`);
  return out;
}

/** What the boss's own rules had to do with it, below the name of the rule, as far as the list of what came to your blow doesn't say it (`OWN`). `keepsakes`: they count in it (the Road). */
export function rulesDid(boss: Boss, { stomped }: Pick<Blows, 'stomped'>, fierce: boolean, more = '', keepsakes = false): { title: string; text: string } | null {
  const text = [
    stomped && `${stomped} of its damage came from its steps.`,
    more,
    fierce && `Every blow counted one and a half times${keepsakes ? ', those of your keepsakes too' : ''}.`,
  ].filter(Boolean).join(' ');
  return text ? { title: (boss.rises ? boss.twists.at(-1) : boss.twists[0])!.title, text } : null;
}

// ---- the whole fight ----------------------------------------------------------------------------
/** One round of it. The lives are those after it. */
export type FightRound = {
  round: number; bid: number; won: number; points: number;
  toYou: number; mended: number; you: number;
  toBoss: number; healed: number; boss: number;
  /** What else happened: it rose again, a candle burnt, the coin fell, or the round never happened. */
  notes: readonly FightNote[];
};
export type FightNote = 'rose' | 'undone' | 'double' | 'nothing' | 'feather' | 'candle';
/** Round by round. `from`: the life you came with. The lives before a round, and what it did, always make the lives after it. */
export function fightHistory(battle: { blows: readonly (Blows & Partial<Pick<RoadBlows, 'after' | 'deeds'>>)[]; max: Battle['max'] }, history: readonly RoundResult[], from = battle.max.you): FightRound[] {
  let [you, boss] = [from, battle.max.boss];
  return history.flatMap((r): FightRound[] => {
    const now = battle.blows.filter((b) => b.round === r.round);
    const [first, last] = [now[0], now.at(-1)];
    if (!first || !last) return [];
    const { after } = last;
    const none = after === 'undone';
    const toYou = none || after === 'nothing' ? 0 : now.reduce((n, b) => n + b.toYou, 0);
    const saved = last.deeds?.findLast((d) => d.id === 'feather' || d.id === 'candle')?.id as 'feather' | 'candle' | undefined;
    const row: FightRound = {
      round: r.round, bid: r.bids[r.handFrom?.[YOU_ID] ?? YOU_ID] ?? 0, won: r.tricksWon[YOU_ID] ?? 0, points: r.scoreDelta[YOU_ID] ?? 0,
      toYou, mended: saved || !last.you ? 0 : Math.max(0, last.you - you + toYou), you: last.you,
      toBoss: none ? 0 : first.toBoss, healed: none ? 0 : Math.max(0, last.boss - Math.max(0, boss - first.toBoss)), boss: last.boss,
      notes: [...(first.rose && !none ? ['rose' as const] : []), ...(after ? [after] : []), ...(saved && !none ? [saved] : [])],
    };
    // It rose again: that is no healing, its life began anew.
    if (first.rose && !none) row.healed = 0;
    [you, boss] = [last.you, last.boss];
    return [row];
  });
}
/** The round that hurt it most; null if none did. */
export function bestRound(rounds: readonly FightRound[]): FightRound | null {
  const best = rounds.reduce<FightRound | null>((b, r) => (r.toBoss > (b?.toBoss ?? 0) ? r : b), null);
  return best;
}
/** So many of your bids came true. */
export const keptBids = (rounds: readonly FightRound[]): number => rounds.filter((r) => !r.notes.includes('undone') && r.bid === r.won).length;
