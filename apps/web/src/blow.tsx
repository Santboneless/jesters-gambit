// The blow at the end of a round, on the table and before the results (D-181, D-183), so that nothing gives away how it ends:
// your damage stands in the middle; every keepsake that has something to do with it hops in your bag and flies into the number,
// each × harder than the one before; then the number flies to the boss, and in the same moment his to you. roadsum.ts says
// when and what is heard, force.ts how much of everything (D-209), BattleBar in boss.tsx what the life bars do.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import './blow.css';
import { embers, gather } from './fx/cardfx.ts';
import { tremble } from './fx/tremble.ts';
import { duckMusic } from './fx/audio.ts';
import { hitSound } from './fx/synth.ts';
import { useCountUp } from './art/motion.ts';
import { useKeys } from './keys.ts';
import { big } from './numbers.ts';
import { breathOf, heatOf, kickOf, sizeOf, towards } from './force.ts';
import { FLY_MS, STRIKE_MS, counts, score, sums, timing } from './roadsum.ts';
import type { RoundBlow } from './roadsum.ts';

type Point = { x: number; y: number };
const middle = (e: Element): Point => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
/** This flies from one place to another: a number, or a keepsake with what it does. `stays`: it sticks where it hit for so long, and bursts. */
function fly(e: HTMLElement, a: Point, b: Point, ms: number, { size = 0, grow = 1, high = 0, stays = 0 } = {}): void {
  e.setAttribute('aria-hidden', 'true');
  Object.assign(e.style, { left: `${a.x}px`, top: `${a.y}px`, ...(size ? { fontSize: `${size}px` } : {}) });
  document.body.append(e);
  const at = (x: number, y: number, z: number) => `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${z})`;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const all = stays ? ms + stays + 90 : ms;
  const there = Math.min(0.98, ms / all);
  const anim = e.animate([
    { transform: at(0, 0, 1), easing: 'ease-in' }, { transform: at(dx * 0.4, dy * 0.4 - high, 1 + (grow - 1) * 0.6), offset: 0.55 * there }, { transform: at(dx, dy, grow), opacity: 1, offset: there },
    ...(stays ? [{ transform: at(dx, dy, grow * 1.04), opacity: 1, offset: (ms + stays) / all }] : []), { transform: at(dx, dy, stays ? grow * 1.5 : grow), opacity: 0 },
  ], { duration: all });
  const gone = () => e.remove();
  anim.onfinish = gone;
  setTimeout(gone, all + 400);
}
/** The number, as hot as it is; `data-n`: what glows in it from a million on is painted over it. */
const number = (n: number, className = ''): HTMLElement => { const e = Object.assign(document.createElement('b'), { className: `blow-flies number ${className || `hot${heatOf(n)}`}`, textContent: `−${big(n)}` }); e.dataset['n'] = e.textContent!; e.style.setProperty('--wide', '18px'); return e; };
/** A keepsake with what it does, as it stands in the results. */
function thing(of: Element): HTMLElement {
  const e = Object.assign(document.createElement('ul'), { className: 'deeds blow-flies' });
  e.append(of.cloneNode(true));
  return e;
}

