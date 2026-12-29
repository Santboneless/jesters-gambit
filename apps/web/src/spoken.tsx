// Somebody at the table speaks (D-099, D-102): the letters come one after the other, as if they were being said, instead of
// standing there all at once. The whole text is on the page from the start, what is still to come is only invisible (CSS),
// so the bubble has its size from the first moment and no line jumps. A screen reader gets the whole text once (D-144): every
// letter that comes is a change on the page, and it would read each of them.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { reducedMotion } from './art/motion.ts';

/** Milliseconds for a letter: a little faster than anybody reads, slow enough to watch them come. */
const LETTER_MS = 26;
/** He takes a breath after these. */
const BREATH: Record<string, number> = { '.': 230, '!': 230, '?': 230, '…': 230, ':': 150, ',': 90, ';': 90 };

type Part = string | { b: string };
const plain = (p: Part) => (typeof p === 'string' ? p : p.b);
/** The moment each letter is said, in ms. A breath only where a word ends: not in "3.5" or in the middle of "…". */
export function moments(text: string): number[] {
  let at = 0;
  return [...text].map((ch, i, all) => {
    const said = at;
    at += LETTER_MS + (/\s/.test(all[i + 1] ?? ' ') ? (BREATH[ch] ?? 0) : 0);
    return said;
  });
}

/**
 * `text`: what is said; `{ b: … }` is bold. `wait`: starts this much later. `all`: everything at once (the listener is
 * faster). `onSaid`: the last letter is out. Give it a `key` for every new sentence.
 */
export function Spoken({ text, wait = 0, all = false, onSaid }: { text: string | readonly Part[]; wait?: number; all?: boolean; onSaid?: () => void }) {
  const parts = typeof text === 'string' ? [text] : text;
  const whole = parts.map(plain).join('');
  const at = useMemo(() => moments(whole), [whole]);
  const [still] = useState(reducedMotion);
  const now = all || still;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (now) {
      setN(at.length);
      const t = setTimeout(() => onSaid?.(), 0);
      return () => clearTimeout(t);
    }
    let raf = 0;
    let start = 0;
    let shown = 0;
    const step = (t: number) => {
      start ||= t + wait;
      while (shown < at.length && at[shown]! <= t - start) shown++;
      setN(shown);
      if (shown < at.length) raf = requestAnimationFrame(step);
      else onSaid?.();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [at, now]); // eslint-disable-line react-hooks/exhaustive-deps
  // `n` counts letters as people see them ([...text]), so that no emoji is cut in half.
  let from = 0;
  return (
    <>
    <span className="spoken" aria-hidden="true">
      {parts.map((part, i) => {
        const letters = [...plain(part)];
        const k = Math.max(0, Math.min(letters.length, (now ? Infinity : n) - from));
        from += letters.length;
        const out = <><span className="said">{letters.slice(0, k).join('')}</span><span className="unsaid">{letters.slice(k).join('')}</span></>;
        return typeof part === 'string' ? <Fragment key={i}>{out}</Fragment> : <b key={i}>{out}</b>;
      })}
    </span>
    <span className="sr-only">{whole}</span>
    </>
  );
}
