// Small animation helpers, and how much moves at all: as the device says, or as the player has chosen in Settings (D-170).
// Whatever moves asks `reducedMotion()`; in the styles its quiet version stands under `:root.calm`, never in a media query.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { storage } from '../platform.ts';

/** `device`: as the computer or phone is set. */
export type Motion = 'device' | 'all' | 'less';
export const MOTION_KEY = 'jg-motion';
const query = () => (typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)'));
const ASKED = query();
/**
 * Only to hear of a change. Chrome doesn't tell one that was asked just before it would have told it, and with everything that moves
 * ASKED is asked in every frame: now and then the page stayed as it was.
 */
const TOLD = query();
const saved = (): Motion => { const m = storage.get(MOTION_KEY); return m === 'all' || m === 'less' ? m : 'device'; };
let motion = saved();
const watchers = new Set<() => void>();
/** What the device wants, whatever was chosen here. */
export const deviceIsCalm = (): boolean => !!ASKED?.matches;
export const reducedMotion = (): boolean => (motion === 'device' ? deviceIsCalm() : motion === 'less');
export const chosenMotion = (): Motion => motion;
const tell = () => {
  document.documentElement.classList.toggle('calm', reducedMotion());
  for (const w of watchers) w();
};
export function setMotion(to: Motion): void {
  motion = to;
  if (to === 'device') storage.remove(MOTION_KEY);
  else storage.set(MOTION_KEY, to);
  tell();
}
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const useMotion = (): Motion => useSyncExternalStore(watch, chosenMotion);
/** The same, for whoever draws something else when it changes. */
export const useCalm = (): boolean => useSyncExternalStore(watch, reducedMotion);
if (typeof document !== 'undefined') {
  tell();
  TOLD?.addEventListener('change', tell);
  window.addEventListener('storage', (e) => { if (e.key === MOTION_KEY || e.key === null) { motion = saved(); tell(); } });
}

/** Animates a number from its previous value to `target` (ease-out), e.g. for scores. */
export function useCountUp(target: number, ms = 1000): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (from === target || reducedMotion()) {
      current.current = target;
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, t - t0) / ms); // the first picture may be older than t0: the number would step back
      const eased = 1 - Math.pow(1 - k, 3);
      const v = Math.round(from + (target - from) * eased);
      current.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

/** True for `ms` after `key` changes (and on first render if `onMount`), e.g. to play a deal animation. */
export function usePulse(key: unknown, ms: number, onMount = false): boolean {
  const [on, setOn] = useState(false);
  const first = useRef(true);
  // (A layout effect: otherwise the new hand lies there for one picture before it is dealt.)
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      if (!onMount) return;
    }
    if (reducedMotion()) return;
    setOn(true);
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [key, ms, onMount]);
  return on;
}

/**
 * Schedules callbacks that only run while the component is mounted.
 * (Safe with React StrictMode, which mounts, unmounts and re-mounts in development.)
 */
export function useTimers() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (fn: () => void, ms: number) => {
    setTimeout(() => {
      if (alive.current) fn();
    }, ms);
  };
}
