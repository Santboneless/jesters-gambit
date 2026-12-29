// The blow at the end of a round, as you see it (D-181): the number grows (roadsum.ts), every × flies into it and shakes it a
// little harder than the one before, and then it flies up to the boss. The life bars wait for it (BattleBar in boss.tsx).
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import './blow.css';
import { reducedMotion } from './art/motion.ts';
import { embers } from './fx/cardfx.ts';
import { play } from './fx/audio.ts';
import { hitSound } from './fx/synth.ts';
import { big } from './numbers.ts';
import { FLY_MS, STRIKE_MS, sums, timing } from './roadsum.ts';
import type { Part } from './roadsum.ts';

/** `fresh`: this round's blow hasn't landed yet. `land`: now it has. */
export const Blow = createContext<{ fresh: boolean; land: () => void }>({ fresh: false, land: () => {} });

const middle = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
/** A copy of it flies from one place to another: a number, or a keepsake with its × (`kept`: as it looks in its list). */
function fly(from: HTMLElement, to: Element, ms: number, { grow = 1, high = 0, kept = false } = {}): void {
  const [a, b] = [middle(from), middle(to)];
  const e = kept ? document.createElement('ul') : (from.cloneNode(true) as HTMLElement);
  if (kept) e.append(from.cloneNode(true));
  e.removeAttribute('aria-label');
  e.setAttribute('aria-hidden', 'true');
  e.className = kept ? 'deeds blow-flies' : 'blow-flies number';
  // (Zoomed parts of the page: as large as it really is there.)
  const size = parseFloat(getComputedStyle(from).fontSize) * (from.getBoundingClientRect().height / (from.offsetHeight || 1) || 1);
  Object.assign(e.style, { left: `${a.x}px`, top: `${a.y}px`, fontSize: `${size}px`, minWidth: '0' });
  document.body.append(e);
  const at = (x: number, y: number, z: number) => `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${z})`;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const anim = e.animate([{ transform: at(0, 0, 1) }, { transform: at(dx * 0.4, dy * 0.4 - high, 1 + (grow - 1) * 0.6), offset: 0.5 }, { transform: at(dx, dy, grow), opacity: 1, offset: 0.98 }, { transform: at(dx, dy, grow), opacity: 0 }], { duration: ms, easing: 'ease-in' });
  const gone = () => e.remove();
  anim.onfinish = gone;
  setTimeout(gone, ms + 400);
}

/**
 * What the round did to the boss. `parts`: what comes to it one after the other; `tiles`: where each of them stands, drawn by
 * the caller below (`at`: so many have had their turn; `on`: this one has it now). `now`: it lands at once.
 */
export function useBlow({ base, parts, total, now = false }: { base: number; parts: readonly Part[]; total: number; now?: boolean }) {
  const { fresh, land } = useContext(Blow);
  const quiet = !fresh || reducedMotion();
  const [at, setAt] = useState(() => (quiet ? parts.length : 0));
  const [gone, setGone] = useState(quiet);
  const number = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const landed = useRef(quiet);
  const landing = useRef(land);
  landing.current = land;
  const end = () => { landed.current = true; setAt(parts.length); setGone(true); landing.current(); };
  useEffect(() => {
    if (landed.current) return;
    const { counts, goes, lands } = timing(parts, total);
    const tile = (i: number) => list.current?.children[i] as HTMLElement | undefined;
    let times = 0;
    const timers = parts.flatMap((p, i) => {
      const n = p.times ? ++times : 0;
      return [
        setTimeout(() => {
          const from = p.times ? tile(i) : tile(i)?.querySelector<HTMLElement>('.pos, .neg');
          if (from && number.current && (p.times || p.hit)) fly(from, number.current, FLY_MS, { high: p.times ? 26 : 10, kept: !!p.times });
        }, counts[i]! - FLY_MS),
        setTimeout(() => {
          setAt(i + 1);
          if (n) {
            hitSound('times', Math.min(1, 0.7 + 0.08 * n), 2 ** (Math.min(12, 2 * (n - 1)) / 12));
            strike(number.current, n);
          } else if (p.hit) { play('chip', { volume: 0.35 }); pump(number.current, 0.12); }
        }, counts[i]),
      ];
    });
    timers.push(
      setTimeout(() => {
        const face = number.current?.closest('.table')?.querySelector('.battle-face');
        if (total && number.current && face) fly(number.current, face, STRIKE_MS, { grow: 1.5 });
      }, goes),
      setTimeout(end, lands),
    );
    return () => timers.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The coin or the hourglass (they only change what came of it), and whoever goes on: nothing to wait for any more.
  useLayoutEffect(() => { if (landed.current || now) end(); }, [fresh, now]); // eslint-disable-line react-hooks/exhaustive-deps
  // Gone before it landed: somebody went on. (Not yet in the cleanup: in development everything is mounted twice.)
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; setTimeout(() => { if (!here.current && !landed.current) landing.current(); }); }; }, []);
  const up = gone ? parts.length : Math.min(at, parts.length);
  const heat = Math.min(4, parts.slice(0, up).filter((p) => p.times).length);
  return { number, list, at: up, adding: !gone, heat, shown: up === parts.length ? total : sums(base, parts, total)[up]! };
}

/** The number swells and falls back: only as a picture, nothing around it moves (D-085). */
function pump(e: HTMLElement | null, much: number): void {
  e?.animate([{ transform: 'none' }, { transform: `scale(${1 + much}) rotate(${-much * 7}deg)`, offset: 0.3 }, { transform: `scale(${1 - much / 5})`, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
}
/** The n-th × hits it: harder every time. */
function strike(e: HTMLElement | null, n: number): void {
  if (!e) return;
  pump(e, Math.min(0.75, 0.3 + 0.09 * n));
  embers(e, n);
  const far = Math.min(7, 1.5 * n);
  if (n > 1) e.closest('.overlay-panel')?.animate([0, 1, -0.8, 0.5, -0.25, 0].map((k) => ({ translate: `${k * far * (n % 2 ? 1 : -1)}px ${k * far * 0.6}px` })), { duration: 240 });
}

/** The number itself. */
export function BlowNumber({ blow: { number, shown, adding, heat }, total }: { blow: ReturnType<typeof useBlow>; total: number }): ReactNode {
  return <b ref={number} className={`sum ${total ? 'pos' : ''} ${adding ? 'adding' : ''} heat${heat}`} style={{ minWidth: `${big(total).length + 1}ch` }} aria-label={total ? `−${big(total)}` : '0'}>{shown ? `−${big(shown)}` : 0}</b>;
}
