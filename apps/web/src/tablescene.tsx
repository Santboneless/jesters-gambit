// The table you sit at (D-089): a picture in the background, painted in big pixels and in true perspective for the size
// of the window. Cards, name plates and words stand in front of it.
import { useLayoutEffect, useRef, useState } from 'react';
import { EMBLEM } from './art/data.ts';
import type { Grid } from './art/data.ts';
import { PACKS, useFrame } from './art/theme.ts';
import type { Ellipse } from './tablelayout.ts';

/** What a look's table is made of. Colours run from dark to light. */
export type TableLook = {
  cloth: readonly [string, string, string, string, string];
  /** Felt with loose tufts, or leather quilted in diamonds with a stud at every crossing. */
  weave: 'felt' | 'quilt';
  /** The stitched line and the emblem in the middle. */
  thread: string;
  rim: readonly [string, string, string, string];
  studs: readonly [string, string];
  floor: readonly [string, string, string, string];
  ground: 'planks' | 'plates';
};
const OLD: TableLook = {
  cloth: ['#1c3027', '#263f33', '#305040', '#3b604c', '#48705a'], weave: 'felt', thread: '#8f8a4e',
  rim: ['#3a2314', '#5f3b1c', '#83552a', '#aa743b'], studs: ['#c98a2b', '#ffe27a'],
  floor: ['#120e18', '#1f1720', '#2d2025', '#3b2a2b'], ground: 'planks',
};
const INK = '#17111b';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const noise = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const wrap = (v: number, n: number) => ((v % n) + n) % n;

