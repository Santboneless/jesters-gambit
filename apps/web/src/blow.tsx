// The blow at the end of a round, on the table and before the results (D-181, D-183), so that nothing gives away how it ends:
// your damage stands in the middle; every keepsake that has something to do with it hops in your bag and flies into the number,
// each × harder than the one before; then the number flies to the boss, and in the same moment his to you. roadsum.ts says
// when, BattleBar in boss.tsx what the life bars do.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import './blow.css';
import { embers } from './fx/cardfx.ts';
import { duckMusic } from './fx/audio.ts';
import { hitSound } from './fx/synth.ts';
import { useCountUp } from './art/motion.ts';
import { useKeys } from './keys.ts';
import { big } from './numbers.ts';
import { FLY_MS, STRIKE_MS, counts, heard, passed, stepUp, sums, timing } from './roadsum.ts';
import type { RoundBlow } from './roadsum.ts';

type Point = { x: number; y: number };
const middle = (e: Element): Point => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
/** This flies from one place to another: a number, or a keepsake with what it does. */
function fly(e: HTMLElement, a: Point, b: Point, ms: number, { size = 0, grow = 1, high = 0 } = {}): void {
  e.setAttribute('aria-hidden', 'true');
  Object.assign(e.style, { left: `${a.x}px`, top: `${a.y}px`, ...(size ? { fontSize: `${size}px` } : {}) });
  document.body.append(e);
  const at = (x: number, y: number, z: number) => `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${z})`;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const anim = e.animate([{ transform: at(0, 0, 1) }, { transform: at(dx * 0.4, dy * 0.4 - high, 1 + (grow - 1) * 0.6), offset: 0.5 }, { transform: at(dx, dy, grow), opacity: 1, offset: 0.98 }, { transform: at(dx, dy, grow), opacity: 0 }], { duration: ms, easing: 'ease-in' });
  const gone = () => e.remove();
  anim.onfinish = gone;
  setTimeout(gone, ms + 400);
}
const number = (n: number, className = ''): HTMLElement => Object.assign(document.createElement('b'), { className: `blow-flies number ${className}`, textContent: `−${big(n)}` });
/** A keepsake with what it does, as it stands in the results. */
function thing(of: Element): HTMLElement {
  const e = Object.assign(document.createElement('ul'), { className: 'deeds blow-flies' });
  e.append(of.cloneNode(true));
  return e;
}

