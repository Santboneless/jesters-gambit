// After a round on the Road the damage is added up before your eyes (D-176): first what your bid was worth, then every
// keepsake in its turn, and at the end those that multiply. Quick, however many there are, and at once with less motion.
import { useEffect, useRef, useState } from 'react';
import type { Deed } from '@wizard/game-engine';
import { reducedMotion } from './art/motion.ts';
import { play } from './fx/audio.ts';

/** Longest pause between two of them, and the longest time for all. */
const STEP_MS = 190;
const ALL_MS = 1900;
const FIRST_MS = 420;

/** What the blow stands at after each of them, and at the end what the boss really lost: with its armour, its fury and its own missed bid. */
export function sums(base: number, deeds: readonly Deed[], total: number): number[] {
  let sum = base;
  const all = [base, ...deeds.map(({ hit = 0, times = 1 }) => (sum = Math.round((sum + hit) * times)))];
  all[all.length - 1] = total;
  return all;
}

/** `shown`: the number now; `at`: how many of the deeds are in it. `key`: another round, or the coin has changed it. */
export function useSum(base: number, deeds: readonly Deed[], total: number, key: string): { shown: number; at: number } {
  const [at, setAt] = useState(() => (reducedMotion() ? deeds.length : 0));
  const told = useRef('');
  useEffect(() => {
    // A candle that burns after all of it was added up: one line more, but nothing to count again.
    if (reducedMotion() || !deeds.length || told.current === key) return setAt(deeds.length);
    told.current = key;
    setAt(0);
    const pause = Math.min(STEP_MS, ALL_MS / deeds.length);
    const timers = deeds.map((d, i) => setTimeout(() => {
      setAt(i + 1);
      // Every one that multiplies sounds a little higher than the one before.
      if (d.times) play('chip', { rate: 1.1 + 0.12 * deeds.slice(0, i).filter((x) => x.times).length, volume: 0.9 });
      else if (d.hit) play('chip', { volume: 0.35 });
    }, FIRST_MS + i * pause));
    return () => { timers.forEach(clearTimeout); };
  }, [key, deeds.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const up = Math.min(at, deeds.length);
  return { shown: up === deeds.length ? total : sums(base, deeds, total)[up]!, at: up };
}
