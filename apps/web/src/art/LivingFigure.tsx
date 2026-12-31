// A boss as he is, without a card (D-204, D-205): he stands there and breathes, and plays the same show as on his card. The box
// is as large as a card (150 wide, as PixelCard), so that whatever flies there or comes out of him finds him where it would on one.
import { useEffect, useRef } from 'react';
import type { Card } from '@wizard/game-engine';
import { breath } from '../bookplan.ts';
import { cardShowFx } from '../fx/cardfx.ts';
import { cardSound } from '../fx/cardsounds.ts';
import { FIG_ROW } from './cardart.ts';
import { FIG, SCENE } from './cards.ts';
import { STAGE } from './LivingCard.tsx';
import { reducedMotion } from './motion.ts';
import { FOOT, moveOf, showMs } from './moves.ts';
import { FINE, paintSomebody } from './placeart.ts';

/** Room for him around the box, in pixels of the card: as on a card, and as much below it as he is cut off lower. */
const BELOW = 6;
const [W, H] = [SCENE.w + 2 * STAGE.side, STAGE.top + SCENE.h + BELOW];
export const FIGURE = { /** The box, in the page's pixels. */ wide: 150, high: (150 * SCENE.h) / SCENE.w, w: W * FINE, h: H * FINE, style: { left: `${(-STAGE.side / SCENE.w) * 100}%`, top: `${(-STAGE.top / SCENE.h) * 100}%`, width: `${(W / SCENE.w) * 100}%`, height: `${(H / SCENE.h) * 100}%` } } as const;
/** Where he is cut off: he comes out of the dark, and what is below that stays there. In four steps of dots, as everywhere here. */
const FADE = 11;
const DOTS = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]] as const;

/** He at moment `t` of his move (0 to 1), as large as he is out of his card. `fade`: he has no ground to stand on. */
export function drawFigure(g: CanvasRenderingContext2D, card: Card, t: number, { up = 0, fade = true }: { up?: number; fade?: boolean } = {}): void {
  const { pop } = moveOf(card);
  const cut = STAGE.top + FIG_ROW + FOOT.y * FIG.unit + 3 * pop;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.setTransform(FINE, 0, 0, FINE, 0, 0);
  paintSomebody(g, card, STAGE.side + SCENE.w / 2, cut, { t, up, size: pop });
  if (!fade) return;
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  for (let y = 0; y < FADE; y++) for (let x = 0; x < W; x++) if (DOTS[y % 4]![x % 4]! < ((y + 1) / FADE) * 17) g.fillRect(x, Math.round(cut) - FADE + y, 1, 1);
  g.fillRect(0, Math.round(cut), W, H);
  g.globalCompositeOperation = 'source-over';
}

/** Plays his show `delay` ms after `cue` changes (below 0: not yet), with his effects and his sound. */
export function LivingFigure({ card, delay = 0, cue = 0 }: { card: Card; delay?: number; cue?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  /** When his show began. */
  const since = useRef<number | null>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    drawFigure(g, card, 0);
    if (reducedMotion()) return;
    let raf = 0;
    let was = -1;
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const t = since.current === null ? 0 : (now - since.current) / showMs(card);
      if (t > 0 && t < 1) { drawFigure(g, card, t); was = -1; return; }
      const up = breath(0, (now - t0) / 1000);
      if (up !== was) drawFigure(g, card, 0, { up: (was = up) });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (cue < 0) return;
    let hush = () => {};
    const t = setTimeout(() => {
      if (reducedMotion()) return void cardSound(card);
      since.current = performance.now();
      hush = cardSound(card, box.current);
      cardShowFx(card, box.current!, ref.current!);
    }, delay);
    return () => { clearTimeout(t); if (since.current !== null && performance.now() - since.current < showMs(card) * 0.9) hush(); };
  }, [card.id, cue]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="figure" ref={box} style={{ width: FIGURE.wide, height: FIGURE.high }}><canvas ref={ref} width={FIGURE.w} height={FIGURE.h} style={FIGURE.style} /></span>;
}
