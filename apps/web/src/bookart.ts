// The story book, drawn (D-205): its cover in each look, its pages, the table it lies on, a page that turns, the shutters before
// a place that nobody has seen yet. All in cells: one pixel here is one pixel of the pictures in it. Sizes: bookplan.ts.
import { cog } from './bossentrance.tsx';
import { EMBLEM, PALETTE } from './art/data.ts';
import type { LookId } from './art/theme.ts';
import { EDGE } from './bookplan.ts';
import type { BookLayout } from './bookplan.ts';

type G = CanvasRenderingContext2D;
const INK = '#1d1622';
const noise = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]] as const;
/** Between two steps the dots decide. */
const step = (ramp: readonly string[], v: number, x: number, y: number) => ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(v + (BAYER[y & 3]![x & 3]! + 0.5) / 16)))]!;

export const sheet = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** Pixel by pixel; null: nothing there. */
function pixels(w: number, h: number, of: (x: number, y: number) => string | null): HTMLCanvasElement {
  const c = sheet(w, h);
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const px = new Uint32Array(img.data.buffer);
  const known = new Map<string, number>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const hex = of(x, y);
    if (!hex) continue;
    let v = known.get(hex);
    if (v === undefined) known.set(hex, (v = (0xff000000 | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)) >>> 0));
    px[y * w + x] = v;
  }
  g.putImageData(img, 0, 0);
  return c;
}
const box = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

// ---- colours, dark to light ---------------------------------------------------------------------
const LEATHER = ['#220d10', '#381617', '#4f211d', '#673026', '#804232', '#9d5b40'];
const GOLD = ['#5a3514', '#96601f', '#cf962f', '#f4c542', '#ffe9a0'];
const BRASS = ['#3a2118', '#5e3014', '#8a551f', '#b87a2b', '#dc9b2a', '#f8d050'];
const COPPER = ['#3d1613', '#6a2a20', '#9a4630', '#c86e48', '#efa67a'];
const PAPER: Record<LookId, readonly string[]> = {
  medieval: ['#7d6040', '#a88a5c', '#cdb27f', '#e2ce9f', '#eedfb9', '#f5ead0'],
  clockwork: ['#735238', '#9c7850', '#c5a474', '#dcc297', '#ead7b2', '#f3e7cb'],
};
const DESK: Record<LookId, readonly string[]> = {
  medieval: ['#0d0a12', '#17101a', '#241721', '#332028', '#432b2d', '#54372f'],
  clockwork: ['#0b0d12', '#131820', '#1c242c', '#283238', '#364143', '#46514d'],
};

// ---- the cover ----------------------------------------------------------------------------------
/** A metal corner: `sx`, `sy`: which way it looks. */
function corner(g: G, x: number, y: number, sx: number, sy: number, size: number, ramp: readonly string[]) {
  for (let j = 0; j < size; j++) for (let i = 0; i < size - j; i++) {
    const rim = i === size - j - 1 || (i === 0 && j === size - 1);
    const c = rim ? INK : i === 0 || j === 0 ? ramp.at(-2)! : i + j === size - 2 ? ramp[1]! : ramp[(i + j) % 5 === 0 ? 3 : 2]!;
    box(g, c, sx > 0 ? x + i : x - 1 - i, sy > 0 ? y + j : y - 1 - j, 1, 1);
  }
  const [a, b] = [sx > 0 ? x + 3 : x - 4, sy > 0 ? y + 3 : y - 4];
  box(g, INK, a - 1, b, 3, 1); box(g, INK, a, b - 1, 1, 3); box(g, ramp.at(-1)!, a, b, 1, 1);
}
function rivet(g: G, x: number, y: number, ramp: readonly string[] = BRASS) {
  box(g, ramp[0]!, x - 1, y, 3, 1); box(g, ramp[0]!, x, y - 1, 1, 3); box(g, ramp.at(-1)!, x, y, 1, 1); box(g, ramp.at(-1)!, x - 1, y - 1, 1, 1);
}
/** Where the little window with the gears is on a cover of the Clockwork Court. */
const windowOf = (w: number, h: number) => ({ x: Math.round(w / 2 + 2), y: Math.round(h * 0.45), r: Math.round(Math.min(w, h) * 0.24) });

