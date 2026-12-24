// The night the title page stands in (intro.tsx, D-093), painted in big whole pixels like everything else: a sky that gets
// warmer towards the horizon, a huge moon, and in front of it the castle of The Old Kingdom or the city of The Clockwork
// Court. What stands still is painted once; a few times a second the stars, the clouds, the windows and the smoke move.
import type { LookId } from './art/theme.ts';

type G = CanvasRenderingContext2D;
type Look = { sky: readonly string[]; moon: readonly string[]; far: string; mid: string; near: string; edge: string; lit: readonly string[]; cloud: string; flag: string };
const LOOKS: Record<LookId, Look> = {
  medieval: {
    sky: ['#0d0a1f', '#141030', '#1d1743', '#2a2058', '#3d2b69', '#583a74', '#7a4c78', '#9c6072'],
    moon: ['#fff6da', '#f3e3b8', '#dcc79c', '#b9a487'], far: '#2b2150', mid: '#1b1538', near: '#0e0b1e', edge: '#4d3f7d',
    lit: ['#ffd66b', '#f7a93b', '#c97a2a'], cloud: '#6b5590', flag: '#b3281c',
  },
  clockwork: {
    sky: ['#120b14', '#1d1119', '#2c181e', '#402124', '#5a2e28', '#7a4029', '#9d562b', '#c0732f'],
    moon: ['#fff0c0', '#f2d894', '#d9b36a', '#a87b43'], far: '#3a2024', mid: '#24141a', near: '#120b10', edge: '#7c4a30',
    lit: ['#ffe08a', '#ffb347', '#e07a2c'], cloud: '#7d5240', flag: '#c98a2b',
  },
};
const noise = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/** 4 x 4 ordered dither: soft steps between two colours with whole pixels. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

type Window = { x: number; y: number; w: number; h: number; p: number };
export type Night = { still: HTMLCanvasElement; front: HTMLCanvasElement; stars: { x: number; y: number; p: number; big: boolean }[]; windows: Window[]; smoke: { x: number; y: number }[]; flags: { x: number; y: number }[]; hands: { x: number; y: number; r: number } | null; look: Look; ground: number };

const canvas = (W: number, H: number) => Object.assign(document.createElement('canvas'), { width: W, height: H });

/** `ground`: where the hill is, as a part of the height. `moonAt`: the middle of the moon. */
export function paintNight(W: number, H: number, id: LookId, ground: number, moonAt: number): Night {
  const look = LOOKS[id];
  const still = canvas(W, H);
  const g = still.getContext('2d')!;
  const horizon = Math.round(H * ground);
  const mx = W / 2;
  const my = Math.round(H * moonAt);
  const mr = Math.min(W * 0.46, H * 0.36);

  // Sky and moon, pixel by pixel.
  const img = g.createImageData(W, H);
  const sky = look.sky.map(rgb);
  const moon = look.moon.map(rgb);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x + 0.5 - mx, y + 0.5 - my) / mr;
    const di = BAYER[(y & 3) * 4 + (x & 3)]!;
    let c: number[];
    if (d < 1) {
      // Lit from the upper left, with a few dark seas.
      let s = 0.55 + 1.5 * Math.max(0, Math.hypot(x - mx + mr * 0.25, y - my + mr * 0.28) / mr - 0.35);
      for (const [cx, cy, r] of [[-0.32, -0.2, 0.24], [0.2, 0.12, 0.3], [0.42, -0.4, 0.15], [-0.12, 0.48, 0.18], [-0.6, 0.26, 0.13]] as const)
        if (Math.hypot(x - mx - cx * mr, y - my - cy * mr) < r * mr * (0.92 + 0.16 * noise(x >> 1, y >> 1))) s += 0.75;
      c = moon[Math.min(3, Math.floor(s + di * 0.9))]!;
    } else {
      // The glow round the moon lifts the sky by a step or two.
      const glow = Math.max(0, 1.9 - d) * 1.7;
      const k = Math.min(sky.length - 1.01, (y / horizon) ** 1.5 * (sky.length - 1) + glow);
      c = sky[Math.floor(k) + (k % 1 > di ? 1 : 0)]!;
    }
    const i = (y * W + x) * 4;
    img.data[i] = c[0]!; img.data[i + 1] = c[1]!; img.data[i + 2] = c[2]!; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);

  const stars = Array.from({ length: Math.round((W * H) / 900) }, (_, i) => ({ x: Math.floor(noise(i, 1) * W), y: Math.floor(noise(i, 2) ** 1.4 * horizon * 0.8), p: noise(i, 3) * 7, big: noise(i, 4) > 0.86 }))
    .filter((s) => Math.hypot(s.x - mx, s.y - my) > mr * 1.12);

  const front = canvas(W, H);
  const f = front.getContext('2d')!;
  const windows: Window[] = [];
  const smoke: Night['smoke'] = [];
  const flags: Night['flags'] = [];
  let hands: Night['hands'] = null;
  const box = (c: string, x: number, y: number, w: number, h: number) => { f.fillStyle = c; f.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const hill = (c: string, top: number, high: number, seed: number, wide: number) => {
    f.fillStyle = c;
    for (let x = 0; x < W; x++) {
      const y = top - high * (0.5 + 0.32 * Math.sin((x / W) * wide + seed) + 0.18 * Math.sin((x / W) * wide * 2.7 + seed * 2)) - Math.floor(noise(x >> 1, seed) * 2);
      f.fillRect(x, Math.round(y), 1, H);
    }
  };
  const u = Math.max(0.8, mr / 74); // the size of the buildings goes with the moon behind them

  hill(look.far, horizon - 6 * u, 20 * u, id === 'medieval' ? 1.3 : 4, 9);

  if (id === 'medieval') {
    const base = horizon + 2;
    /** A tower with battlements or a pointed roof, a light edge towards the moon, and windows. */
    const tower = (x: number, w: number, h: number, roof: number, lights: number) => {
      [x, w, h, roof] = [x * u, w * u, h * u, roof * u];
      const l = mx + x - w / 2;
      box(look.mid, l, base - h, w, h + 30);
      box(look.edge, l, base - h, 1, h);
      if (roof) {
        for (let i = 0; i <= roof; i++) { const half = ((w / 2 + 2 * u) * i) / roof; box(look.mid, mx + x - half, base - h - roof + i, half * 2 + 1, 1); box(look.edge, mx + x - half, base - h - roof + i, 1, 1); }
        box(look.mid, mx + x, base - h - roof - 7 * u, 1, 8 * u);
        flags.push({ x: Math.round(mx + x) + 1, y: Math.round(base - h - roof - 7 * u) });
      } else {
        box(look.mid, l - 2 * u, base - h - 2 * u, w + 4 * u, 4 * u);
        const teeth = Math.max(3, Math.round(w / (5 * u)));
        for (let i = 0; i < teeth; i++) box(look.mid, l - 2 * u + (i * (w + 4 * u - 3 * u)) / (teeth - 1), base - h - 5 * u, 3 * u, 4 * u);
      }
      for (let i = 0; i < lights; i++) windows.push({ x: Math.round(mx + x - 1 + (i % 2 ? w * 0.2 : -w * 0.12)), y: Math.round(base - h + (8 + i * 11) * u), w: Math.max(2, Math.round(2 * u)), h: Math.max(3, Math.round(4 * u)), p: noise(x, i) * 9 });
    };
    // Back to front, tall in the middle.
    tower(-52, 12, 30, 15, 1); tower(56, 13, 34, 17, 1); tower(-33, 15, 44, 0, 2); tower(36, 14, 50, 20, 2);
    tower(-13, 12, 64, 24, 3); tower(13, 18, 54, 0, 3); tower(0, 40, 30, 0, 0); tower(-70, 20, 16, 0, 1); tower(74, 22, 18, 0, 1);
    box(look.mid, mx - 84 * u, base - 12 * u, 170 * u, 40 * u);
    for (let x = -84; x < 86; x += 6) box(look.mid, mx + x * u, base - 15 * u, 3 * u, 4 * u);
    // The gate
    const [gx, gw, gh] = [mx - 6 * u, 12 * u, 13 * u];
    box(look.near, gx, base - gh, gw, gh + 4); box(look.near, gx + 2 * u, base - gh - 2 * u, gw - 4 * u, 3 * u);
    windows.push({ x: Math.round(mx - 1 - 3 * u), y: Math.round(base - 9 * u), w: Math.round(6 * u) + 1, h: Math.round(9 * u), p: 3 });
  } else {
    const base = horizon + 4;
    const block = (x: number, w: number, h: number, lights: number) => {
      const l = mx + x * u - (w * u) / 2;
      box(look.mid, l, base - h * u, w * u, h * u + 30); box(look.edge, l, base - h * u, w * u, 1); box(look.edge, l, base - h * u, 1, h * u);
      for (let i = 0; i < lights; i++) windows.push({ x: Math.round(l + (3 + (i % 3) * 5) * u), y: Math.round(base - h * u + (6 + Math.floor(i / 3) * 8) * u), w: Math.max(2, Math.round(2 * u)), h: Math.max(2, Math.round(3 * u)), p: noise(x, i) * 9 });
    };
    const stack = (x: number, w: number, h: number) => {
      const l = mx + x * u - (w * u) / 2;
      box(look.mid, l, base - h * u, w * u, h * u + 20); box(look.edge, l, base - h * u, 1, h * u);
      box(look.mid, l - 2 * u, base - h * u, (w + 4) * u, 3 * u); box(look.edge, l, base - (h - 12) * u, w * u, 1);
      smoke.push({ x: Math.round(mx + x * u), y: Math.round(base - h * u) });
    };
    stack(-58, 7, 62); stack(-44, 6, 50); stack(50, 8, 70); stack(66, 6, 48);
    block(-66, 30, 26, 4); block(-36, 26, 38, 6); block(38, 28, 34, 6); block(68, 30, 22, 4);
    // The clock tower
    const tw = 24 * u;
    const th = 74 * u;
    box(look.mid, mx - tw / 2, base - th, tw, th + 20); box(look.edge, mx - tw / 2, base - th, 1, th);
    box(look.mid, mx - tw / 2 - 2 * u, base - th - 2 * u, tw + 4 * u, 4 * u);
    for (let i = 0; i <= 24 * u; i++) { const half = ((tw / 2) * i) / (24 * u); box(look.mid, mx - half, base - th - 26 * u + i, half * 2 + 1, 1); box(look.edge, mx - half, base - th - 26 * u + i, 1, 1); }
    const r = 9 * u;
    const cy = base - th + 14 * u;
    for (let y = -r; y <= r; y++) { const half = Math.sqrt(r * r - y * y); box(look.lit[1]!, mx - half, cy + y, half * 2 + 1, 1); }
    for (let y = -r + 1.5; y <= r - 1.5; y++) { const half = Math.sqrt(Math.max(0, (r - 1.5) ** 2 - y * y)); box(look.lit[0]!, mx - half, cy + y, half * 2 + 1, 1); }
    hands = { x: Math.round(mx), y: Math.round(cy), r: r - 2.5 };
    for (let i = 0; i < 6; i++) windows.push({ x: Math.round(mx - 6 * u + (i % 2) * 9 * u), y: Math.round(base - th + (32 + Math.floor(i / 2) * 11) * u), w: Math.max(2, Math.round(2 * u)), h: Math.max(3, Math.round(4 * u)), p: i * 1.7 });
  }
  hill(look.near, horizon + 13 * u, 15 * u, 2.2, 7);
  hill('#07050d', H + 4, (H - horizon) * 0.45, 0.4, 5);
  return { still, front, stars, windows, smoke, flags, hands, look, ground: horizon };
}

