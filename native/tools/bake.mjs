// Takes the art over from the web version, so that it is drawn only once: the cards with their characters and moves, the
// room around the table, the night of the title page, frames and icons. Run it after changing any of them:
//   node native/tools/bake.mjs        → Game/data/art.bin, effects.bin and the fonts
// It opens the web app's own modules in a browser (npx playwright install chromium) and lets them paint.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT ?? '@playwright/test').then((m) => m.default ?? m);
const web = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const out = new URL('../Game/data/', import.meta.url);
mkdirSync(out, { recursive: true });
const port = 5198;
const server = spawn('npx', ['vite', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], { cwd: web, stdio: 'ignore', detached: true });
const url = `http://127.0.0.1:${port}/`;
for (let i = 0; ; i++) {
  if (await fetch(url).then((r) => r.ok, () => false)) break;
  if (i > 60) throw new Error('the web app did not start');
  await new Promise((r) => setTimeout(r, 500));
}

/** The shapes of a window the room is painted for; the nearest is used. Never narrower than 1366 or lower than 768 (Layout.cs). */
const SHAPES = [[1366, 1024], [1366, 854], [1366, 768], [1536, 768], [1820, 768]];

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => { throw e; });
await page.goto(url);
const { info, pictures, effects } = await page.evaluate(async (SHAPES) => {
  const load = (p) => import(/* @vite-ignore */ `/src/${p}`);
  const [cards, moves, pixel, data, room, hall, sky, faces, fx] = await Promise.all(['art/cards.ts', 'art/moves.ts', 'art/Pixel.tsx', 'art/data.ts', 'room.ts', 'oldhall.ts', 'skyline.ts', 'art/portraits.ts', 'fx/cardfx.ts'].map(load));
  const pictures = [];
  const add = (name, img) => {
    let s = '';
    const d = img.data;
    for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192));
    pictures.push({ name, w: img.width, h: img.height, px: btoa(s) });
  };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const grid = (name, rows, palette = data.PALETTE) => {
    const img = new ImageData(Math.max(...rows.map((r) => r.length)), rows.length);
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch === '.' || ch === ' ') return;
      img.data.set([...rgb(palette[ch] ?? '#ff00ff'), 255], (y * img.width + x) * 4);
    }));
    add(name, img);
  };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const shape = (name, w, h, d) => {
    const g = canvas(w, h).getContext('2d');
    g.fillStyle = '#fff';
    g.fill(new Path2D(d), 'evenodd');
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) img.data.set(img.data[i + 3] > 127 ? [255, 255, 255, 255] : [0, 0, 0, 0], i);
    add(name, img);
  };

  // ---- the cards: pictures as they are in cards.ts, and every move sampled at 121 moments
  const N = 120;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const deck = {};
  for (const [k, v] of Object.entries(cards.CARDS)) {
    const mv = moves.MOVES[k];
    const tracks = {};
    for (const n of new Set(['all', ...v.parts.map((q) => q.n)])) {
      if (!mv.parts[n]) continue;
      const a = [];
      for (let i = 0; i <= N; i++) { const q = moves.pose(mv, n, i / N); a.push(r3(q.r), r3(q.x), r3(q.y), r3(q.sx), r3(q.sy), r3(q.b), q.on ? 1 : 0, q.off ? 1 : 0); }
      tracks[n] = a;
    }
    deck[k] = { ...v, move: { ms: mv.ms, pop: mv.pop, hit: mv.hit, smear: mv.smear ?? [], tracks } };
  }
  const suits = ['hearts', 'diamonds', 'clubs', 'spades', 'white', 'black'].map((s) => {
    const c = pixel.suitColours(s);
    grid(`suit/${s}`, data.SUIT_ICONS[pixel.ART_SUIT[s]].rows, { ...data.PALETTE, S: c.main, s: c.dark, L: c.light });
    return { id: s, name: pixel.SUIT_NAME[s], ...c };
  });

  // ---- the effects of the moves: the little drawings that fly about, and for every card what is thrown when. Each effect is
  // run a few times with a clock of its own, because it throws dice too. The three marks stand for the suit's colours (Particles.cs).
  const MARK = { S: '#010203', L: '#010204', T: '#010205' };
  for (const [name, { rows, colours }] of Object.entries(fx.SPRITES)) {
    if (name.includes(':')) continue;
    grid(`fx/${name}`, rows, { K: '#1d1622', ...Object.fromEntries(Object.entries(colours).map(([k, v]) => [k, MARK[v] ?? v])) });
  }
  const RUNS = 3;
  const both = (v) => (v === undefined ? undefined : typeof v === 'number' ? [v, v] : v);
  const SHAPE = {
    puffs: (x, y, n, o) => ({ x, y, n, ...o }), sparks: (x, y, n, o) => ({ x, y, n, ...o }), throw: (name, x, y, n, o) => ({ name, x, y, n, ...o }), ring: (x, y, rad, o) => ({ x, y, rad, ...o }),
    slash: (x, y, rad, a0, a1, o) => ({ x, y, rad, a0, a1, ...o }), bolt: (x, y, x1, y1, o) => ({ x, y, x1, y1, ...o }), beam: (x, y, dir, len, o) => ({ x, y, dir, len, ...o }),
    glow: (x, y, rad, col, o = {}) => ({ x, y, rad, ramp: [col], ...o }), cracks: (x, y, n, o) => ({ x, y, n, ...o }), shout: (name, x, y, o) => ({ name, x, y, ...o }),
  };
  const record = (key) => {
    const mv = moves.MOVES[key];
    const f = Object.create(fx.Fx.prototype);
    const calls = [];
    const plans = [];
    let t = 0;
    Object.assign(f, { ms: mv.ms, hit: mv.ms * mv.hit, back: false, c: { main: '@m', dark: '@d', light: '@l', tint: '@t' }, magic: ['#ffffff', '@t', '@l', '@m', '@d'], at: (ms, fn) => plans.push([Math.max(ms, t), fn]) });
    for (const [what, shape] of Object.entries(SHAPE)) f[what] = (...a) => {
      const { life, ...o } = shape(...a);
      calls.push(JSON.parse(JSON.stringify({ t: Math.round(t), is: what, back: f.back || undefined, life: both(life), ...o }), (_, v) => (typeof v === 'number' ? r3(v) : v)));
    };
    fx.EFFECTS[key](f);
    while (plans.length) {
      plans.sort((a, b) => a[0] - b[0]);
      const [ms, fn] = plans.shift();
      t = ms;
      fn();
    }
    return calls;
  };
  const effects = Object.fromEntries(Object.keys(cards.CARDS).map((k) => [k, { quake: fx.QUAKE[k] ?? 0, runs: Array.from({ length: RUNS }, () => record(k)) }]));

  // ---- the room around the table, for some shapes of the window; in battles the table lies lower
  const P = 3;
  const PAD = 16;
  const rooms = [];
  for (const [w, h] of SHAPES) for (const battle of [false, true]) {
    const W = Math.ceil((w - 2 * PAD) / P);
    const H = Math.ceil((h - 2 * PAD) / P);
    // The same numbers as in Layout.cs.
    const top = battle ? 155 : 87;
    const bottom = h - 194;
    const far = 39.2;
    const b = ((bottom - top + (h - 24 - bottom + 12)) * 1.03 - far) / 2;
    const s = room.stageOf(W, H, { x: (w / 2 - PAD) / P, y: (top + far + b - PAD) / P, a: Math.min((w - 56) / 2 - 12, b * 1.9) / P, b: b / P }, ((top + bottom) / 2 - PAD) / P);
    const name = `room/${w}x${h}${battle ? 'b' : ''}`;
    add(name, room.paintScene(s, hall.OLD_TABLE, data.EMBLEM));
    const live = (hall.OLD_TABLE.room.live?.(s) ?? []).flatMap((l, i) => {
      const x = Math.max(0, l.x - (l.x & 1));
      const y = Math.max(0, l.y);
      const box = { x, y, w: Math.min(W, l.x + l.w) - x, h: Math.min(H, l.y + l.h) - y };
      if (box.w <= 0 || box.h <= 0) return [];
      for (let f = 0; f < l.frames; f++) add(`${name}/${i}/${f}`, room.paintScene(s, hall.OLD_TABLE, data.EMBLEM, box, f / l.frames));
      return [{ i, x, y, frames: l.frames, ms: l.ms, jumpy: !!l.jumpy }];
    });
    rooms.push({ w, h, battle, live });
  }

  // ---- the night of the title page
  const night = sky.paintNight(640, 256, 'medieval', 0.66, 0.36);
  for (const k of ['still', 'front']) add(`night/${k}`, night[k].getContext('2d').getImageData(0, 0, 640, 256));

  // ---- frames, icons, textures
  const flag = (c) => ({ ...data.STONE_PALETTE, F: data.SUIT_COLOURS[c].main, f: data.SUIT_COLOURS[c].dark });
  grid('tower/left', data.TOWER, flag('crimson'));
  grid('tower/right', data.TOWER.map((r) => [...r.padEnd(64, '.')].reverse().join('')), flag('azure'));
  grid('emblem', data.EMBLEM);
  grid('bot', data.BOT_ICON);
  grid('coin', data.DEALER_COIN);
  grid('d20', data.D20, { K: '#1d1622', V: '#ffe9a0', F: '#ffe27a', Y: '#f4c542', y: '#b8862b', u: '#8a5f14' });
  const shield = { K: '#1d1622', V: '#ffe9a0', Y: '#f4c542', y: '#a8741f', N: '#2c3c5d', n: '#1c2740', W: '#fbf3dc', w: '#b9ab8c', R: '#ff9a85', r: '#b04a3c' };
  grid('shield', data.SHIELD, shield);
  for (const [ch, rows] of Object.entries(data.DIGITS)) {
    const g = rows.map((r) => r.replaceAll('0', '.'));
    grid(`digit/${ch}`, [...g, '.'.repeat(g[0].length)].map((r, y) => [...r].map((c, x) => (c === '1' ? 'W' : g[y - 1]?.[x] === '1' ? 'w' : '.')).join('')), shield);
    grid(`digit/-/${ch}`, [...g, '.'.repeat(g[0].length)].map((r, y) => [...r].map((c, x) => (c === '1' ? 'R' : g[y - 1]?.[x] === '1' ? 'r' : '.')).join('')), shield);
  }
  shape('icon/star', 11, 11, 'M5 0h1v2h1v2h4v1h-1v1h-1v1h-1v2h1v2h-2v-1h-1v-1h-1v1h-1v1h-2v-2h1v-2h-1v-1h-1v-1h-1v-1h4v-2h1z');
  shape('icon/menu', 20, 20, 'M3 3h14v1h1v1h-1v1H3V5H2V4h1zM3 9h14v1h1v1h-1v1H3v-1H2v-1h1zM3 15h14v1h1v1h-1v1H3v-1H2v-1h1z');
  shape('icon/cup', 24, 24, 'M6 2h12v2h4v5h-1v2h-1v1h-2v1h-1v2h-2v1h-2v3h2v1h2v2H7v-2h2v-1h2v-3H9v-1H7v-2H6v-1H4v-1H3V9H2V4h4zM4 6v3h1v1h1V6zM18 6v4h1V9h1V6z');
  shape('icon/screen', 24, 24, 'M3 3h7v3H6v4H3zM14 3h7v7h-3V6h-4zM3 14h3v4h4v3H3zM18 14h3v7h-7v-3h4z');
  shape('icon/window', 24, 24, 'M7 3h3v7H3V7h4zM14 3h3v4h4v3h-7zM3 14h7v7H7v-4H3zM14 14h7v3h-4v4h-3z');
  shape('icon/keyboard', 24, 24, 'M2 5h20v1h1v12h-1v1H2v-1H1V6h1zM4 8v2h2V8zM8 8v2h2V8zM12 8v2h2V8zM16 8v2h4V8zM4 12v2h3v-2zM9 12v2h2v-2zM13 12v2h2v-2zM17 12v2h3v-2zM7 16v1h10v-1z');
  const css = getComputedStyle(document.documentElement);
  for (const t of ['parchment-edge', 'speckle', 'stars', 'cardback']) {
    const img = new Image();
    img.src = css.getPropertyValue(`--tex-${t}`).trim().slice(5, -2).replaceAll("\\'", "'");
    await img.decode();
    const g = canvas(img.width, img.height).getContext('2d');
    g.drawImage(img, 0, 0);
    add(`tex/${t}`, g.getImageData(0, 0, img.width, img.height));
  }
  const { stars, windows, smoke, flags, look, ground } = night;
  const portraits = { size: [faces.PORTRAIT.w, faces.PORTRAIT.h], else: faces.FACE_ELSE, ...Object.fromEntries(Object.entries(faces.FACES).filter(([k]) => !k.includes(':'))) };
  return { effects, info: { faces: portraits, codes: cards.CODES, fixed: cards.FIXED, suits, cards: deck, rooms, night: { stars, windows, smoke, flags, ground, lit: look.lit, cloud: look.cloud, flag: look.flag, mist: look.sky[5] } }, pictures };
}, SHAPES);
await browser.close();
process.kill(-server.pid);