/** The closed book from the front: `top`: its back is above, not on the left. */
export function paintCover(look: LookId, w: number, h: number, top = false): HTMLCanvasElement {
  const back = Math.max(6, Math.round((top ? h : w) * 0.07));
  const iron = look === 'clockwork';
  const cut = (x: number, y: number) => { const [a, b] = [Math.min(x, w - 1 - x), Math.min(y, h - 1 - y)]; return a + b < 2; };
  const c = pixels(w, h, (x, y) => {
    if (cut(x, y)) return null;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) === 2) return INK;
    const [s, along] = top ? [y, x] : [x, y];
    if (s === back) return INK;
    if (s < back) {
      const round = 1 + 3 * Math.sin((Math.PI * (s + 0.5)) / back);
      const band = Math.abs((((along - 9) % 24) + 24) % 24 - 12) < 2;
      return step(iron ? COPPER : LEATHER, round + (band ? 1 : 0) - 0.3, x, y);
    }
    const [dx, dy] = [Math.min(x - (top ? 0 : back), w - x), Math.min(y - (top ? back : 0), h - y)];
    const edge = Math.min(dx, dy);
    if (iron) {
      // Four plates, lit from above; each of them a little different.
      const [mx, my] = [Math.round((w + (top ? 0 : back)) / 2), Math.round((h + (top ? back : 0)) / 2)];
      if (x === mx || y === my) return BRASS[0]!;
      if (x === mx + 1 || y === my + 1) return BRASS[4]!;
      const plate = (x > mx ? 1 : 0) + (y > my ? 2 : 0);
      return step(BRASS, 2.1 + 0.35 * noise(plate, 4) + (edge < 3 ? 1.1 : 0) - 0.8 * ((y % my) / my) + (noise(Math.floor(x / 7), y) > 0.86 ? 0.6 : 0), x, y);
    }
    // Leather: dark in the middle, rubbed light where hands were.
    const worn = Math.max(0, 1 - edge / 9) * 1.7 + (noise(Math.floor(x / 3), Math.floor(y / 2)) - 0.5) * 0.9;
    const creased = noise(Math.floor((x + y * 0.7) / 2), Math.floor((x - y) / 9)) > 0.93 ? -0.9 : 0;
    return step(LEATHER, 1.75 + worn + creased, x, y);
  });
  const g = c.getContext('2d')!;
  const [l, t] = top ? [0, back] : [back, 0];
  if (iron) {
    for (const [px, py] of [[l + 5, t + 5], [w - 6, t + 5], [l + 5, h - 6], [w - 6, h - 6]] as const) rivet(g, px, py);
    for (let k = 1; k < 4; k++) { rivet(g, Math.round(l + ((w - l) * k) / 4) + (k === 2 ? 4 : 0), t + 5); rivet(g, Math.round(l + ((w - l) * k) / 4) + (k === 2 ? 4 : 0), h - 6); }
    const o = windowOf(w, h);
    for (const [r, col] of [[o.r + 4, INK], [o.r + 3, BRASS[5]!], [o.r + 2, BRASS[3]!], [o.r + 1, BRASS[1]!], [o.r, '#120d14']] as const) round(g, o.x, o.y, r, col);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.39; box(g, BRASS[0]!, Math.round(o.x + Math.cos(a) * (o.r + 2)), Math.round(o.y + Math.sin(a) * (o.r + 2)), 1, 1); }
  } else {
    // A line of gold all round, dotted, and one beside it that is only pressed in.
    for (const [d, col, gap] of [[5, GOLD[2]!, 0], [7, GOLD[1]!, 3]] as const) {
      const [x0, y0, x1, y1] = [l + d, t + d, w - 1 - d, h - 1 - d];
      for (let x = x0; x <= x1; x++) if (!gap || x % gap) { box(g, noise(x, 1) > 0.88 ? GOLD[0]! : col, x, y0, 1, 1); box(g, noise(x, 2) > 0.88 ? GOLD[0]! : col, x, y1, 1, 1); }
      for (let y = y0; y <= y1; y++) if (!gap || y % gap) { box(g, noise(3, y) > 0.88 ? GOLD[0]! : col, x0, y, 1, 1); box(g, noise(4, y) > 0.88 ? GOLD[0]! : col, x1, y, 1, 1); }
    }
    const [eh, ew] = [EMBLEM.length, EMBLEM[0]!.length];
    const [cx, cy] = [Math.round((w + l) / 2), Math.round((h + t) / 2 - 1)];
    const r = Math.round(ew / 2) + 4;
    if (w - l > 2 * r + 18 && h - t > 2 * r + 14) for (const [q, col] of [[r + 2, INK], [r + 1, GOLD[3]!], [r, GOLD[1]!], [r - 1, LEATHER[0]!]] as const) round(g, cx, cy, q, col);
    EMBLEM.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') box(g, PALETTE[ch] ?? INK, cx - Math.floor(ew / 2) + i, cy - Math.floor(eh / 2) + j, 1, 1); }));
  }
  const metal = iron ? COPPER : GOLD;
  const size = Math.max(9, Math.round(Math.min(w, h) * 0.11));
  if (!top) { corner(g, l + 1, 1, 1, 1, size - 3, metal); corner(g, l + 1, h - 1, 1, -1, size - 3, metal); }
  else corner(g, 1, h - 1, 1, -1, size, metal);
  corner(g, w - 1, h - 1, -1, -1, size, metal);
  if (top) { corner(g, 1, t + 1, 1, 1, size - 3, metal); corner(g, w - 1, t + 1, -1, 1, size - 3, metal); } else corner(g, w - 1, 1, -1, 1, size, metal);
  // The clasp: a strap with a buckle, or a latch with a keyhole.
  const [kw, kh] = [Math.max(12, Math.round((top ? h : w) * 0.13)), 11];
  const [kx, ky] = top ? [Math.round(w / 2) - 5, h - kw] : [w - kw, Math.round(h / 2) - 5];
  const clasp = (a: number, b: number, cw: number, ch: number, col: string) => (top ? box(g, col, kx + b, ky + a, ch, cw) : box(g, col, kx + a, ky + b, cw, ch));
  clasp(-1, 0, kw, kh, INK);
  clasp(0, 1, kw - 1, kh - 2, iron ? COPPER[2]! : LEATHER[4]!);
  clasp(0, 1, kw - 1, 1, iron ? COPPER[4]! : LEATHER[5]!);
  clasp(0, kh - 2, kw - 1, 1, iron ? COPPER[1]! : LEATHER[1]!);
  clasp(2, -1, 7, kh + 2, INK);
  clasp(3, 0, 5, kh, metal[3]!);
  clasp(3, 0, 1, kh, metal[4]!);
  clasp(7, 1, 1, kh - 1, metal[1]!);
  clasp(5, 4, 1, 3, INK);
  return c;
}
function round(g: G, x: number, y: number, r: number, col: string) {
  g.fillStyle = col;
  for (let j = -r; j <= r; j++) { const w = Math.round(Math.sqrt(r * r - j * j + r * 0.6)); g.fillRect(x - w, y + j, 2 * w + 1, 1); }
}
/** What turns behind the little window, on a cover that lies at x, y; `t` in seconds, in steps, like a clock. */
export function coverGears(g: G, look: LookId, x: number, y: number, w: number, h: number, t: number): void {
  if (look !== 'clockwork') return;
  const o = windowOf(w, h);
  const turn = Math.floor(t * 6) / 24;
  g.save();
  g.beginPath();
  g.arc(x + o.x + 0.5, y + o.y + 0.5, o.r, 0, 7);
  g.clip();
  cog(g, x + o.x - o.r * 0.28, y + o.y + o.r * 0.22, o.r * 0.74, turn, 12, ['#ffe27a', '#c98a2b', '#7a4a1c'], 2);
  cog(g, x + o.x + o.r * 0.66, y + o.y - o.r * 0.5, o.r * 0.46, -turn * 1.6 + 0.2, 8, ['#efa67a', '#b25a3a', '#5e2a1c'], 0);
  g.restore();
}