/** So long the number runs before it stands again: as long as `climb` is heard, and shorter than the pause before the next one. */
const ROLL_MS = 140;
/** The number swells and falls back. */
function pump(e: HTMLElement | null, much: number): void {
  e?.animate([{ transform: 'none' }, { transform: `scale(${1 + much}) rotate(${-much * 7}deg)`, offset: 0.3 }, { transform: `scale(${1 - much / 5})`, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
}
/** The n-th × hits it: harder every time. */
function strike(e: HTMLElement | null, n: number): void {
  if (!e) return;
  pump(e, Math.min(0.6, 0.24 + 0.07 * n));
  embers(e, n);
  const far = Math.min(7, 1.5 * n);
  if (n > 1) e.closest('.table')?.querySelector('.arena')?.animate([0, 1, -0.8, 0.5, -0.25, 0].map((k) => ({ translate: `${k * far * (n % 2 ? 1 : -1)}px ${k * far * 0.6}px` })), { duration: 240 });
}

/** `children`: the keepsakes with what they did, in the order of `parts`; they are only seen when they fly. */
export function BlowStage({ blow, children, onLand, onDone }: { blow: RoundBlow; children?: ReactNode; onLand: () => void; onDone: () => void }) {
  const { base, parts, total, hurt } = blow;
  const real = parts.filter(counts);
  const [at, setAt] = useState(0);
  const [thrown, setThrown] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const sum = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const over = useRef({ landed: false, done: false });
  const now = useRef({ onLand, onDone });
  now.current = { onLand, onDone };
  const land = () => { if (!over.current.landed) { over.current.landed = true; setThrown(true); now.current.onLand(); } };
  const done = () => { land(); if (!over.current.done) { over.current.done = true; now.current.onDone(); } };
  useEffect(() => {
    const when = timing(blow);
    const table = root.current?.closest('.table');
    const spot = (sel: string) => table?.querySelector<HTMLElement>(sel) ?? null;
    const item = (i: number) => list.current?.children[i] as HTMLElement | undefined;
    /** Where it comes from: its place in your bag (or among what you use), or the boss's face. */
    const home = (i: number) => (parts[i]!.id ? spot(`.beside-hand [data-keep="${parts[i]!.id}"], .beside-hand [data-id="${parts[i]!.id}"]`) : spot(parts[i]!.seat ? `[data-seat="${parts[i]!.seat}"]` : '.battle-face'));
    const hop = (e: HTMLElement | null, z: number) => e?.animate([{ transform: 'none', filter: 'none' }, { transform: `translateY(-12px) scale(${z}) rotate(-4deg)`, filter: 'brightness(1.12)', offset: 0.35 }, { transform: 'translateY(2px) scale(0.97)', offset: 0.75 }, { transform: 'none', filter: 'none' }], { duration: 380, easing: 'ease-out' });
    /** It sets off for `to`. */
    const send = (i: number, to: Element | null, ms: number) => {
      const [from, what] = [home(i), item(i)];
      hop(from, parts[i]!.times ? 1.35 : 1.18);
      if (from && what && to) fly(thing(what), middle(from), middle(to), ms, { size: parseFloat(getComputedStyle(what).fontSize), grow: parts[i]!.times ? 1.5 : 1.15, high: 46 });
    };
    duckMusic(0.55, when.lands / 1000 + 0.3);
    let times = 0;
    const [sound, all] = [heard(parts), sums(blow)];
    if (base) hitSound('sum', 0.8);
    const timers = parts.flatMap((p, i) => {
      if (!counts(p)) return [setTimeout(() => send(i, spot('.life.you .life-bar'), STRIKE_MS), when.goes)];
      const k = real.indexOf(p);
      const n = p.times ? ++times : 0;
      return [
        setTimeout(() => send(i, sum.current, FLY_MS), when.at[k]! - FLY_MS),
        setTimeout(() => {
          setAt(k + 1);
          const { name, volume, pitch } = sound[k]!;
          hitSound(name, volume, pitch);
          if (n) { hitSound('climb', Math.min(1, 0.6 + 0.1 * n), pitch); strike(sum.current, n); } else pump(sum.current, 0.1);
          const mark = passed(all[k]!, all[k + 1]!);
          if (mark) hitSound('mark', 0.9, stepUp(Math.log10(mark) - 2));
        }, when.at[k]),
      ];
    });
    timers.push(
      setTimeout(() => {
        if (total) hitSound('wind', Math.min(1, 0.55 + 0.1 * times));
        const [face, you] = [spot('.battle-face'), spot('.life.you .life-bar')];
        const size = sum.current ? parseFloat(getComputedStyle(sum.current).fontSize) : 40;
        if (total && sum.current && face) fly(number(total), middle(sum.current), middle(face), STRIKE_MS, { size, grow: 0.8 });
        if (hurt && face && you) fly(number(hurt, 'his'), middle(face), middle(you), STRIKE_MS, { size: size * 0.6, grow: 1.1 });
        setThrown(true);
      }, when.goes),
      setTimeout(land, when.lands),
      // What has kept something from you, or gives you something back, is heard after the blow.
      setTimeout(() => { if (parts.some((p) => (p.hurt ?? 0) < 0)) hitSound('ward', 0.7); if (parts.some((p) => p.heal)) hitSound('mend', 0.7); }, when.lands + 130),
      setTimeout(done, when.ends),
    );
    pump(sum.current, 0.35);
    return () => timers.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A click, Space or Enter: it lands at once, and the results come.
  useKeys({ Space: done, Enter: done });
  const heat = Math.min(4, real.slice(0, at).filter((p) => p.times).length);
  const turn = real[at - 1];
  /** It runs up to where it stands. */
  const shown = useCountUp(at ? sums(blow)[at]! : base, ROLL_MS);
  return (
    <div className="blow-stage" ref={root} onClick={done} aria-hidden="true">
      <span className={`blow-word ${thrown ? 'thrown' : ''}`} key={at}>{turn?.name ?? blow.word ?? 'Your damage'}</span>
      <b ref={sum} className={`sum heat${heat} ${thrown ? 'thrown' : ''}`}>{big(shown)}</b>
      <ul className="deeds blow-parts" ref={list}>{children}</ul>
    </div>
  );
}
