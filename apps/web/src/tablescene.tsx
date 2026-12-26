// The table you sit at and the room around it (D-089, D-092, D-095): a picture in the background, painted once in big pixels for
// the size of the window (room.ts), with a few small parts that move. Cards, name plates and words stand in front of it.
import { useLayoutEffect, useRef, useState } from 'react';
import { EMBLEM } from './art/data.ts';
import { useCloth } from './art/cover.ts';
import { PACKS, useFrame } from './art/theme.ts';
import { useCalm } from './art/motion.ts';
import { OLD_TABLE } from './oldhall.ts';
import { paintScene, stageOf } from './room.ts';
import type { TableLook } from './room.ts';
import type { Ellipse } from './tablelayout.ts';
import './tablescene.css';

export type { TableLook } from './room.ts';

/** The moving parts wait until the table stands and the first cards fly, and then their frames are painted one by one (D-159): all at once they held a slow computer for a tenth of a second. */
const LATER_MS = 700;
const NEXT_MS = 30;

/** Puts the moving parts over the picture; returns how to take them away. Their frames are painted once, later only swapped. */
function enliven(layer: HTMLElement, s: ReturnType<typeof stageOf>, p: number, look: TableLook, emblem: typeof EMBLEM): () => void {
  type Playing = { due: number; step: (now: number) => number };
  const playing: Playing[] = [];
  const todo = (look.room.live?.(s) ?? []).flatMap((l) => {
    const x = Math.max(0, l.x - (l.x & 1)); // even, because light is worked out for two pixels at a time
    const y = Math.max(0, l.y);
    const box = { x, y, w: Math.min(s.W, l.x + l.w) - x, h: Math.min(s.H, l.y + l.h) - y };
    if (box.w <= 0 || box.h <= 0) return [];
    const frames: ImageData[] = [];
    /** All frames are there: it begins to move. */
    const begin = () => {
      const el = document.createElement('canvas');
      el.width = box.w;
      el.height = box.h;
      Object.assign(el.style, { left: `${x * p}px`, top: `${y * p}px`, width: `${box.w * p}px`, height: `${box.h * p}px` });
      const g = el.getContext('2d')!;
      g.putImageData(frames[0]!, 0, 0);
      layer.append(el);
      let at = 0;
      playing.push({ due: 0, step: (now) => {
        at = (at + (l.jumpy ? 1 + Math.floor(Math.random() * (l.frames - 1)) : 1)) % l.frames;
        g.putImageData(frames[at]!, 0, 0);
        return now + l.ms * (l.jumpy ? 0.8 + Math.random() * 0.5 : 1);
      } });
    };
    return Array.from({ length: l.frames }, (_, i) => () => {
      frames.push(paintScene(s, look, emblem, box, i / l.frames));
      if (frames.length === l.frames) begin();
    });
  });
  if (!todo.length) return () => layer.replaceChildren();
  const paintNext = () => {
    todo.shift()?.();
    if (todo.length) painting = window.setTimeout(paintNext, NEXT_MS);
  };
  let painting = window.setTimeout(paintNext, LATER_MS);
  const timer = setInterval(() => {
    if (document.hidden) return;
    const now = performance.now();
    for (const q of playing) if (now >= q.due) q.due = q.step(now);
  }, 40);
  return () => { clearTimeout(painting); clearInterval(timer); layer.replaceChildren(); };
}

/** `table` in px of the arena (tablelayout.ts). The picture fills the whole page inside its frame, also behind the top bar. */
export function TableScene({ table, arena }: { table: Ellipse | null; arena: React.RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const look = useFrame();
  const cloth = useCloth();
  const calm = useCalm();
  const [box, setBox] = useState<{ left: number; top: number; w: number; h: number } | null>(null);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const again = () => setSize((n) => n + 1);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  useLayoutEffect(() => {
    const a = arena.current;
    const game = a?.closest<HTMLElement>('.table.game');
    const page = game?.closest<HTMLElement>('.parchment') ?? game;
    const c = ref.current;
    if (!a || !game || !page || !c || !table) return;
    // Layout sizes, not rectangles on the screen: the table may be shaking.
    const pad = getComputedStyle(page);
    const left = -parseFloat(pad.paddingLeft);
    const top = -parseFloat(pad.paddingTop);
    const p = Math.max(2, Math.round((page.clientWidth < 700 || game.offsetHeight < 480 ? 2 : 3) * Math.max(1, page.clientWidth / 1600)));
    // Whole big pixels, so that nothing is squeezed (the box cuts off what is too much).
    const W = Math.ceil(page.clientWidth / p);
    const H = Math.ceil((game.offsetHeight + parseFloat(pad.paddingBottom) - top) / p);
    setBox({ left, top, w: page.clientWidth, h: game.offsetHeight + parseFloat(pad.paddingBottom) - top });
    const skin = PACKS[look]?.skin;
    const own = skin?.table ?? OLD_TABLE;
    const what: TableLook = cloth ? { ...own, cloth: cloth.cloth, weave: cloth.weave, thread: cloth.thread } : own;
    const emblem = cloth?.emblem ?? skin?.emblem ?? EMBLEM;
    const s = stageOf(W, H, { x: (table.x + a.offsetLeft - left) / p, y: (table.y + a.offsetTop - top) / p, a: table.a / p, b: table.b / p }, (a.offsetTop + a.offsetHeight * 0.5 - top) / p);
    c.width = W;
    c.height = H;
    Object.assign(c.style, { width: `${W * p}px`, height: `${H * p}px` });
    c.getContext('2d')!.putImageData(paintScene(s, what, emblem), 0, 0);
    if (!layer.current || calm) return;
    return enliven(layer.current, s, p, what, emblem);
  }, [table?.x, table?.y, table?.a, table?.b, look, cloth, size, calm]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="table-scene" aria-hidden="true" style={box ? { left: box.left, top: box.top, width: box.w, height: box.h } : { width: 0, height: 0 }}>
      <canvas ref={ref} />
      <span ref={layer} />
    </div>
  );
}