// ---- the table under it -------------------------------------------------------------------------
export function paintDesk(look: LookId, w: number, h: number): HTMLCanvasElement {
  const ramp = DESK[look];
  const far = Math.hypot(w / 2, h / 2);
  return pixels(w, h, (x, y) => {
    const light = 4.4 * (1 - Math.hypot(x - w / 2, (y - h / 2) * 1.15) / far);
    if (look === 'clockwork') {
      const [u, v] = [x % 48, y % 36];
      if (u === 0 || v === 0) return step(ramp, light - 1.2, x, y);
      if ((u === 5 || u === 43) && (v === 5 || v === 31)) return step(ramp, light + 1.4, x, y);
      return step(ramp, light + (u === 1 || v === 1 ? 0.7 : 0) + (noise(Math.floor(x / 48), Math.floor(y / 36)) - 0.5) * 0.7, x, y);
    }
    const plank = Math.floor(y / 21);
    const v = y % 21;
    const end = Math.floor(noise(plank, 5) * w);
    if (v === 0 || (x === end && v)) return step(ramp, light - 1.5, x, y);
    const grain = noise(Math.floor((x + noise(plank, 2) * 90) / 17), y) > 0.7 ? -0.6 : 0;
    return step(ramp, light + (v === 1 ? 0.6 : 0) + grain + (noise(plank, 1) - 0.5) * 0.8, x, y);
  });
}

