// Somebody at the table speaks (D-099): the words come one after the other, as if they were being said, instead of standing
// there all at once. The whole text is on the page from the start and only becomes visible bit by bit (CSS), so the bubble
// has its size from the first moment, no line jumps, and a screen reader reads it in one go.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { reducedMotion } from './art/motion.ts';

/** Milliseconds for a letter: clearly faster than anybody reads, slow enough to be seen. */
const LETTER_MS = 17;
/** He takes a breath after these. */
const BREATH: Record<string, number> = { '.': 230, '!': 230, '?': 230, ':': 160, ',': 90, ';': 90 };

type Part = string | { b: string };
type Bit = { text: string; at: number };
/** The text in small pieces, a word or half a long one, with the moment each of them is said; part by part. */
export function bits(parts: readonly Part[]): { parts: Bit[][]; end: number } {
  let at = 0;
  const out = parts.map((part) => {
    const said: Bit[] = [];
    for (const word of (typeof part === 'string' ? part : part.b).match(/\s*\S+\s*$|\s*\S+/g) ?? []) {
      const cut = word.trim().length > 7 ? Math.ceil(word.length / 2) : word.length;
      for (const text of [word.slice(0, cut), word.slice(cut)]) {
        if (!text) continue;
        said.push({ text, at });
        at += text.length * LETTER_MS;
      }
      at += BREATH[word.trim().at(-1) ?? ''] ?? 0;
    }
    return said;
  });
  return { parts: out, end: at };
}

/**
 * `text`: what is said; `{ b: … }` is bold. `wait`: starts this much later. `all`: everything at once (the listener is
 * faster). `onSaid`: the last word is out. Give it a `key` for every new sentence.
 */
export function Spoken({ text, wait = 0, all = false, onSaid }: { text: string | readonly Part[]; wait?: number; all?: boolean; onSaid?: () => void }) {
  const parts = typeof text === 'string' ? [text] : text;
  const said = useMemo(() => bits(parts), [JSON.stringify(parts)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [still] = useState(reducedMotion);
  const now = all || still;
  useEffect(() => {
    const t = setTimeout(() => onSaid?.(), now ? 0 : wait + said.end);
    return () => clearTimeout(t);
  }, [said, now]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={now ? 'spoken all' : 'spoken'}>
      {said.parts.map((part, i) => {
        const words = part.map((b, j) => <span key={j} className="said" style={{ animationDelay: `${wait + b.at}ms` }}>{b.text}</span>);
        return typeof parts[i] === 'string' ? <Fragment key={i}>{words}</Fragment> : <b key={i}>{words}</b>;
      })}
    </span>
  );
}
