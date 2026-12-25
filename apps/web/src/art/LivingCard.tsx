// A played card whose character comes to life (D-064): it steps out of the card, acts, and goes back in.
// Characters are puppets of parts with joints (cards.ts); how they move is in moves.ts.
import { useEffect, useRef, useState } from 'react';
import type { Card } from '@wizard/game-engine';
import { FIG, SCENE } from './cards.ts';
import { FIG_ROW, artKey, hasArt, limbs } from './cardart.ts';
import type { Limb } from './cardart.ts';
import { reducedMotion } from './motion.ts';
import { cardShowFx } from '../fx/cardfx.ts';
import { cardSound } from '../fx/cardsounds.ts';
import type { LookId } from './theme.ts';
import { FOOT, MOVES, outOfCard, pose, showMs } from './moves.ts';
import type { Move } from './moves.ts';
import { PixelCard } from './PixelCard.tsx';

/** Room around the card for the character, in art pixels (a card is 48 x 70). */
export const STAGE = { side: 76, top: 72 } as const;
const FINE = 2; // canvas pixels per art pixel
const U = FIG.unit;
/** The character is cut off here, at the name ribbon (art pixels). */
const RIBBON = 62;
const PAD = 14; // extra pixels around a bending part

const scratch = new Map<string, HTMLCanvasElement>();
/** A part bent around its joint: the turn grows from 0 at the joint to `deg` at the tip. */
function bent(p: Limb, deg: number, key: string): HTMLCanvasElement {
  let c = scratch.get(key);
  if (!c) scratch.set(key, (c = document.createElement('canvas')));
  const w = p.w + 2 * PAD;
  const h = p.h + 2 * PAD;
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const from = new Uint32Array(p.data.data.buffer);
  const to = new Uint32Array(img.data.buffer);
  const jx = p.x * U + FIG.o - p.x0;
  const jy = p.y * U + FIG.o - p.y0;
  const tx = (p.tip![0] - p.x) * U;
  const ty = (p.tip![1] - p.y) * U;
  const len2 = tx * tx + ty * ty;
  const turn = (-deg * Math.PI) / 180;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - PAD - jx;
      const dy = y + 0.5 - PAD - jy;
      let qx = dx;
      let qy = dy;
      for (let i = 0; i < 3; i++) {
        const a = turn * Math.min(1.2, Math.max(0, (qx * tx + qy * ty) / len2));
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        qx = dx * cos - dy * sin;
        qy = dx * sin + dy * cos;
      }
      const sx = Math.floor(qx + jx);
      const sy = Math.floor(qy + jy);
      if (sx >= 0 && sy >= 0 && sx < p.w && sy < p.h) to[y * w + x] = from[sy * p.w + sx]!;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

type PuppetOptions = {
  only?: readonly string[];
  look?: LookId;
  /** Called after each part, while the canvas still moves with it: paint on it in art pixels (emoteacts.ts). */
  after?: (p: Limb) => void;
};
/** Draws the puppet at time t (0..1) with the canvas' origin at the figure's unit (0, 0), in art pixels. */
export function puppet(g: CanvasRenderingContext2D, card: Card, move: Move, t: number, { only, look, after }: PuppetOptions = {}) {
  const parts = limbs(card, look);
  const frames = new Map<string, DOMMatrix>();
  const base = g.getTransform();
  /** Where a part is: its own movement on top of that of the part it is jointed to. */
  const frame = (p: Limb): DOMMatrix => {
    const known = frames.get(p.n);
    if (known) return known;
    const parent = p.on ? parts.find((q) => q.n === p.on)! : undefined;
    const m = parent ? DOMMatrix.fromMatrix(frame(parent)) : new DOMMatrix();
    if (parent?.tip) {
      // Rides on a part that bends: turned as much as the parent is at this spot.
      const lx = parent.tip[0] - parent.x;
      const ly = parent.tip[1] - parent.y;
      const along = Math.min(1.2, Math.max(0, ((p.x - parent.x) * lx + (p.y - parent.y) * ly) / (lx * lx + ly * ly)));
      const turn = pose(move, parent.n, t).b * along;
      if (turn) m.translateSelf(parent.x * U, parent.y * U).rotateSelf(turn).translateSelf(-parent.x * U, -parent.y * U);
    }
    const k = pose(move, p.n, t);
    m.translateSelf((p.x + k.x) * U, (p.y + k.y) * U).rotateSelf(k.r).scaleSelf(k.sx, k.sy).translateSelf(-p.x * U, -p.y * U);
    frames.set(p.n, m);
    return m;
  };
  for (const p of parts) {
    const k = pose(move, p.n, t);
    if (!(p.alt ? k.on : !k.off) || (only && !only.includes(p.n))) continue;
    g.setTransform(base.multiply(frame(p)));
    const bend = p.tip && Math.abs(k.b) > 0.5;
    g.drawImage(bend ? bent(p, k.b, `${artKey(card, look)}${p.n}`) : p.image, p.x0 - FIG.o - (bend ? PAD : 0), p.y0 - FIG.o - (bend ? PAD : 0));
    after?.(p);
  }
  g.setTransform(base);
}

/** Paints the show at time t (0..1). */
export function drawShow(g: CanvasRenderingContext2D, card: Card, t: number) {
  const move = MOVES[artKey(card)]!;
  const all = pose(move, 'all', t);
  const out = outOfCard(t);
  const size = 1 + (move.pop - 1) * out;
  const place = (dx: number, dy: number) => {
    g.translate(STAGE.side + dx + (FOOT.x + all.x) * U, STAGE.top + dy + FIG_ROW + (FOOT.y + all.y) * U);
    g.rotate((all.r * Math.PI) / 180);
    g.scale(size * all.sx, size * all.sy);
    g.translate(-FOOT.x * U, -FOOT.y * U);
  };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.imageSmoothingEnabled = false;
  // Its shadow falls on the card.
  g.save();
  g.scale(FINE, FINE);
  g.beginPath();
  g.rect(STAGE.side, STAGE.top, SCENE.w, RIBBON);
  g.clip();
  place(3.5 * out, 3 * out);
  puppet(g, card, move, t);
  g.setTransform(FINE, 0, 0, FINE, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = `rgba(12, 6, 20, ${0.45 * Math.min(1, out)})`;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.restore();
  g.save();
  g.scale(FINE, FINE);
  g.beginPath();
  g.rect(0, 0, g.canvas.width, STAGE.top + RIBBON);
  g.clip();
  place(0, 0);
  // A fast blow leaves a smear behind it.
  if (move.smear && t > move.hit - 0.13 && t < move.hit + 0.05) {
    for (const [back, alpha] of [[0.05, 0.18], [0.025, 0.34]] as const) {
      g.globalAlpha = alpha;
      puppet(g, card, move, t - back, { only: move.smear });
    }
    g.globalAlpha = 1;
  }
  puppet(g, card, move, t);
  g.restore();
}

function Show({ card, fx, onEnd }: { card: Card; fx: boolean; onEnd: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const canvas = ref.current; // kept: React clears the ref before the last frame is cancelled
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const total = showMs(card);
    const t0 = performance.now();
    let raf = 0;
    let t = 0;
    const frame = (now: number) => {
      t = Math.max(0, now - t0) / total;
      if (t >= 1) return end.current();
      drawShow(g, card, t);
      // Out of the card it stands in front of the number and the name as well; in the card it is behind them.
      canvas.classList.toggle('out', outOfCard(t) > 0.4);
      raf = requestAnimationFrame(frame);
    };
    drawShow(g, card, 0);
    // Moves, effects and sound start together and share the move's timing.
    const hush = fx ? cardSound(card, canvas.parentElement) : undefined;
    if (fx) cardShowFx(card, canvas.parentElement!, canvas);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (t < 0.9) hush?.(); // the card was taken away
    };
  }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <canvas
      ref={ref}
      className="pc-show"
      width={(SCENE.w + 2 * STAGE.side) * FINE}
      height={(SCENE.h + STAGE.top) * FINE}
      style={{ left: pct(-STAGE.side, SCENE.w), top: pct(-STAGE.top, SCENE.h), width: pct(SCENE.w + 2 * STAGE.side, SCENE.w), height: pct(SCENE.h + STAGE.top, SCENE.h) }}
    />
  );
}

/** A card that plays its show `delay` ms after it appears, and again whenever `cue` changes; `fx`: with its effects and sound. */
export function LivingCard({ card, delay = 0, cue = 0, fx = false }: { card: Card; delay?: number; cue?: number; fx?: boolean }) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (cue < 0 || !hasArt(card) || !MOVES[artKey(card)]) return;
    // With reduced motion only the sound is left.
    const still = reducedMotion();
    if (still && !fx) return;
    const t = setTimeout(() => (still ? void cardSound(card) : setLive(true)), delay);
    return () => clearTimeout(t);
  }, [card.id, cue]); // eslint-disable-line react-hooks/exhaustive-deps
  return <PixelCard card={card} show={live ? <Show card={card} fx={fx} onEnd={() => setLive(false)} /> : undefined} />;
}