// ---- one file: the words and numbers, then every picture as an index into its own colours (or as it is, with too many)
const parts = [];
const int = (v, bytes = 4) => { const b = Buffer.alloc(bytes); b.writeUIntLE(v, 0, bytes); parts.push(b); };
const text = (s) => { const b = Buffer.from(s); int(b.length); parts.push(b); };
text(JSON.stringify(info));
int(pictures.length);
for (const { name, w, h, px } of pictures) {
  const raw = Buffer.from(px, 'base64');
  const colours = new Map();
  const at = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) {
    const c = raw[i * 4 + 3] ? raw.readUInt32LE(i * 4) : 0;
    if (!colours.has(c)) colours.set(c, colours.size);
    at[i] = colours.get(c) & 255;
  }
  text(name);
  int(w, 2);
  int(h, 2);
  if (colours.size > 256) { int(0, 2); parts.push(raw); continue; }
  int(colours.size, 2);
  for (const c of colours.keys()) int(c);
  parts.push(at);
}
const whole = Buffer.concat(parts);
const packed = deflateSync(whole, { level: 9 });
writeFileSync(new URL('art.bin', out), packed);
const played = deflateSync(JSON.stringify(effects), { level: 9 });
writeFileSync(new URL('effects.bin', out), played);
console.log(`the effects: ${(played.length / 1024).toFixed(0)} KB`);
console.log(`${Object.keys(info.cards).length} cards, ${pictures.length} pictures: ${(packed.length / 1024).toFixed(0)} KB (${(whole.length / 1048576).toFixed(1)} MB unpacked)`);
