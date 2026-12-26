// The tablecloths that players earn (covers.ts, D-133), for the C# version: its rooms are painted beforehand (bake.mjs), so every
// cloth is painted for each of them too, and laid over the room's own table. No browser is needed, room.ts paints here as well.
//   node native/tools/cloths.mjs    → Game/data/cloths.bin, and cloths-clockwork.bin for the light of that room
// Run it after bake.mjs when a room, the table or a cloth has changed. It looks into art.bin whether its rooms are the same ones, and stops if not.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
globalThis.ImageData ??= class { constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); } };
const web = (p) => import(`../../apps/web/src/${p}`);
const [{ paintScene, stageOf }, { OLD_TABLE }, { EMBLEM }, { CLOTHS }, court, skin] = await Promise.all(['room.ts', 'oldhall.ts', 'art/data.ts', 'covers.ts', 'themes/clockwork/room.ts', 'themes/clockwork/skin.ts'].map(web));
const out = (name) => new URL(`../Game/data/${name}`, import.meta.url);

/** The rooms in a file of bake.mjs, by name. */
function rooms(file) {
  const raw = inflateSync(readFileSync(out(file)));
  let at = 0;
  const int = (n = 4) => { at += n; return raw.readUIntLE(at - n, n); };
  const bytes = () => { const n = int(); at += n; return raw.subarray(at - n, at); };
  const info = JSON.parse(bytes());
  const all = new Map();
  for (let count = int(); count > 0; count--) {
    const name = bytes().toString();
    const [w, h, colours] = [int(2), int(2), int(2)];
    const table = Array.from({ length: colours }, () => int());
    const from = at;
    at += colours ? w * h : w * h * 4;
    if (/^room\/\d+x\d+b?$/.test(name)) all.set(name, { w, h, px: Uint32Array.from({ length: w * h }, (_, i) => (colours ? table[raw[from + i]] : raw.readUInt32LE(from + 4 * i))) });
  }
  return { shapes: info.rooms, all };
}
const painted = (stage, look, emblem, piece) => new Uint32Array(paintScene(stage, look, emblem, piece).data.buffer);
/** The colours, then each pixel as one of them. */
function packed(px) {
  const colours = [...new Set(px)];
  if (colours.length > 256) throw new Error('too many colours');
  const of = new Map(colours.map((c, i) => [c, i]));
  const head = Buffer.alloc(2 + 4 * colours.length);
  head.writeUInt16LE(colours.length);
  colours.forEach((c, i) => head.writeUInt32LE(c, 2 + 4 * i));
  return deflateSync(Buffer.concat([head, Buffer.from(Uint8Array.from(px, (c) => of.get(c)))]), { level: 9 });
}

for (const [name, own, emblem] of [['', OLD_TABLE, EMBLEM], ['-clockwork', court.TABLE, skin.EMBLEM]]) {
  const { shapes, all } = rooms(`art${name}.bin`);
  const index = {};
  const parts = [];
  let size = 0;
  const add = (id, w, h, px) => { const p = packed(px); index[id] = [w, h, size, p.length]; size += p.length; parts.push(p); };
  // A small piece of the table to choose from, as in coverpicker.tsx.
  const PIECE = { x: 22, y: 34, w: 52, h: 35 };
  const small = stageOf(96, 72, { x: 48, y: 42, a: 46, b: 25 }, 42);
  add('own', PIECE.w, PIECE.h, painted(small, own, emblem, PIECE));
  for (const c of CLOTHS) add(c.id, PIECE.w, PIECE.h, painted(small, { ...own, ...c.art }, c.art.emblem, PIECE));
  for (const { w, h, battle } of shapes) {
    // The same numbers as in bake.mjs and Layout.cs.
    const [P, PAD, far, top, bottom] = [3, 16, 39.2, battle ? 155 : 87, h - 194];
    const [W, H] = [Math.ceil((w - 2 * PAD) / P), Math.ceil((h - 2 * PAD) / P)];
    const b = ((bottom - top + (h - 24 - bottom + 12)) * 1.03 - far) / 2;
    const s = stageOf(W, H, { x: (w / 2 - PAD) / P, y: (top + far + b - PAD) / P, a: Math.min((w - 56) / 2 - 12, b * 1.9) / P, b: b / P }, ((top + bottom) / 2 - PAD) / P);
    const id = `${w}x${h}${battle ? 'b' : ''}`;
    const base = painted(s, own, emblem);
    const there = all.get(`room/${id}`);
    if (!there || there.w !== W || there.h !== H || there.px.some((c, i) => c !== base[i])) throw new Error(`art${name}.bin has another room ${id}: run bake.mjs first, or its numbers have changed`);
    const with_ = CLOTHS.map((c) => painted(s, { ...own, ...c.art }, c.art.emblem));
    // The cloth is wherever any of them differs from the table's own; the rest stays empty.
    CLOTHS.forEach((c, k) => add(`${c.id}/${id}`, W, H, with_[k].map((v, i) => (with_.some((o) => o[i] !== base[i]) ? v : 0))));
  }
  const head = Buffer.from(JSON.stringify(index));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(head.length);
  writeFileSync(out(`cloths${name}.bin`), Buffer.concat([length, head, ...parts]));
  console.log(`cloths${name}.bin: ${CLOTHS.length} cloths for ${shapes.length} rooms, ${((size + head.length) / 1024).toFixed(0)} KB`);
}
