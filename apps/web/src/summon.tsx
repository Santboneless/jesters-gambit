// The Sorcerer's own entrance (D-075). `appear`: the cards of all who have lost to him fly in, circle faster and faster over a
// magic circle and burn up in one light, and he steps out of it, no card around him (D-205). `rise`: his second life in the middle of a battle.
// The night, the circle, the light and the lightning are painted on one coarse grid (whole pixels, like the cards);
// the cards are the game's own.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Card } from '@wizard/game-engine';
import { LivingFigure } from './art/LivingFigure.tsx';
import { PixelCard } from './art/PixelCard.tsx';
import { reducedMotion } from './art/motion.ts';
import { summonSound } from './fx/cardsounds.ts';
import { useKeys } from './keys.ts';

const WIZARD_CARD: Card = { id: 'boss-wizard', kind: 'wizard' };
/** ms: the flash that brings him, and when his words and the buttons are there. */
const APPEAR = { flash: 3300, words: 4900, end: Infinity };
const RISE = { flash: 750, words: 1500, end: 4300 };

const VIOLET = ['#ffffff', '#e3d0ff', '#b18af0', '#7a4cff', '#442b74'] as const;
const GOLD = ['#fffbe0', '#ffe27a', '#f2b632'] as const;
const TAU = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, t: number) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; ramp: readonly string[] };
type Bolt = { pts: [number, number][]; born: number };

/** So many cards fit on one ring. With more there is a second one inside it, which turns the other way (D-196: there are sixteen). */
const RING = 10;
/** Where card i of n is at time t: on a tilted ring that turns faster and faster and closes at the flash. */
function orbit(i: number, n: number, t: number, w: number, h: number) {
  // The last one is there at the same time, however many there are.
  const start = 350 + i * Math.min(130, 1040 / Math.max(1, n - 1));
  const inside = i >= RING;
  const [at, of, way, near] = inside ? [i - RING, n - RING, -1, 0.5] : [i, Math.min(n, RING), 1, 1];
  const flash = APPEAR.flash;
  const inn = smooth(start, start + 620, t);
  const close = smooth(flash - 850, flash - 40, t);
  const turn = way * ((at / of) * TAU + 0.0006 * t + 5.4 * Math.pow(clamp(t / flash), 3.2) * 2.2);
  const r = near * Math.min(w * 0.4, h * 0.46) * (1 - close) * (2.6 - 1.6 * inn);
  const depth = Math.sin(turn);
  // On the inner ring they are a little smaller, and lie between those in front and those behind.
  return { x: w / 2 + Math.cos(turn) * r, y: h * 0.46 + depth * r * 0.42 - (1 - close) * 14, depth: depth * near, seen: inn, size: (inside ? 0.8 : 1) * (0.82 + 0.24 * depth) * (1 - 0.55 * close), spin: Math.cos(turn) * -9 };
}

