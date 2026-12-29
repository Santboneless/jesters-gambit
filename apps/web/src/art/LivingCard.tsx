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

type Sheet = { c: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData; px: Uint32Array };
const scratch = new Map<string, Sheet>();
/** How finely a bend is worked out along the part: more steps than any part has pixels. */
const STEPS = 96;
const COS = new Float32Array(STEPS + 1);
const SIN = new Float32Array(STEPS + 1);
/**
 * A part bent around its joint: the turn grows from 0 at the joint to `deg` at the tip. This is the dearest thing a character
 * does, and it happens in every frame: the turns are looked up, and the same sheet is painted on again and again (D-159).
 */
function bent(p: Limb, deg: number, key: string): HTMLCanvasElement {
  const w = p.w + 2 * PAD;
  const h = p.h + 2 * PAD;
  let sheet = scratch.get(key);
  if (!sheet || sheet.c.width !== w || sheet.c.height !== h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    scratch.set(key, (sheet = { c, g, img, px: new Uint32Array(img.data.buffer) }));
  }
  const { px: to } = sheet;
  to.fill(0);
  const from = new Uint32Array(p.data.data.buffer);
  const jx = p.x * U + FIG.o - p.x0;
  const jy = p.y * U + FIG.o - p.y0;
  const tx = (p.tip![0] - p.x) * U;
  const ty = (p.tip![1] - p.y) * U;
  const most = 1.2; // a little further than the tip
  const per = STEPS / most / (tx * tx + ty * ty);
  const turn = (-deg * Math.PI) / 180;
  for (let i = 0; i <= STEPS; i++) {
    COS[i] = Math.cos((turn * most * i) / STEPS);
    SIN[i] = Math.sin((turn * most * i) / STEPS);
  }
  for (let y = 0, at = 0; y < h; y++) {
    const dy = y + 0.5 - PAD - jy;
    for (let x = 0; x < w; x++, at++) {
      const dx = x + 0.5 - PAD - jx;
      let qx = dx;
      let qy = dy;
      for (let i = 0; i < 3; i++) {
        const far = (qx * tx + qy * ty) * per;
        const s = far <= 0 ? 0 : far >= STEPS ? STEPS : (far + 0.5) | 0;
        const cos = COS[s]!;
        const sin = SIN[s]!;
        qx = dx * cos - dy * sin;
        qy = dx * sin + dy * cos;
      }
      const sx = Math.floor(qx + jx);
      const sy = Math.floor(qy + jy);
      if (sx >= 0 && sy >= 0 && sx < p.w && sy < p.h) to[at] = from[sy * p.w + sx]!;
    }
  }
  sheet.g.putImageData(sheet.img, 0, 0);
  return sheet.c;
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

/** The shadow falls on the card only, so its sheet is no bigger than that. */
let shadow: CanvasRenderingContext2D | null = null;
function shadowSheet(): CanvasRenderingContext2D {
  if (!shadow) {
    const c = document.createElement('canvas');
    c.width = SCENE.w * FINE;
    c.height = RIBBON * FINE;
    shadow = c.getContext('2d')!;
    shadow.imageSmoothingEnabled = false;
  }
  return shadow;
}

/** Paints the show at time t (0..1). */
export function drawShow(g: CanvasRenderingContext2D, card: Card, t: number) {
  const move = MOVES[artKey(card)]!;
  const all = pose(move, 'all', t);
  const out = outOfCard(t);
  const size = 1 + (move.pop - 1) * out;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.imageSmoothingEnabled = false;
  g.save();
  g.beginPath();
  g.rect(0, 0, g.canvas.width, (STAGE.top + RIBBON) * FINE);
  g.clip();
  g.scale(FINE, FINE);
  g.translate(STAGE.side + (FOOT.x + all.x) * U, STAGE.top + FIG_ROW + (FOOT.y + all.y) * U);
  g.rotate((all.r * Math.PI) / 180);
  g.scale(size * all.sx, size * all.sy);
  g.translate(-FOOT.x * U, -FOOT.y * U);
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
  // Its shadow on the card: the same picture in one dark colour, a little to the side, put behind it. (Not drawn a second
  // time from its parts: that was half of the work, D-159.)
  if (out <= 0) return;
  const s = shadowSheet();
  s.globalCompositeOperation = 'copy';
  s.drawImage(g.canvas, Math.round((3.5 * out - STAGE.side) * FINE), Math.round((3 * out - STAGE.top) * FINE));
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = `rgba(12, 6, 20, ${0.45 * Math.min(1, out)})`;
  s.fillRect(0, 0, s.canvas.width, s.canvas.height);
  g.globalCompositeOperation = 'destination-over';
  g.drawImage(s.canvas, STAGE.side * FINE, STAGE.top * FINE);
  g.globalCompositeOperation = 'source-over';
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