/** One picture of the night, `t` in seconds. */
export function drawNight(g: G, n: Night, t: number): void {
  const { width: W, height: H } = g.canvas;
  g.globalAlpha = 1;
  g.drawImage(n.still, 0, 0);
  for (const s of n.stars) {
    const k = Math.sin(t * 1.3 + s.p * 5);
    g.globalAlpha = 0.35 + 0.35 * (k > 0.3 ? 1 : k > -0.5 ? 0.6 : 0.1);
    g.fillStyle = s.p > 5 ? '#ffe9b8' : '#dfe3ff';
    g.fillRect(s.x, s.y, 1, 1);
    if (s.big && k > 0.2) { g.fillRect(s.x - 1, s.y, 3, 1); g.fillRect(s.x, s.y - 1, 1, 3); }
  }
  // Long thin clouds that cross the moon, in three depths.
  g.fillStyle = n.look.cloud;
  for (let c = 0; c < 7; c++) {
    const long = W * (0.22 + 0.2 * noise(c, 11));
    const y = n.ground * (0.3 + 0.62 * noise(c, 12));
    const x = ((noise(c, 13) * (W + 2 * long) + t * (1.2 + 2.2 * noise(c, 14))) % (W + 2 * long)) - long;
    for (let r = 0; r < 4; r++) {
      const k = 1 - Math.abs(r - 1.6) / 3;
      g.globalAlpha = 0.2 + 0.1 * noise(c, 15);
      g.fillRect(Math.round(x + (1 - k) * long * 0.5 + 5 * noise(c, r)), Math.round(y + r * 2), Math.round(long * k), 2);
    }
  }
  g.globalAlpha = 1;
  g.drawImage(n.front, 0, 0);
  for (const w of n.windows) {
    const k = noise(Math.floor(t * 5 + w.p * 9), w.p);
    g.fillStyle = n.look.lit[k > 0.9 ? 2 : k > 0.55 ? 1 : 0]!;
    g.fillRect(w.x, w.y, w.w, w.h);
    g.globalAlpha = 0.16;
    g.fillRect(w.x - 1, w.y - 1, w.w + 2, w.h + 2);
    g.globalAlpha = 1;
  }
  g.fillStyle = n.look.flag;
  for (const f of n.flags) for (let i = 0; i < 8; i++) g.fillRect(f.x + i, f.y + Math.round(Math.sin(t * 5 - i * 0.8) * (i / 7)), 1, Math.max(1, 5 - Math.floor(i / 2)));
  for (const s of n.smoke) for (let i = 0; i < 9; i++) {
    const age = (t * 0.22 + i / 9 + noise(s.x, 1)) % 1;
    const r = 1.5 + age * 7;
    g.globalAlpha = 0.34 * (1 - age);
    g.fillStyle = n.look.cloud;
    const x = Math.round(s.x + age * 22 + Math.sin(age * 9 + s.x) * 2);
    const y = Math.round(s.y - age * 42);
    g.fillRect(x - Math.round(r), y - Math.round(r * 0.7), Math.round(2 * r), Math.round(1.4 * r));
    g.fillRect(x - Math.round(r * 0.6), y - Math.round(r), Math.round(1.2 * r), Math.round(2 * r));
  }
  g.globalAlpha = 1;
  if (n.hands) {
    g.fillStyle = '#2c1710';
    for (const [turn, len] of [[t / 9, 0.92], [t / 108 + 4.1, 0.6]] as const) for (let i = 0; i <= n.hands.r * len; i++) g.fillRect(Math.round(n.hands.x + Math.sin(turn) * i), Math.round(n.hands.y - Math.cos(turn) * i), 1, 1);
  }
  // Mist over the hill
  g.fillStyle = n.look.sky[5]!;
  for (let i = 0; i < 6; i++) {
    g.globalAlpha = 0.09;
    const wave = Math.round(((t * (2 + i * 0.7) + noise(i, 5) * W) % (W * 1.6)) - W * 0.4);
    g.fillRect(wave, n.ground + 2 + i * 3, Math.round(W * (0.4 + 0.3 * noise(i, 6))), 3);
  }
  g.globalAlpha = 1;
  void H;
}
