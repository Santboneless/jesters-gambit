// Your bid is the drama of every round (D-105): the plates show how each bid stands while cards are played. Yours lights up
// when you have exactly what you bid; from then on your heart beats whenever your card is about to win a trick you don't
// want; one too many, and the plate cracks. The others only have green squares, or a crack.
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { bidState } from '@wizard/game-engine';
import type { BidState, RoundResult } from '@wizard/game-engine';
import { bidEffect } from './fx/cardfx.ts';
import { bidSound } from './fx/synth.ts';

/** A beat of the heart (.stake-danger in styles.css). */
const BEAT_MS = 950;
const WORD: Partial<Record<BidState, string>> = { exact: 'Exactly!', over: 'One too many!', short: 'Out of reach' };

export type Stakes = {
  /** How this player's bid stands; null while nobody plays. */
  of: (id: string) => BidState | null;
  /** You have what you bid, and your card is winning the trick on the table. */
  danger: boolean;
  /** What has just happened to your bid, over your plate for a moment. */
  word: string | null;
};
/**
 * `won`: the tricks as the table shows them, a finished one only once it has been said who won it (D-096). `leading`: whose
 * card wins the trick on the table at the moment, null without one.
 */
export function useStakes({ on, round, tricks, players, you, leading, cards, landMs, table }: {
  on: boolean;
  round: number;
  /** So many there are to win this round. */
  tricks: number;
  players: readonly { id: string; bid: number | null; won: number }[];
  you: string | null;
  leading: string | null;
  cards: number;
  landMs: number;
  table: RefObject<HTMLElement | null>;
}): Stakes {
  const left = tricks - players.reduce((n, p) => n + p.won, 0);
  const stands = players.map((p) => (on && p.bid !== null ? bidState(p.bid, p.won, left) : null));
  const of = (id: string) => stands[players.findIndex((p) => p.id === id)] ?? null;

  // At the same moment as the "Winning" tag: when the next card has landed, not while it is in the air.
  const [ahead, setAhead] = useState<string | null>(null);
  useEffect(() => {
    if (leading === null) return setAhead(null);
    const t = setTimeout(() => setAhead(leading), landMs);
    return () => clearTimeout(t);
  }, [leading, cards]); // eslint-disable-line react-hooks/exhaustive-deps
  const danger = you !== null && ahead === you && left > 0 && of(you) === 'exact';
  useEffect(() => {
    if (!danger) return;
    bidSound('heart');
    const t = setInterval(() => bidSound('heart'), BEAT_MS);
    return () => clearInterval(t);
  }, [danger]);

  const [word, setWord] = useState<string | null>(null);
  const before = useRef<{ round: number; stands: readonly (BidState | null)[] } | null>(null);
  const key = `${round}|${stands.join()}`;
  useEffect(() => {
    const was = before.current;
    before.current = { round, stands };
    if (!was || was.round !== round) return setWord(null); // a new round, or the page has just been loaded
    let crack = 0;
    let mine: BidState | null = null;
    stands.forEach((now, i) => {
      const id = players[i]!.id;
      if (!now || !was.stands[i] || was.stands[i] === now) return;
      if (id === you) mine = now;
      const plate = table.current?.querySelector(`[data-seat="${id}"]`);
      if (now === 'over' || now === 'short') {
        crack = Math.max(crack, id === you ? 1 : 0.35);
        if (plate) bidEffect(plate, 'broken');
      } else if (now === 'exact' && id === you && plate) bidEffect(plate, 'exact');
    });
    if (crack) bidSound('crack', crack);
    if (!mine) return;
    if (mine === 'exact') {
      bidSound('bid-exact');
      const t = setTimeout(() => bidSound('heart'), 450);
      setWord(WORD.exact!);
      const w = setTimeout(() => setWord(null), 2000);
      return () => { clearTimeout(t); clearTimeout(w); };
    }
    setWord(WORD[mine] ?? null);
    const w = setTimeout(() => setWord(null), 2000);
    return () => clearTimeout(w);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { of, danger, word };
}

/** What the sign over a round's results says: did your bid come true? Null where that has no simple answer. `withPoints`: also what it was worth, because no table says it (fights). */
export function bidVerdict(last: RoundResult | undefined, you: string | null, withPoints = false): { made: boolean; title: string; sub: string } | null {
  const bid = you ? last?.bids[you] : undefined;
  if (!last || !you || bid === undefined) return null;
  const half = last.chaos?.[you];
  const points = (n: number) => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
  if (half) {
    // Chaos: your bid was in somebody else's hands, and you played for theirs.
    return { made: half.asBidder > 0 && half.asHolder > 0, title: `${points(last.scoreDelta[you] ?? 0)} points`, sub: `Your bid ${points(half.asBidder)}, the hand you played ${points(half.asHolder)}` };
  }
  const won = last.tricksWon[you] ?? 0;
  return { made: won === bid, title: won === bid ? 'Bid made!' : `Missed by ${Math.abs(won - bid)}`, sub: `You bid ${bid} and won ${won || 'none'}${withPoints ? `: ${points(last.scoreDelta[you] ?? 0)} points` : ''}` };
}

/** The sign over the results. `party`: the bid came true just now. */
export function Ribbon({ title, sub, look = '', party = false }: { title: string; sub: string; look?: string; party?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!party) return;
    const t = setTimeout(() => ref.current && bidEffect(ref.current, 'made'), 160);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <h2 className={`ribbon ${look}`} ref={ref}>{title}<span className="ribbon-sub">{sub}</span></h2>;
}
