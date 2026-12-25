// What both tables (table.tsx, extreme.tsx) do with cards that are played: a finished trick is held for a moment and then
// swept to its winner (D-016), who won it is said once its last card has landed (D-096), and everything has its sound (D-015).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { CompletedTrick, PlayedCard } from '@wizard/game-engine';
import { hitMs, showMs } from './art/moves.ts';
import { reducedMotion, useTimers } from './art/motion.ts';
import { play } from './fx/audio.ts';
import type { SampleName } from './fx/audio.ts';
import { quake, scoreEffect, shake } from './fx/cardfx.ts';
import { scoreTone } from './fx/synth.ts';
import { landings } from './feel.ts';
import { CARD_LAND_MS, TRICK_SAID_MS } from './shell.tsx';

/** How long a finished trick stays on the table before it is swept to its winner. */
const TRICK_HOLD_MS = 1500;
const TRICK_SWEEP_MS = 450;
/** The round's last trick stays this long before it is swept and the round summary shows. */
const END_HOLD_MS = 1200;
/** …but never less than the last card needs to land, play its show and be back in its card (up to 2.3 s, D-067). */
function holdFor(trick: CompletedTrick, least: number): number {
  const last = trick.cards.at(-1);
  return last && !reducedMotion() ? Math.max(least, CARD_LAND_MS - 60 + showMs(last.card) + 80) : least;
}

export type TrickShow = {
  /** The cards on the table. */
  cards: PlayedCard[];
  /** `held`: a finished trick that is still shown, so nobody can play yet. `last`: the same at the end of the round. */
  mode: 'current' | 'held' | 'last' | 'none';
  winner: string | null;
  /** The last card lies on the table: now the winner is shown and named. */
  said: boolean;
  sweeping: boolean;
  /** The round is over, but its last trick is still there: the results wait. */
  endHolding: boolean;
  /** The seats may show the round's points: its last trick isn't held any more. */
  settled: boolean;
  /** How long the round's last trick is held (0: the round was already over): the score sounds and coins wait for it. */
  endHoldMs: RefObject<number>;
};

/**
 * Which cards lie on the table. `playing`: tricks are being played; `ended`: the round is over. `waits`: a finished trick
 * stays as long as this is true (the Jester explains it, or its winner chooses a seal). `resume`: after a reload, show the
 * finished trick again, because somebody still has to decide something about it.
 */