// ---- the pages ----------------------------------------------------------------------------------
/** The open book with empty pages, on a sheet as large as its cover. */
export function paintOpen(look: LookId, L: BookLayout): HTMLCanvasElement {
  const { cover: C, tall } = L;
  const iron = look === 'clockwork';
  const [lw, lh] = [L.left.w, L.left.h];
  const paper = PAPER[look];
  const c = pixels(C.w, C.h, (x, y) => {
    const corner = Math.min(x, C.w - 1 - x) + Math.min(y, C.h - 1 - y);
    if (corner < 2) return null;
    const e = Math.min(x, C.w - 1 - x, y, C.h - 1 - y);
    if (e === 0 || corner === 2) return INK;
    if (e < EDGE - 1) return iron ? step(BRASS, 1.6 + (e === 1 ? 2.2 : 0) + (noise(Math.floor(x / 5), Math.floor(y / 5)) - 0.5), x, y) : step(LEATHER, 1.6 + (e === 1 ? 1.4 : 0) + (noise(x >> 1, y >> 1) - 0.5), x, y);
    if (e === EDGE - 1) return INK;
    const [px, py] = [x - EDGE, y - EDGE];
    // How far from the fold, and from the outer edge of its page.
    const s = tall ? (py < lh ? lh - 1 - py : py - lh) : px < lw ? lw - 1 - px : px - lw;
    const out = tall ? (py < lh ? py : L.right.h - 1 - (py - lh)) : px < lw ? px : 2 * lw - 1 - px;
    const side = tall ? Math.min(px, lw - 1 - px) : Math.min(py, lh - 1 - py);
    if (s === 0) return paper[0]!;
    // The other pages below, seen from their edge.
    if (out < 4) return out % 2 ? paper[1]! : paper[3]!;
    if (side === 0) return paper[2]!;
    const fold = s < 14 ? 2.6 * (1 - s / 14) ** 1.6 : 0;
    const rim = Math.max(0, 1 - side / 5) * 0.5 + Math.max(0, 1 - (out - 4) / 6) * 0.6;
    return step(paper, 4.35 - fold - rim + (noise(x, y) > 0.985 ? -1 : 0) + (noise(Math.floor(x / 9), Math.floor(y / 7)) - 0.5) * 0.35, x, y);
  });
  const g = c.getContext('2d')!;
  const metal = iron ? COPPER : GOLD;
  for (const [x, y, sx, sy] of [[1, 1, 1, 1], [C.w - 1, 1, -1, 1], [1, C.h - 1, 1, -1], [C.w - 1, C.h - 1, -1, -1]] as const) corner(g, x, y, sx, sy, 9, metal);
  if (iron) for (let x = 24; x < C.w - 14; x += 20) { rivet(g, x, 2); rivet(g, x, C.h - 3); }
  // A frame for the picture, and a flourish below it if there is room (in the Clockwork Court a gear turns in it: pageGear).
  const [fx, fy] = [L.pic.x - C.x, L.pic.y - C.y];
  box(g, paper[1]!, fx - 3, fy - 3, L.pic.w + 6, L.pic.h + 6);
  box(g, paper[4]!, fx - 2, fy - 2, L.pic.w + 4, L.pic.h + 4);
  box(g, INK, fx - 1, fy - 1, L.pic.w + 2, L.pic.h + 2);
  const spot = flourish(L);
  if (spot) {
    const [mx, my] = [spot.x - C.x, spot.y - C.y];
    for (const s of [-1, 1]) for (let i = 5; i < 30; i++) if ((i < 24 || i % 2) && (!iron || i > 7)) box(g, paper[1]!, mx + s * i, my + (i > 9 && i < 15 ? -1 : 0), 1, 1);
    if (!iron) for (let i = 0; i < 4; i++) { box(g, '#9b3a2c', mx - 3 + i, my - i, 7 - 2 * i, 1); box(g, '#9b3a2c', mx - 3 + i, my + i, 7 - 2 * i, 1); }
  }
  return c;
}
/** The middle of the flourish under the picture, on the whole stage. */
function flourish({ left, pic }: BookLayout): { x: number; y: number } | null {
  const from = pic.y + pic.h + 3;
  const room = left.y + left.h - from;
  return room >= 12 ? { x: pic.x + Math.floor(pic.w / 2), y: from + Math.floor(room / 2) - 1 } : null;
}
export function pageGear(g: G, look: LookId, L: BookLayout, t: number): void {
  const at = look === 'clockwork' && flourish(L);
  if (at) cog(g, at.x + 0.5, at.y + 0.5, 5.4, Math.floor(t * 4) / 32, 8, ['#ffe27a', '#c98a2b', '#7a4a1c'], 0);
}
/** Writing that can't be read, on a page that is turning. x, y: where the words begin on this sheet. */
export function scribble(g: G, look: LookId, text: string, x: number, y: number, w: number, h: number): void {
  const [line, letter] = [6, 2.1];
  g.fillStyle = PAPER[look][0]!;
  let [at, row] = [0, 12];
  for (const word of text.split(/\s+/)) {
    const long = Math.max(2, Math.round(word.length * letter));
    if (at + long > w) { at = 0; row += line; }
    if (row > h - 6) break;
    g.fillRect(x + at, y + row, long, 2);
    at += long + 3;
  }
  g.fillRect(x, y + 1, Math.round(w * 0.45), 4);
}