function paint(g: CanvasRenderingContext2D, t: number, mode: 'appear' | 'rise', stars: number[][], sparks: Spark[], bolts: Bolt[]) {
  const { width: W, height: H } = g.canvas;
  const { flash } = mode === 'appear' ? APPEAR : RISE;
  const cx = Math.round(W / 2);
  const cy = Math.round(H * 0.46);
  const floor = Math.round(H * 0.64);
  g.clearRect(0, 0, W, H);
  const dot = (x: number, y: number, s = 1) => g.fillRect(Math.round(x), Math.round(y), s, s);
  // Stars
  for (const [x, y, p] of stars) {
    g.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(t / 700 + p!));
    g.fillStyle = p! > 5 ? '#ffe9a8' : '#cfd6ff';
    dot(x! * W, y! * H);
  }
  // A column of light from the circle to the sky
  const beam = smooth(flash - 700, flash, t) * (1 - smooth(flash + 500, flash + 1500, t)) + 0.2 * smooth(flash, flash + 800, t);
  if (beam > 0.01) {
    for (let k = 0; k < 5; k++) {
      g.globalAlpha = beam * 0.16;
      g.fillStyle = k > 2 ? '#e3d0ff' : '#7a4cff';
      const half = Math.round(W * 0.2 * (1 - k / 5.5) * (0.92 + 0.08 * Math.sin(t / 60 + k)));
      g.fillRect(cx - half, 0, half * 2, floor);
    }
  }
  // The magic circle on the floor: two rings, a six-pointed star and signs that turn
  const grow = mode === 'appear' ? smooth(900, 2300, t) : smooth(80, 600, t);
  if (grow > 0) {
    const R = Math.min(W * 0.36, H * 0.42) * grow;
    const flat = 0.3;
    const turn = t / 1500 + 2.5 * Math.pow(clamp(t / flash), 3);
    const lit = Math.floor(t / 90) % 5 === 0 ? 1 : 0;
    const at = (a: number, r: number): [number, number] => [cx + Math.cos(a) * r, floor + Math.sin(a) * r * flat];
    const line = (a: [number, number], b: [number, number]) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let i = 0; i <= n; i++) dot(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n); };
    g.globalAlpha = 0.95;
    for (const [r, c, w] of [[1, 2 - lit, 2], [0.86, 3, 1], [0.44, 2, 1]] as const) {
      g.fillStyle = VIOLET[c]!;
      const n = Math.ceil(R * r * 7);
      for (let i = 0; i < n; i++) { const [x, y] = at((i / n) * TAU, R * r); dot(x, y, w); }
    }
    g.fillStyle = GOLD[1];
    for (let s = 0; s < 2; s++) for (let i = 0; i < 3; i++) line(at(turn + s * Math.PI + (i * TAU) / 3, R * 0.86), at(turn + s * Math.PI + ((i + 1) * TAU) / 3, R * 0.86));
    g.fillStyle = VIOLET[1];
    for (let i = 0; i < 12; i++) { const [x, y] = at(-turn * 0.7 + (i / 12) * TAU, R * 0.93); dot(x - 1, y - 1, 2); if (i % 2) dot(x, y - 3); else dot(x + 2, y); }
  }
  // Sparks
  for (const s of sparks) {
    const k = s.life / s.max;
    g.globalAlpha = 1;
    g.fillStyle = s.ramp[Math.min(s.ramp.length - 1, Math.floor(k * s.ramp.length))]!;
    dot(s.x, s.y, k < 0.35 ? 2 : 1);
  }
  // Lightning: a wide violet line with a white core
  for (const b of bolts) {
    const k = (t - b.born) / 190;
    for (const [c, w] of [['#7a4cff', 3], ['#ffffff', 1]] as const) {
      g.globalAlpha = w > 1 ? 0.7 * (1 - k) : 1 - k * 0.6;
      g.fillStyle = c;
      for (let i = 1; i < b.pts.length; i++) {
        const [p, q] = [b.pts[i - 1]!, b.pts[i]!];
        const n = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])));
        for (let j = 0; j <= n; j++) dot(p[0] + ((q[0] - p[0]) * j) / n - (w >> 1), p[1] + ((q[1] - p[1]) * j) / n, w);
      }
    }
  }
  // The shock that runs out from the flash
  for (const lag of [0, 160]) {
    const k = (t - flash - lag) / 620;
    if (k <= 0 || k >= 1) continue;
    const r = W * 0.62 * Math.sqrt(k);
    g.globalAlpha = 1 - k;
    g.fillStyle = lag ? '#b18af0' : '#ffffff';
    const n = Math.ceil(r * 7);
    for (let i = 0; i < n; i++) dot(cx + Math.cos((i / n) * TAU) * r, cy + Math.sin((i / n) * TAU) * r * 0.6, 2);
  }
  g.globalAlpha = 1;
}