export function useTrickShow({ round, phase, playing, ended, current, last, you, waits, resume = false }: {
  round: number;
  phase: string;
  playing: boolean;
  ended: boolean;
  current: PlayedCard[];
  last: CompletedTrick | null;
  /** Your tricks have a sound of their own. */
  you: string | null;
  waits: boolean;
  resume?: boolean;
}): TrickShow {
  // ---- finished trick: hold it on the table, then sweep it away ------------------------
  const lastKey = last ? `${round}:${last.cards.map((c) => c.card.id).join(',')}` : '';
  const [held, setHeld] = useState<{ key: string; trick: CompletedTrick; sweeping: boolean } | null>(null);
  const prevLastKey = useRef(resume ? '' : lastKey);
  const now = useRef({ waits, playing });
  now.current = { waits, playing };
  const later = useTimers();
  /** When the last finished trick came: a round that ends a while after it (a seal was chosen) doesn't hold it all over again. */
  const since = useRef(0);
  useLayoutEffect(() => { since.current = performance.now(); }, [lastKey]);
  useEffect(() => {
    if (lastKey === prevLastKey.current) return;
    prevLastKey.current = lastKey;
    if (!last || !playing) {
      setHeld(null);
      return;
    }
    const key = lastKey;
    const hold = holdFor(last, TRICK_HOLD_MS);
    setHeld({ key, trick: last, sweeping: false });
    if (you && last.winner === you) play('trick-won', { delay: hold - 300 }); // as the last character goes back in
    const sweep = () => {
      if (now.current.waits) return later(sweep, 150);
      if (!now.current.playing) return; // the round has ended meanwhile: swept below
      setHeld((h) => (h?.key === key ? { ...h, sweeping: !reducedMotion() } : h));
      play('sweep', { volume: 0.7 });
      later(() => setHeld((h) => (h?.key === key ? null : h)), TRICK_SWEEP_MS);
    };
    later(sweep, hold);
  }, [lastKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- end of a round: the last trick is held and swept like any other, then the summary shows ----
  // (only when the round ends while you watch; after a reload the summary shows at once)
  const [endHold, setEndHold] = useState<'hold' | 'sweep' | 'done' | null>(null);
  const wasPlaying = useRef(playing);
  const endHoldMs = useRef(0);
  // A layout effect: the summary must not flash for one frame before the hold starts.
  useLayoutEffect(() => {
    const was = wasPlaying.current;
    wasPlaying.current = playing;
    if (was && ended && last) {
      setEndHold('hold');
      const hold = Math.max(0, holdFor(last, END_HOLD_MS) - (performance.now() - since.current));
      endHoldMs.current = hold;
      later(() => setEndHold(reducedMotion() ? 'done' : 'sweep'), hold);
      later(() => setEndHold('done'), hold + TRICK_SWEEP_MS);
    } else {
      endHoldMs.current = 0;
      if (!ended) setEndHold(null);
    }
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // The round has ended just now and the layout effect above hasn't run yet: already holding. (Without this the results
  // were there for one render and gone again, and in boss battles the last round's blow was shown a second time.)
  const justEnded = ended && endHold === null && wasPlaying.current && !!last;
  const endHolding = ended && (justEnded || endHold === 'hold' || endHold === 'sweep');

  let cards = current;
  let mode: TrickShow['mode'] = 'current';
  let winner: string | null = null;
  if (current.length === 0) {
    if (held && playing) {
      cards = held.trick.cards;
      mode = 'held';
      winner = held.trick.winner;
    } else if (playing && last && lastKey !== prevLastKey.current) {
      // Just finished, and not held yet (the effect above runs after this render). Without this the cards would be
      // gone for a moment and come back as new ones, and every character would play its show again.
      cards = last.cards;
      mode = 'held';
      winner = last.winner;
    } else if (ended && last && endHold !== 'done') {
      cards = last.cards;
      mode = 'last';
      winner = last.winner;
    } else mode = 'none';
  }

  // A finished trick: who won it is shown and said once its last card lies on the table, not while it is in the air. (The
  // words used to come first, and the gold tag was still on somebody else's card.)
  const doneKey = winner ? lastKey : '';
  const [saidKey, setSaidKey] = useState('');
  useEffect(() => {
    if (!doneKey) return;
    const t = setTimeout(() => setSaidKey(doneKey), TRICK_SAID_MS);
    return () => clearTimeout(t);
  }, [doneKey]);

  return {
    cards, mode, winner, said: saidKey === doneKey, endHolding, settled: endHold !== 'hold', endHoldMs,
    sweeping: (!!held?.sweeping && mode === 'held') || (endHold === 'sweep' && mode === 'last'),
  };
}

/** A card that newly appears on the table: its sound, its rank's voice and its particle effect. */
export function useCardLanding(cards: PlayedCard[], table: RefObject<HTMLElement | null>): void {
  const later = useTimers();
  const ids = cards.map((pc) => pc.card.id).join(',');
  const seenIds = useRef(new Set(cards.map((pc) => pc.card.id)));
  useEffect(() => {
    const fresh = cards.filter((pc) => !seenIds.current.has(pc.card.id));
    seenIds.current = new Set(cards.map((pc) => pc.card.id));
    fresh.forEach((pc, i) => {
      later(() => play('play', { land: CARD_LAND_MS }), i * 200);
      // It lands, and its character comes out with its effects and its sound (LivingCard); the table shakes at the blow.
      const force = quake(pc.card);
      if (force) later(() => shake(table.current, force === 2), CARD_LAND_MS - 60 + hitMs(pc.card));
    });
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A new round: shuffle, then a tap as each of your cards lands (feel.ts); of many cards not every one. */
export function dealSounds(round: number, deal: Parameters<typeof landings>[0]): void {
  if (round === 1) play('round-start', { delay: 1200 });
  play('shuffle');
  const lands = landings(deal);
  const taps = Math.min(lands.length, 6); // of many cards six, from the first to the last
  for (let i = 0; i < taps; i++) play('deal', { delay: Math.max(0, lands[Math.round((i * (lands.length - 1)) / Math.max(1, taps - 1))]! - 60), rate: 0.95 + Math.random() * 0.1 });
}

/**
 * Round end: a jingle, coins or a sad slide, and coins or smoke over every seat (at the first of `spots` that is on
 * screen). `good`: how it went for you. `heldMs`: the last trick is still held that long.
 */
export function roundEndEffects({ table, heldMs, jingle, good, seats, spots, later }: {
  table: RefObject<HTMLElement | null>;
  heldMs: number;
  jingle: SampleName;
  good: boolean;
  seats: readonly { id: string; good: boolean; /** The sound of points coming in. */ chip: boolean }[];
  spots: readonly string[];
  later: (fn: () => void, ms: number) => void;
}): void {
  const wait = Math.max(0, heldMs - 300);
  play(jingle, { delay: 300 + wait });
  if (good) play('coins', { delay: 700 + wait });
  scoreTone(good, wait);
  seats.forEach((p, i) => later(() => {
    const seat = table.current?.querySelector(`[data-seat="${p.id}"]`);
    const r = spots.map((s) => seat?.querySelector(s)?.getBoundingClientRect()).find((b) => b?.width);
    if (!r) return;
    scoreEffect(r.left + r.width / 2, r.top + r.height * 0.4, p.good);
    if (p.chip) play('chip', { volume: 0.5, rate: 0.9 + i * 0.05 });
  }, 500 + wait + i * 120));
}
