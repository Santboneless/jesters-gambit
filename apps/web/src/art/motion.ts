// Small animation helpers. Everything respects the player's "reduce motion" setting.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function reducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      const k = Math.min(1, (t - t0) / ms);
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