export function Summon({ mode, cards, name, she, quote, onDone }: {
  mode: 'appear' | 'rise';
  /** The cards that call him (appear): the ordinary ones of the deck. */
  cards: readonly Card[];
  /** The last boss, as the look calls him or her. */
  name: string;
  she?: boolean;
  quote: string;
  onDone: () => void;
}) {
  const times = mode === 'appear' ? APPEAR : RISE;
  const still = reducedMotion();
  const title = mode === 'appear' ? name : `${she ? 'She' : 'He'} rises again!`;
  const canvas = useRef<HTMLCanvasElement>(null);
  const flyers = useRef<(HTMLSpanElement | null)[]>([]);
  /** 0 the ritual, 1 he is here, 2 his words. */
  const [stage, setStage] = useState<0 | 1 | 2>(still ? 2 : 0);
  const done = useRef(onDone);
  done.current = onDone;
  const jump = useRef(0);
  const hush = useRef<() => void>(() => {});

  useEffect(() => {
    if (still) {
      if (mode === 'appear') return;
      const t = setTimeout(() => done.current(), 3200);
      return () => clearTimeout(t);
    }
    const c = canvas.current!;
    const g = c.getContext('2d')!;
    const stars = Array.from({ length: 90 }, () => [Math.random(), Math.random() * 0.8, rnd(0, 6)]);
    let sparks: Spark[] = [];
    let bolts: Bolt[] = [];
    const strikes = mode === 'appear' ? [2100, 2650, 3000, 3200, 3300, 3330, 3420, 3600] : [260, 560, 750, 780, 900];
    hush.current = summonSound(times.flash, mode === 'rise');
    const t0 = performance.now();
    let before = 0;
    let now = 0;
    let shown = 0;
    let raf = 0;
    const strike = (W: number, H: number, t: number) => {
      const hot = t >= times.flash - 10;
      const pts: [number, number][] = [[W * (hot ? rnd(0.3, 0.7) : rnd(0.12, 0.88)), 0]];
      const end: [number, number] = [W / 2 + (hot ? 0 : rnd(-0.2, 0.2) * W), H * (hot ? 0.46 : 0.64)];
      const n = 11;
      for (let i = 1; i <= n; i++) pts.push([pts[0]![0] + ((end[0] - pts[0]![0]) * i) / n + (i < n ? rnd(-9, 9) : 0), (end[1] * i) / n]);
      bolts.push({ pts, born: t });
      for (let i = 0; i < 14; i++) sparks.push({ x: end[0], y: end[1], vx: rnd(-90, 90), vy: rnd(-110, 10), life: 0, max: rnd(0.3, 0.7), ramp: VIOLET });
    };
    const frame = (time: number) => {
      now = time - t0 + jump.current;
      const cell = Math.max(2, Math.round(Math.min(window.innerWidth, window.innerHeight) / 230));
      const W = Math.ceil(window.innerWidth / cell);
      const H = Math.ceil(window.innerHeight / cell);
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = `${W * cell}px`; c.style.height = `${H * cell}px`; }
      const dt = Math.min(0.05, (now - before) / 1000);
      while (strikes.length && now >= strikes[0]!) { const at = strikes.shift()!; if (now - at < 200) strike(W, H, now); }
      if (mode === 'appear' && now < times.flash) {
        cards.forEach((_, i) => {
          const el = flyers.current[i];
          if (!el) return;
          const o = orbit(i, cards.length, now, window.innerWidth, window.innerHeight);
          el.style.opacity = String(o.seen);
          el.style.zIndex = String(Math.round(10 + o.depth * 8));
          el.style.transform = `translate(${o.x}px, ${o.y}px) translate(-50%, -50%) rotate(${o.spin}deg) scale(${o.size})`;
          el.style.filter = `brightness(${1 + 1.6 * smooth(times.flash - 700, times.flash, now)})`;
          if (o.seen > 0.1 && Math.random() < 0.55) sparks.push({ x: o.x / cell, y: o.y / cell + rnd(-10, 14), vx: rnd(-14, 14), vy: rnd(-6, 26), life: 0, max: rnd(0.35, 0.8), ramp: Math.random() < 0.3 ? GOLD : VIOLET });
        });
      }
      // Light is drawn up out of the circle the whole time.
      if (now > times.flash * 0.35 && Math.random() < 0.7) { const a = rnd(0, TAU); const r = Math.min(W * 0.36, H * 0.42); sparks.push({ x: W / 2 + Math.cos(a) * r, y: H * 0.64 + Math.sin(a) * r * 0.3, vx: -Math.cos(a) * 10, vy: rnd(-60, -25), life: 0, max: rnd(0.6, 1.3), ramp: Math.random() < 0.25 ? GOLD : VIOLET }); }
      if (before < times.flash && now >= times.flash) for (let i = 0; i < 170; i++) { const a = rnd(0, TAU); const v = rnd(40, 260); sparks.push({ x: W / 2, y: H * 0.46, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.75, life: 0, max: rnd(0.5, 1.4), ramp: i % 3 ? VIOLET : GOLD }); }
      sparks = sparks.filter((s) => (s.life += dt) < s.max);
      for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - 1.6 * dt; s.vy *= 1 - 1.2 * dt; }
      bolts = bolts.filter((b) => now - b.born < 190);
      paint(g, now, mode, stars, sparks, bolts);
      before = now;
      const next = now >= times.words ? 2 : now >= times.flash ? 1 : 0;
      if (next !== shown) setStage((shown = next) as 0 | 1 | 2);
      if (now >= times.end) return done.current();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); if (now < times.words) hush.current(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** A click, a tap or a key: on to the end. */
  const skip = () => {
    if (stage === 2) { if (mode === 'rise') onDone(); return; }
    hush.current();
    if (mode === 'rise') onDone();
    else jump.current += times.words;
  };
  const press = () => (stage === 2 && mode === 'appear' ? false : skip()); // his button has the focus
  useKeys({ Escape: () => (stage === 2 ? onDone : skip)(), Enter: press, Space: press }, { cover: true });

  return (
    <div className={`summon ${mode} s${stage}`} role="dialog" aria-label={`${name} ${mode === 'appear' ? 'appears' : 'rises again'}`} onClick={skip}>
      {!still && <canvas ref={canvas} aria-hidden="true" />}
      {mode === 'appear' && stage === 0 && cards.map((c, i) => (
        <span key={c.id} className="summon-card" aria-hidden="true" ref={(el) => { flyers.current[i] = el; }} style={{ opacity: 0 }}><span className="cardwrap"><PixelCard card={c} /></span></span>
      ))}
      {stage > 0 && !still && <span className="summon-flash" aria-hidden="true" />}
      {stage > 0 && <span className="summon-him" aria-hidden="true"><span className="cardwrap"><LivingFigure card={WIZARD_CARD} delay={mode === 'appear' ? 420 : 160} /></span></span>}
      <div className="summon-words" aria-live="polite">
        {stage > 0 && <h1>{[...title].map((ch, i) => <span key={i} aria-hidden="true" style={{ '--i': i } as CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</span>)}<span className="sr-only">{title}</span></h1>}
        {stage === 2 && <p>{quote}</p>}
        {stage === 2 && mode === 'appear' && <button className="primary" autoFocus onClick={(e) => { e.stopPropagation(); onDone(); }}>Face {she ? 'her' : 'him'}</button>}
      </div>
    </div>
  );
}
