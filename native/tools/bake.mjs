// Takes the art over from the web version, so that it is drawn only once: the cards with their characters and moves, the
// room around the table, the night of the title page, frames and icons. Run it after changing any of them:
//   node native/tools/bake.mjs              → Game/data/art.bin, effects.bin, book.bin, and the same three for every other theme
//   node native/tools/bake.mjs clockwork    → only that theme's: art-clockwork.bin, effects-clockwork.bin, book-clockwork.bin
// Every time also looks.bin: what the themes are called, and the palette on the button that opens them.
// It opens the web app's own modules in a browser (browser.mjs) and lets them paint. The sounds: sounds.mjs.
// art.bin holds what all themes share and the Old Kingdom. A theme's file holds only what is different in it (D-115).
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { inWebApp } from './browser.mjs';

const out = new URL('../Game/data/', import.meta.url);
mkdirSync(out, { recursive: true });

/** The shapes of a window the room is painted for; the nearest is used. Never narrower than 1366 or lower than 768 (Layout.cs). */
const SHAPES = [[1366, 1024], [1366, 854], [1366, 768], [1536, 768], [1820, 768]];

/** Everything of one look, painted in a page of its own, so that it doesn't matter which others are painted too. */
const paint = (look) => inWebApp(async ({ SHAPES, look }) => {
  const load = (p) => import(/* @vite-ignore */ `/src/${p}`);
  const [cards, moves, pixel, data, room, hall, sky, faces, fx, crack] = await Promise.all(['art/cards.ts', 'art/moves.ts', 'art/Pixel.tsx', 'art/data.ts', 'room.ts', 'oldhall.ts', 'skyline.ts', 'art/portraits.ts', 'fx/cardfx.ts', 'art/crack.ts'].map(load));
  // Another look puts its moves and effects beside the old ones ("clockwork:7"), and its colours on the page.
  const theme = look === 'medieval' ? null : await load('art/theme.ts');
  if (theme) await theme.setLook(look);
  const pack = theme?.PACKS[look] ?? { cards: cards.CARDS, codes: cards.CODES, fixed: cards.FIXED };
  const skin = pack.skin;
  const mine = (k) => (theme && pack.cards[k] ? `${look}:${k}` : k);
  // The Crown (the Road, D-157) looks like nothing but itself: every theme shows the old one (Art.cs), with its effects.
  const all = Object.keys(cards.CARDS);
  const missing = all.filter((k) => !pack.cards[k] && k !== 'crown');
  if (missing.length) throw new Error(`${look} has no cards ${missing.join(', ')}`);
  const table = skin?.table ?? hall.OLD_TABLE;
  const emblem = skin?.emblem ?? data.EMBLEM;
  const pictures = [];
  const put = (to, name, img) => {
    let s = '';
    const d = img.data;
    for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192));
    to.push({ name, w: img.width, h: img.height, px: btoa(s) });
  };
  const add = (name, img) => put(pictures, name, img);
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
  for (const [k, v] of Object.entries(pack.cards).filter(([k]) => all.includes(k))) {
    const mv = moves.MOVES[mine(k)];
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
    const mv = moves.MOVES[mine(key)];
    const f = Object.create(fx.Fx.prototype);
    const calls = [];
    const plans = [];
    let t = 0;
    Object.assign(f, { ms: mv.ms, hit: mv.ms * mv.hit, back: false, c: { main: '@m', dark: '@d', light: '@l', tint: '@t' }, magic: ['#ffffff', '@t', '@l', '@m', '@d'], at: (ms, fn) => plans.push([Math.max(ms, t), fn]) });
    for (const [what, shape] of Object.entries(SHAPE)) f[what] = (...a) => {
      const { life, ...o } = shape(...a);
      calls.push(JSON.parse(JSON.stringify({ t: Math.round(t), is: what, back: f.back || undefined, life: both(life), ...o }), (_, v) => (typeof v === 'number' ? r3(v) : v)));
    };
    fx.EFFECTS[mine(key)](f);
    while (plans.length) {
      plans.sort((a, b) => a[0] - b[0]);
      const [ms, fn] = plans.shift();
      t = ms;
      fn();
    }
    return calls;
  };
  const effects = Object.fromEntries(all.map((k) => [k, { quake: fx.QUAKE[mine(k)] ?? 0, runs: Array.from({ length: RUNS }, () => record(k)) }]));

  grid('crack', crack.crackRows(), { K: crack.CRACK.line, L: crack.CRACK.edge });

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
    add(name, room.paintScene(s, table, emblem));
    const live = (table.room.live?.(s) ?? []).flatMap((l, i) => {
      const x = Math.max(0, l.x - (l.x & 1));
      const y = Math.max(0, l.y);
      const box = { x, y, w: Math.min(W, l.x + l.w) - x, h: Math.min(H, l.y + l.h) - y };
      if (box.w <= 0 || box.h <= 0) return [];
      for (let f = 0; f < l.frames; f++) add(`${name}/${i}/${f}`, room.paintScene(s, table, emblem, box, f / l.frames));
      return [{ i, x, y, frames: l.frames, ms: l.ms, jumpy: !!l.jumpy }];
    });
    rooms.push({ w, h, battle, live });
  }

  // ---- the night of the title page
  const night = sky.paintNight(640, 256, look, 0.66, 0.36);
  for (const k of ['still', 'front']) add(`night/${k}`, night[k].getContext('2d').getImageData(0, 0, 640, 256));

  // ---- frames, icons, textures
  const tower = skin?.tower ?? data.TOWER;
  const flag = (c) => ({ ...(skin?.towerPalette ?? data.STONE_PALETTE), F: data.SUIT_COLOURS[c].main, f: data.SUIT_COLOURS[c].dark });
  grid('tower/left', tower, flag('crimson'));
  grid('tower/right', tower.map((r) => [...r.padEnd(64, '.')].reverse().join('')), flag('azure'));
  grid('emblem', emblem, skin?.brass);
  if (skin) grid('cog', skin.cog, skin.brass);
  grid('bot', data.BOT_ICON);
  grid('coin', data.DEALER_COIN);
  // The coin for ties (D-161): its two sides, turned by Coin.cs as coin.ts does it, and what it lies on.
  const flip = await load('coin.ts');
  for (const [side, px] of Object.entries(flip.sides())) add(`toss/${side}`, new ImageData(new Uint8ClampedArray(px), 56, 56));
  add('toss/table', new ImageData(new Uint8ClampedArray(flip.tablePixels()), flip.TOP.w, flip.TOP.h));
  // The keepsakes of the Road and the rooms they stand in (D-160): run-length pictures, as thing.tsx unpacks them. The sign on the Crown's card.
  const things = await load('art/keepsakes.ts');
  const thing = (name, code, w, h) => picture(pictures, name, code, w, h, things.CODES, things.COLOURS);
  function picture(to, name, code, w, h, codes, colours) {
    const img = new ImageData(w, h);
    let at = 0;
    let run = 0;
    for (const ch of code) {
      if (ch >= '0' && ch <= '9') { run = run * 10 + Number(ch); continue; }
      const colour = colours[codes.indexOf(ch) - 1];
      for (let n = run || 1; n > 0; n--, at++) if (colour) img.data.set([...rgb(colour), 255], at * 4);
      run = 0;
    }
    put(to, name, img);
  }
  for (const [id, code] of Object.entries(things.THINGS)) thing(`thing/${id}`, code, things.THING, things.THING);
  for (const [id, code] of Object.entries(things.ROOMS)) thing(`thing/room/${id}`, code, things.ROOM.w, things.ROOM.h);
  grid('icon/crown', (await load('art/crownsign.ts')).CROWN_SIGN);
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
  const speaker = 'M2 9h4V8h2V7h1V6h1V5h1V4h2v16h-2v-1h-1v-1H9v-1H8v-1H6v-1H2z';
  const near = 'M15 8h1v1h1v2h1v2h-1v2h-1v1h-1v-2h1v-4h-1z';
  shape('icon/sound0', 24, 24, `${speaker}M15 8h2v1h1v1h1v1h1v-1h1V9h1V8h2v2h-1v1h-1v1h-1v1h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-1v1h-1v1h-1v1h-2v-2h1v-1h1v-1h1v-1h-1v-1h-1v-1h-1z`);
  shape('icon/sound1', 24, 24, speaker + near);
  shape('icon/sound2', 24, 24, `${speaker}${near}M17 4h2v1h1v2h1v3h1v4h-1v3h-1v2h-1v1h-2v-1h1v-2h1v-3h1v-4h-1V7h-1V5h-1z`);
  const css = getComputedStyle(document.documentElement);
  for (const t of ['parchment-edge', 'speckle', 'stars', 'cardback']) {
    const img = new Image();
    img.src = css.getPropertyValue(`--tex-${t}`).trim().slice(5, -2).replaceAll("\\'", "'");
    await img.decode();
    const g = canvas(img.width, img.height).getContext('2d');
    g.drawImage(img, 0, 0);
    add(`tex/${t}`, g.getImageData(0, 0, img.width, img.height));
  }
  const { stars, windows, smoke, flags, look: air, ground } = night;
  const portraits = { size: [faces.PORTRAIT.w, faces.PORTRAIT.h], else: faces.FACE_ELSE, ...Object.fromEntries(Object.entries(faces.FACES).flatMap(([k, v]) => (theme ? k.startsWith(`${look}:`) : !k.includes(':')) ? [[k.split(':').at(-1), v]] : [])) };
  // The bosses as they are, in colours of their own (D-204); they move like their cards.
  const bosses = theme ? pack.figures : (await load('art/figures.ts')).FIGURES;
  // The pictures of the story book (D-205): a file of its own, read when somebody opens the book.
  const { codes: marks, colours: inks, of: places } = theme ? await pack.places() : (await load('art/places.ts')).PLACES;
  const { PLACE } = await load('art/places.ts');
  const book = { info: {}, pictures: [] };
  for (const [id, { back, front, ...rest }] of Object.entries(places)) {
    book.info[id] = rest;
    for (const [layer, code] of Object.entries({ back, front })) if (code) { picture(book.pictures, `${id}/${layer}`, code, PLACE.w, PLACE.h, marks, inks); }
  }
  const info = { faces: portraits, codes: pack.codes, fixed: pack.fixed, bosses, suits, cards: deck, rooms, night: { stars, windows, smoke, flags, ground, lit: air.lit, cloud: air.cloud, flag: air.flag, mist: air.sky[5] } };
  if (!theme) return { effects, info, pictures, book };

  // ---- what only another look has to say: its colours, and what stands and turns beside the menus. Asked of the page itself,
  // so that the numbers stay in its style sheet (look.css).
  delete info.suits; // the same in every look
  if (night.hands) info.night.hands = night.hands;
  const hex = (c) => `#${c.match(/[\d.]+/g).slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
  const show = (html) => { const el = document.body.appendChild(document.createElement('div')); el.innerHTML = html; return el; };
  const of = (el, sel) => getComputedStyle(el.querySelector(sel));
  const page = show(`<div class="sky"></div><span class="pcard back"><span class="pc-emblem"></span></span>
    ${['left', 'right'].map((side) => `<div class="tower tower-${side}" style="display: block; width: 1000px"><svg viewBox="0 0 ${tower[0].length} ${tower.length}"></svg>${['one', 'two'].map((n) => `<span class="tower-cog ${n}"></span>`).join('')}</div>`).join('')}`);
  const colours = Object.fromEntries(['paper', 'paper-light', 'edge', 'wood', 'wood-hover', 'wood-dark', 'plum', 'plum-light', 'night'].map((n) => [n, css.getPropertyValue(`--${n}`).trim()]));
  const fade = of(page, '.sky').backgroundImage.match(/linear-gradient\((.*)\)$/)[1];
  const back = of(page, '.pcard.back');
  const cogs = ['left', 'right'].flatMap((side) => ['one', 'two'].map((n) => {
    const el = page.querySelector(`.tower-${side} .${n}`);
    const how = getComputedStyle(el);
    const part = (v) => r3(v / 1000);
    return { side, x: part(el.offsetLeft), y: part(el.offsetTop), w: part(el.offsetWidth), seconds: parseFloat(how.animationDuration) * (how.animationDirection === 'reverse' ? -1 : 1), steps: Number(how.animationTimingFunction.match(/\d+/)[0]) };
  }));
  info.skin = {
    colours, cogs, sky: [...fade.matchAll(/(rgb\([^)]*\)) ([\d.]+)/g)].map(([, c, at]) => [Number(at) / 100, hex(c)]),
    back: { fill: hex(back.backgroundColor), tile: parseFloat(back.backgroundSize), emblem: hex(of(page, '.pc-emblem').backgroundColor) },
  };
  return { effects, info, pictures, book };
}, { SHAPES, look });

// ---- one file: the words and numbers, then every picture as an index into its own colours (or as it is, with too many)
function pack(info, pictures) {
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
  return { packed: deflateSync(whole, { level: 9 }), size: whole.length };
}
function write(name, { info, pictures, effects, book }) {
  const { packed, size } = pack(info, pictures);
  writeFileSync(new URL(`art${name}.bin`, out), packed);
  const read = pack(book.info, book.pictures).packed;
  writeFileSync(new URL(`book${name}.bin`, out), read);
  console.log(`book${name}.bin: ${book.pictures.length} pictures: ${(read.length / 1024).toFixed(0)} KB`);
  const played = deflateSync(JSON.stringify(effects), { level: 9 });
  writeFileSync(new URL(`effects${name}.bin`, out), played);
  console.log(`effects${name}.bin: ${(played.length / 1024).toFixed(0)} KB`);
  console.log(`art${name}.bin: ${Object.keys(info.cards).length} cards, ${pictures.length} pictures: ${(packed.length / 1024).toFixed(0)} KB (${(size / 1048576).toFixed(1)} MB unpacked)`);
}

// ---- the list to choose from
const { looks, icon } = await inWebApp(async () => {
  const load = (p) => import(/* @vite-ignore */ `/src/${p}`);
  const [theme, picker] = await Promise.all(['art/theme.ts', 'lookpicker.tsx'].map(load));
  const rows = picker.THEME_ICON;
  const dots = rows.flatMap((r) => [...r].flatMap((ch) => (ch === '.' ? [0, 0, 0, 0] : [...[1, 3, 5].map((i) => parseInt(picker.THEME_COLOURS[ch].slice(i, i + 2), 16)), 255])));
  return { looks: Object.entries(theme.LOOKS).map(([id, l]) => ({ id, ...l })), icon: { name: 'icon/theme', w: rows[0].length, h: rows.length, px: btoa(String.fromCharCode(...dots)) } };
});
writeFileSync(new URL('looks.bin', out), pack(looks, [icon]).packed);
const THEMES = looks.map((l) => l.id).filter((id) => id !== 'medieval');
const asked = process.argv.slice(2);
const wanted = asked.length ? asked : ['medieval', ...THEMES];
for (const w of wanted) if (w !== 'medieval' && !THEMES.includes(w)) throw new Error(`there is no theme "${w}"; there are: medieval, ${THEMES.join(', ')}`);
// Always painted, because the others leave out what is the same in it.
const old = await paint('medieval');
if (wanted.includes('medieval')) write('', old);
const known = new Map(old.pictures.map((p) => [p.name, p.px]));
for (const id of THEMES.filter((t) => wanted.includes(t))) {
  const all = await paint(id);
  write(`-${id}`, { ...all, pictures: all.pictures.filter((p) => known.get(p.name) !== p.px) });
}