/**
 * A leaf on its way over the fold, `k` from 0 (lies right, or below) to 1 (lies left, or above). `front`: its side that is seen
 * first, `back`: the other one, both in cells times `fine`. It grows towards you in the middle of its way.
 */
export function drawLeaf(g: G, k: number, front: HTMLCanvasElement, back: HTMLCanvasElement, at: { fold: number; start: number; size: number; len: number }, tall: boolean, fine: number): void {
  const a = Math.PI * k;
  const c = Math.cos(a);
  const lift = Math.sin(a);
  const src = c >= 0 ? front : back;
  const n = Math.round(Math.abs(c) * at.size);
  // Its shadow on the page below.
  const dark = Math.round(n + 9 * lift);
  g.fillStyle = `rgba(20, 10, 14, ${0.2 * lift})`;
  if (tall) g.fillRect(at.start, c >= 0 ? at.fold : at.fold - dark, at.len, dark); else g.fillRect(c >= 0 ? at.fold : at.fold - dark, at.start, dark, at.len);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const from = Math.min(at.size - 1, Math.floor(u * at.size));
    const s = c >= 0 ? from : at.size - 1 - from;
    const x = c >= 0 ? at.fold + i : at.fold - 1 - i;
    const grow = Math.round(lift * (9 * u + 4 * Math.sin(Math.PI * u)));
    const shade = Math.round(lift * (c >= 0 ? 0.42 * (1 - u * 0.4) : 0.2 + 0.2 * u) * 12) / 12;
    if (tall) g.drawImage(src, 0, s * fine, at.len * fine, fine, at.start - grow, x, at.len + 2 * grow, 1);
    else g.drawImage(src, s * fine, 0, fine, at.len * fine, x, at.start - grow, 1, at.len + 2 * grow);
    if (shade > 0) {
      g.fillStyle = `rgba(24, 12, 18, ${shade})`;
      if (tall) g.fillRect(at.start - grow, x, at.len + 2 * grow, 1); else g.fillRect(x, at.start - grow, 1, at.len + 2 * grow);
    }
  }
}

