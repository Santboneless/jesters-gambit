// The boss at its place, on the page before a battle (D-205): the picture of the book, and it stands in front of it, larger than
// the frame if it has to. A press shows what it can do, with its effects and its sound, as its card does at the table.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { BossId, Card } from '@wizard/game-engine';
import { reducedMotion } from './art/motion.ts';
import { moveOf, showMs } from './art/moves.ts';
import { FINE, paintBefore, paintBehind, paintSomebody, standOf, usePlaces } from './art/placeart.ts';
import { useFrame } from './art/theme.ts';
import { IDLE_MS, PIC, breath } from './bookplan.ts';
import { cardShowFx } from './fx/cardfx.ts';
import { cardSound } from './fx/cardsounds.ts';

/** It may reach so far out of the picture, at the top and at both sides. */
const OVER = { x: 24, y: 34 } as const;

export function MeetPlace({ id, card, cue, delay }: { id: BossId; card: Card; /** Below 0: it isn't there yet. */ cue: number; delay: number }) {
  const look = useFrame();
  const ready = usePlaces(look);
  const [back, him, front, anchor] = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null), useRef<HTMLSpanElement>(null)];
  const since = useRef<number | null>(null);
  const [x, y] = standOf(look, id);
  // (A layout effect: together with the small pictures around it, not a moment later.)
  useLayoutEffect(() => {
    const [a, b, c] = [back, him, front].map((r) => r.current!.getContext('2d')!) as [CanvasRenderingContext2D, CanvasRenderingContext2D, CanvasRenderingContext2D];
    const place = (t: number) => {
      paintBehind(a, look, id, { t });
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      paintBefore(c, look, id, { t });
    };
    const boss = (t: number, up: number) => {
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, b.canvas.width, b.canvas.height);
      b.setTransform(FINE, 0, 0, FINE, OVER.x * FINE, OVER.y * FINE);
      paintSomebody(b, card, x, y, { t, up, look });
    };
    place(2);
    boss(0, 0);
    if (reducedMotion()) return;
    const t0 = performance.now();
    let raf = 0;
    let last = -IDLE_MS;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const t = since.current === null ? 0 : (now - since.current) / showMs(card);
      const acts = t > 0 && t < 1;
      if (now - last < IDLE_MS && !acts) return;
      boss(acts ? t : 0, acts ? 0 : breath(0, (now - t0) / 1000));
      if (now - last < IDLE_MS) return;
      last = now;
      place(2 + (now - t0) / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [look, ready, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (cue < 0) return;
    let hush = () => {};
    const t = setTimeout(() => {
      if (reducedMotion()) return void cardSound(card);
      since.current = performance.now();
      hush = cardSound(card, anchor.current);
      cardShowFx(card, anchor.current!, him.current!);
    }, delay);
    return () => { clearTimeout(t); if (since.current !== null && performance.now() - since.current < showMs(card) * 0.9) hush(); };
  }, [cue]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its card would lie here: the entrance ends at this spot, and the effects start from it (LivingFigure has the same measures).
  const k = 1 / moveOf(card).pop;
  return (
    <span className="meet-scene" style={{ '--fx': x } as CSSProperties}>
      <span className="meet-inner">
        <canvas ref={back} width={PIC.w * FINE} height={PIC.h * FINE} />
        <canvas ref={him} className="meet-him" width={(PIC.w + 2 * OVER.x) * FINE} height={(PIC.h + OVER.y) * FINE} style={{ left: -OVER.x, top: -OVER.y, width: PIC.w + 2 * OVER.x, height: PIC.h + OVER.y }} />
        <canvas ref={front} width={PIC.w * FINE} height={PIC.h * FINE} />
        <span className="figure-at" ref={anchor} style={{ left: x - 24 * k, top: y - 3 - 64 * k, width: 48 * k, height: 70 * k }} />
      </span>
    </span>
  );
}