/** Paints the scene: `t` the table in px of the canvas' box, `focus` the height the emblem lies at, `p` px per big pixel. */
export function paintTable(c: HTMLCanvasElement, w: number, h: number, t: Ellipse, focus: number, p: number, look: TableLook, emblem: Grid) {
  const W = Math.ceil(w / p);
  const H = Math.ceil(h / p);
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  const cloth = look.cloth.map(rgb);
  const rim = look.rim.map(rgb);
  const floor = look.floor.map(rgb);
  const [stud, glint] = look.studs.map(rgb) as [[number, number, number], [number, number, number]];
  const ink = rgb(INK);
  const thread = rgb(look.thread);
  const eh = emblem.length;
  const ew = Math.max(...emblem.map((r) => r.length));
  // The eye is above the near edge and looks down: lines run together towards this height.
  const horizon = t.y - t.b * 2.1;
  const deep = t.y - horizon;
  const flat = t.b / t.a;
  const cell = 60; // px of one weave cell in the middle of the table
  const across = (sx: number, sy: number) => ((sx - t.x) * deep) / (sy - horizon) / cell;
  const along = (sy: number) => (-deep * deep) / (sy - horizon) / (cell * flat);
  const alongFocus = along(focus);
  const emblemCells = Math.min(4.4, (t.a * 0.62) / cell);
  for (let y = 0; y < H; y++) {
    const sy = (y + 0.5) * p;
    const v = along(sy);
    for (let x = 0; x < W; x++) {
      const sx = (x + 0.5) * p;
      const u = across(sx, sy);
      const dx = (sx - t.x) / t.a;
      const dy = (sy - t.y) / t.b;
      const r = Math.hypot(dx, dy);
      const dither = BAYER[(y & 3) * 4 + (x & 3)]!;
      let col: readonly [number, number, number];
      const band = Math.max(3 * p, 0.05 * t.b) / t.b; // the wooden (or brass) edge
      if (r > 1) {
        // The floor around it, in the dark; the table's shadow lies on it.
        const shade = Math.hypot((sx - t.x) / (t.a * 1.03), (sy - t.y - t.b * 0.045) / t.b) < 1 ? 0 : 1;
        let seam = false;
        let tone = 0;
        if (look.ground === 'planks') {
          const row = Math.floor(u / 0.9);
          seam = wrap(u, 0.9) < 0.07 || wrap(v + noise(row, 3) * 7, 5) < 0.09;
          tone = noise(row, Math.floor((v + noise(row, 3) * 7) / 5)) * 0.8 + noise(Math.floor(u * 9), Math.floor(v * 1.4)) * 0.35;
        } else {
          const a = wrap(u, 1.7);
          const b = wrap(v, 1.7);
          seam = a < 0.07 || b < 0.09;
          const near = Math.hypot(Math.min(a, 1.7 - a) - 0.22, Math.min(b, 1.7 - b) - 0.22);
          tone = near < 0.09 ? 2.4 : noise(Math.floor(u / 1.7), Math.floor(v / 1.7)) * 0.7 + 0.2;
        }
        const light = Math.max(0, 1.75 - r * 0.62) * 1.5 + tone * 0.9 - 0.7;
        col = seam || !shade ? floor[0]! : floor[Math.max(0, Math.min(3, Math.floor(light + dither)))]!;
      } else if (r > 1 - band) {
        const k = (1 - r) / band; // 0 outside … 1 inside
        const lit = dy < 0 ? 1 : 0; // the far side catches the light on its inner edge
        const turn = Math.atan2(dy, dx);
        const n = 44;
        const a = wrap((turn * n) / (2 * Math.PI), 1) - 0.5;
        const knob = Math.hypot((a * 2 * Math.PI * t.a) / n, (k - 0.5) * band * t.b) < Math.max(p * 1.1, band * t.b * 0.17);
        if (k < 0.1 || k > 0.92) col = ink;
        else if (knob) col = k > 0.5 ? glint : stud;
        else {
          const grain = noise(Math.floor(turn * 40), Math.floor(k * 5)) * 0.8;
          col = rim[Math.max(0, Math.min(3, Math.floor((lit ? 3.1 - Math.abs(k - 0.72) * 4.4 : 2.7 - Math.abs(k - 0.3) * 4) + grain * 0.7 + dither * 0.6 - 0.3)))]!;
        }
      } else {
        // The cloth: a pool of light in the middle that falls off to the edge.
        const gone = r / (1 - band);
        let tone = 3.35 - 2.5 * Math.hypot(dx * 0.95, (sy - focus) / t.b) ** 1.5;
        if (gone > 0.955) tone -= 1.6;
        let mark: readonly [number, number, number] | null = null;
        if (look.weave === 'felt') tone += (noise(Math.floor(u * 11), Math.floor(v * 11)) - 0.5) * 0.9;
        else {
          const a = wrap((u + v) * 0.62, 1);
          const b = wrap((u - v) * 0.62, 1);
          const da = Math.min(a, 1 - a);
          const db = Math.min(b, 1 - b);
          const fine = p * deep / (sy - horizon) / cell; // cells per big pixel
          if (Math.max(da, db) < Math.max(0.055, fine * 0.9)) mark = a < 0.5 ? glint : stud;
          else if (Math.min(da, db) < Math.max(0.03, fine * 0.6)) tone -= 1.5;
          else tone += (0.5 - Math.max(a, 1 - b)) * 0.9 + 0.2;
        }
        // Stitching along the edge.
        const stitch = Math.abs(gone - 0.885) < (p * 0.55) / t.b && wrap(Math.atan2(dy, dx) * 34, 1) < 0.62;
        // The emblem, lying on the table.
        const ex = Math.floor((u / emblemCells + 0.5) * ew);
        const ey = Math.floor(((v - alongFocus) / emblemCells + 0.5) * eh);
        const sign = emblem[ey]?.[ex];
        if (sign && sign !== '.') { tone += sign === 'K' ? -1.1 : 1.15; mark = null; }
        const i = Math.max(0, Math.min(4, Math.floor(tone + dither)));
        col = mark ?? (stitch ? thread : cloth[i]!);
      }
      const at = (y * W + x) * 4;
      img.data[at] = col[0];
      img.data[at + 1] = col[1];
      img.data[at + 2] = col[2];
      img.data[at + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

/** `table` in px of the arena (tablelayout.ts). The picture fills everything below the top bar. */
export function TableScene({ table, arena }: { table: Ellipse | null; arena: React.RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = useFrame();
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
    const w = page.clientWidth;
    const top = a.offsetTop - 5;
    const h = game.offsetHeight + parseFloat(pad.paddingBottom) - top;
    setBox({ left, top, w, h });
    const p = Math.max(2, Math.round((w < 700 ? 2 : 3) * Math.max(1, w / 1600)));
    const skin = PACKS[look]?.skin;
    paintTable(c, w, h, { ...table, x: table.x + a.offsetLeft - left, y: table.y + 5 }, a.offsetHeight * 0.5, p, skin?.table ?? OLD, skin?.emblem ?? EMBLEM);
  }, [table?.x, table?.y, table?.a, table?.b, look, size]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas className="table-scene" ref={ref} aria-hidden="true" style={box ? { left: box.left, top: box.top, width: box.w, height: box.h } : { width: 0, height: 0 }} />;
}
