// A played card whose character comes to life (D-062): it steps out of the card, acts, and goes back in.
import { useEffect, useRef, useState } from 'react';
import type { Card } from '@wizard/game-engine';
import { FIG, SCENE } from './cards.ts';
import { FIG_ROW, artKey, figurePixels, hasArt } from './cardart.ts';
import { reducedMotion } from './motion.ts';
import { MOVES, SHOW_MS, bodyPose, swing, warp } from './moves.ts';
import { PixelCard } from './PixelCard.tsx';

/** Room around the card for the character, in art pixels (a card is 48 x 70). */
const SIDE = 60;
const TOP = 58;
const FINE = 2; // canvas pixels per art pixel
const UNIT = 1.5; // art pixels per drawing unit (kit.py: S)
const EDGE = 12; // extra art pixels around the drawing, for limbs that swing out
/** The feet: the character grows and leans from here (units), and is cut off at the name ribbon (art pixels). */
const FOOT = 32;
const RIBBON = 62;
/** Limbs move in steps, like hand-drawn frames; the body glides. */
const STEP_MS = 42;

/** Paints the show at time t (0..1). */
export function drawShow(g: CanvasRenderingContext2D, posed: HTMLCanvasElement, card: Card, t: number, step: number) {
  const move = MOVES[artKey(card)]!;
  // 1. Pose the limbs, pixel by pixel.
  const src = figurePixels(card);
  const w = FIG.w + 2 * EDGE;
  const h = FIG.h + EDGE;
  const pg = posed.getContext('2d')!;
  const img = pg.createImageData(w, h);
  const body = new Uint32Array(src.body.data.buffer);
  const limb = src.limb && new Uint32Array(src.limb.data.buffer);
  const to = new Uint32Array(img.data.buffer);
  const bodyAt = warp(move, step);
  const limbAt = swing(move, step);
  const pick = (from: Uint32Array, [u, v]: [number, number]) => {
    const sx = Math.floor(u * UNIT + FIG.x0);
    const sy = Math.floor(v * UNIT + FIG.y0);
    return sx >= 0 && sy >= 0 && sx < FIG.w && sy < FIG.h ? from[sy * FIG.w + sx]! : 0;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5 - EDGE - FIG.x0) / UNIT;
      const v = (y + 0.5 - EDGE - FIG.y0) / UNIT;
      const b = pick(body, bodyAt(u, v));
      const l = limb ? pick(limb, limbAt(u, v)) : 0;
      to[y * w + x] = src.back ? b || l : l || b;
    }
  }
  pg.putImageData(img, 0, 0);

  // 2. The body, over its shadow on the card.
  const p = bodyPose(move, t);
  const place = (dx: number, dy: number) => {
    g.translate(SIDE + dx + (16 + p.x) * UNIT, TOP + dy + FIG_ROW + (FOOT + p.y) * UNIT);
    g.rotate((p.deg * Math.PI) / 180);
    g.scale(p.scale, p.scale);
    g.drawImage(posed, -(EDGE + FIG.x0 + 16 * UNIT), -(EDGE + FIG.y0 + FOOT * UNIT));
  };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.imageSmoothingEnabled = false;
  g.save();
  g.scale(FINE, FINE);
  g.beginPath();
  g.rect(SIDE, TOP, SCENE.w, RIBBON);
  g.clip();
  place(3.5 * p.out, 3 * p.out);
  g.setTransform(FINE, 0, 0, FINE, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = `rgba(12, 6, 20, ${0.42 * Math.min(1, p.out)})`;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.restore();
  g.save();
  g.scale(FINE, FINE);
  g.beginPath();
  g.rect(0, 0, g.canvas.width, TOP + RIBBON);
  g.clip();
  place(0, 0);
  g.restore();
}

function Show({ card, onEnd }: { card: Card; onEnd: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const posed = document.createElement('canvas');
    posed.width = FIG.w + 2 * EDGE;
    posed.height = FIG.h + EDGE;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const ms = Math.max(0, now - t0);
      if (ms >= SHOW_MS) return end.current();
      drawShow(g, posed, card, ms / SHOW_MS, (Math.floor(ms / STEP_MS) * STEP_MS) / SHOW_MS);
      raf = requestAnimationFrame(frame);
    };
    drawShow(g, posed, card, 0, 0);
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <canvas
      ref={ref}
      className="pc-show"
      width={(SCENE.w + 2 * SIDE) * FINE}
      height={(SCENE.h + TOP) * FINE}
      style={{ left: pct(-SIDE, SCENE.w), top: pct(-TOP, SCENE.h), width: pct(SCENE.w + 2 * SIDE, SCENE.w), height: pct(SCENE.h + TOP, SCENE.h) }}
    />
  );
}

/** A card that plays its show `delay` ms after it appears, and again whenever `cue` changes. */
export function LivingCard({ card, delay = 0, cue = 0 }: { card: Card; delay?: number; cue?: number }) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (cue < 0 || reducedMotion() || !hasArt(card) || !MOVES[artKey(card)]) return;
    const t = setTimeout(() => setLive(true), delay);
    return () => clearTimeout(t);
  }, [card.id, cue]); // eslint-disable-line react-hooks/exhaustive-deps
  return <PixelCard card={card} show={live ? <Show card={card} onEnd={() => setLive(false)} /> : undefined} />;
}