// ---- the shelf and the shutters -----------------------------------------------------------------
/** The wall behind the shelf, and its board at row `board`. */
export function paintShelf(w: number, h: number, board: number): HTMLCanvasElement {
  const wood = ['#0f0a10', '#1b1118', '#2a1a1f', '#3c2524', '#52332a', '#6d4632', '#8a5d3d'];
  const far = Math.hypot(w / 2, h / 2);
  return pixels(w, h, (x, y) => {
    const light = 1 - Math.hypot(x - w / 2, y - board * 0.72) / far;
    if (y >= board && y < board + 9) return y === board ? wood[6]! : y === board + 8 ? INK : step(wood, 3.2 + 1.6 * light + (noise(Math.floor(x / 23), y) > 0.7 ? -0.7 : 0), x, y);
    if (y >= board + 9 && y < board + 14) return step(wood, 0.6 * light, x, y);
    const u = x % 27;
    return step(wood, 3.1 * light + (u === 0 ? -1.3 : u === 1 ? 0.5 : 0) + (noise(Math.floor(x / 27) * 7 + (u >> 2), Math.floor(y / 19)) > 0.8 ? -0.5 : 0), x, y);
  });
}
const shutters = new Map<string, string>();
/** A place that nobody has seen yet: its window is shut. `w` x `h` cells, as an image address. */
export function shutterURL(look: LookId, w: number, h: number): string {
  const key = `${look}${w}x${h}`;
  let url = shutters.get(key);
  if (!url) {
    const iron = look === 'clockwork';
    const ramp = iron ? ['#10141a', '#1b2229', '#28323a', '#36424a', '#495760'] : ['#140d12', '#21151a', '#312021', '#432d29', '#583d33'];
    const c = pixels(w, h, (x, y) => {
      const mid = Math.floor(w / 2);
      if (iron) {
        // One that rolls down.
        const v = y % 6;
        if (x < 2 || x >= w - 2) return ramp[1]!;
        return step(ramp, v === 0 ? 0 : v === 1 ? 3.4 : 2.3 - v * 0.22 + (noise(x >> 2, y / 6 | 0) - 0.5) * 0.4, x, y);
      }
      if (x === mid || x === mid - 1) return ramp[0]!;
      const u = (x < mid ? x : w - 1 - x) % 11;
      if ([7, 8, 9].includes(y) || [h - 10, h - 9, h - 8].includes(y)) return y === 7 || y === h - 10 ? ramp[4]! : ramp[3]!;
      return u === 10 ? ramp[0]! : step(ramp, 1.9 + (u === 0 ? 0.7 : 0) + (noise(Math.floor(x / 11) * 3 + u, Math.floor(y / 13)) - 0.5) * 0.9, x, y);
    });
    const g = c.getContext('2d')!;
    if (iron) { box(g, INK, Math.floor(w / 2) - 5, h - 8, 11, 4); box(g, ramp[4]!, Math.floor(w / 2) - 4, h - 7, 9, 2); }
    else for (const x of [Math.floor(w / 2) - 6, Math.floor(w / 2) + 4]) { box(g, INK, x - 1, Math.floor(h / 2) - 2, 4, 5); box(g, '#7d6a4a', x, Math.floor(h / 2) - 1, 2, 3); }
    shutters.set(key, (url = c.toDataURL()));
  }
  return url;
}