/** The number swells and falls back. */
function pump(e: HTMLElement | null, much: number): void {
  e?.animate([{ transform: 'none' }, { transform: `scale(${1 + much}) rotate(${-much * 7}deg)`, offset: 0.3 }, { transform: `scale(${1 - much / 5})`, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
}
/** The n-th × hits it: harder every time, and the harder the more it is now. `space`: so long until the next one; many quick ones kick less. */
function strike(e: HTMLElement | null, n: number, now: number, space: number): void {
  if (!e) return;
  const force = sizeOf(now) + Math.min(1.5, 0.3 * n);
  pump(e, Math.min(0.6, 0.2 + 0.07 * force));
  embers(e, now, space < 150 ? force / 2 : force);
  const kick = kickOf(force);
  tremble(e.closest('.table'), space < 150 ? { ...kick, far: kick.far / 2 } : kick);
}

/** So much larger the number stands there the more it is. */
const growth = (size: number): number => 1 + 0.45 * towards(size, 6);

/** `children`: the keepsakes with what they did, in the order of `parts`; they are only seen when they fly. */
export function BlowStage({ blow, children, onLand, onDone }: { blow: RoundBlow; children?: ReactNode; /** `quick`: somebody has seen enough. */ onLand: (quick: boolean) => void; onDone: () => void }) {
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
  const land = (quick = false) => { if (!over.current.landed) { over.current.landed = true; setThrown(true); now.current.onLand(quick); } };
  const done = () => { land(true); if (!over.current.done) { over.current.done = true; now.current.onDone(); } };
  const when = useRef(timing(blow)).current;
  const all = sums(blow);
  const size = sizeOf(total);
  useEffect(() => {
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
    const breath = breathOf(size);
    const timers = parts.flatMap((p, i) => {
      if (!counts(p)) return [setTimeout(() => send(i, spot('.life.you .life-bar'), STRIKE_MS), when.goes)];
      const k = real.indexOf(p);
      const n = p.times ? ++times : 0;
      return [
        setTimeout(() => send(i, sum.current, FLY_MS), when.at[k]! - FLY_MS),
        setTimeout(() => {
          setAt(k + 1);
          if (n) strike(sum.current, n, all[k + 1]!, (when.at[k + 1] ?? Infinity) - when.at[k]!); else pump(sum.current, 0.1);
        }, when.at[k]),
      ];
    });
    timers.push(
      ...score(blow).map((x) => setTimeout(() => hitSound(x.name, x.volume, x.pitch, x.tier), x.after)),
      // A huge one holds its breath first: the room gets darker, light runs into the number, and the music is all but gone.
      setTimeout(() => {
        if (breath < 30 || !sum.current) return;
        const long = when.goes - when.draws;
        duckMusic(0.12, (when.lands - when.draws + when.stop) / 1000 + 0.35);
        gather(sum.current, total, size, long);
        sum.current.animate([{ transform: 'none' }, { transform: `scale(${1 - 0.1 * towards(size, 5)})` }], { duration: long * 0.75, delay: long * 0.25, easing: 'ease-in', fill: 'forwards' });
        const [deep, whole] = [0.62 * towards(size - 2, 4), when.ends - when.draws];
        root.current?.querySelector('.blow-dark')?.animate([{ opacity: 0 }, { opacity: deep, offset: (when.goes - when.draws) / whole }, { opacity: deep, offset: (when.lands + when.stop - when.draws) / whole }, { opacity: 0, offset: Math.min(1, (when.lands + when.stop + 450 - when.draws) / whole) }, { opacity: 0 }], { duration: whole });
      }, when.draws + 40),
      setTimeout(() => {
        const [face, you] = [spot('.battle-face'), spot('.life.you .life-bar')];
        const px = sum.current ? parseFloat(getComputedStyle(sum.current).fontSize) : 40;
        if (total && sum.current && face) fly(number(total), middle(sum.current), middle(face), STRIKE_MS, { size: px * growth(size), grow: 0.8, stays: when.stop });
        if (hurt && face && you) fly(number(hurt, 'his'), middle(face), middle(you), STRIKE_MS, { size: px * 0.6, grow: 1.1, stays: when.stop });
        setThrown(true);
      }, when.goes),
      setTimeout(() => land(), when.lands),
      // What has kept something from you, or gives you something back, is heard after the blow.
      setTimeout(() => { if (parts.some((p) => (p.hurt ?? 0) < 0)) hitSound('ward', 0.7); if (parts.some((p) => p.heal)) hitSound('mend', 0.7); }, when.lands + when.stop + 130),
      setTimeout(done, when.ends),
    );
    pump(sum.current, 0.35);
    return () => timers.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A click, Space or Enter: it lands at once, and the results come.
  useKeys({ Space: done, Enter: done });
  const turn = real[at - 1];
  /** It runs up to where it stands. */
  const shown = useCountUp(at ? all[at]! : base, when.rolls[at - 1] ?? 140);
  return (
    <div className="blow-stage" ref={root} onClick={done} aria-hidden="true">
      <i className="blow-dark" />
      <span className={`blow-word ${thrown ? 'thrown' : ''}`} key={at}>{turn?.name ?? blow.word ?? 'Your damage'}</span>
      <b ref={sum} className={`sum hot${heatOf(shown)} ${thrown ? 'thrown' : ''}`} style={{ '--grow': growth(sizeOf(shown)).toFixed(3), '--wide': `${Math.round(6 * Math.max(0, sizeOf(shown) - 4) ** 0.8 + 6)}px` } as CSSProperties} data-n={big(shown)}>{big(shown)}</b>
      <ul className="deeds blow-parts" ref={list}>{children}</ul>
    </div>
  );
}
