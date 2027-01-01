// The story book in numbers (D-205): it fits every window, its pictures grow by whole pixels, every piece of both tales has a
// picture, and what moves in the air stays in the picture or comes back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACE, PLACES } from '../src/art/places.ts';
import { DEPTH, EDGE, HEARD, MANY, PIC, bookLayout, breath, glow, mote } from '../src/bookplan.ts';
import type { Drift } from '../src/bookplan.ts';
import { BOOK_SOUNDS, bookNotes } from '../src/fx/booksounds.ts';
import { PLACES as CLOCKWORK } from '../src/themes/clockwork/places.ts';

test('the pictures are as large as the book expects, and there is one for every piece', () => {
  assert.deepEqual({ ...PLACE }, { ...PIC });
  assert.deepEqual(Object.keys(CLOCKWORK.of).sort(), Object.keys(PLACES.of).sort());
  for (const all of [PLACES, CLOCKWORK]) for (const [id, p] of Object.entries(all.of)) {
    if (!/^(world|begin|end)\d$|^by$/.test(id)) assert.ok(p.stand, `somebody stands at ${id}`);
    if (p.air) assert.ok(MANY[p.air] > 0);
  }
});

test('open book: in every window, side by side or one page above the other, nothing sticks out and pixels stay whole', () => {
  for (const dpr of [1, 1.25, 1.5, 2, 3]) for (const [w, h] of [[1920, 1080], [2560, 1440], [1366, 768], [1366, 625], [1024, 768], [844, 390], [667, 331], [390, 844], [430, 932], [320, 568], [768, 1024]] as const) {
    const L = bookLayout(w, h, dpr);
    const where = `${w}x${h} at ${dpr}`;
    assert.equal(L.tall, h > w, where);
    assert.ok(Math.abs(L.z * dpr - Math.round(L.z * dpr)) < 1e-9, `${where}: ${L.z}`);
    assert.ok(L.z >= (w < 1000 ? 1.5 : 3), `${where}: large enough, ${L.z}`);
    const inside = (a: typeof L.pic, b: typeof L.pic, by = 0) => a.x >= b.x + by && a.y >= b.y + by && a.x + a.w <= b.x + b.w - by && a.y + a.h <= b.y + b.h - by;
    assert.ok(L.cover.x * L.z >= 0 && L.cover.y * L.z >= 0 && (L.cover.x + L.cover.w) * L.z <= w && (L.cover.y + L.cover.h) * L.z <= h, `${where}: the cover`);
    assert.ok(inside(L.left, L.cover, EDGE) && inside(L.right, L.cover, EDGE) && inside(L.pic, L.left, 3) && inside(L.words, L.right, 3), where);
    assert.ok(L.words.w * L.z >= 240 && L.words.h * L.z >= 190, `${where}: room for the words, ${L.words.w * L.z} x ${L.words.h * L.z}`);
  }
});

test('the air: always the same at the same moment, never gone for good, and every one can be heard or is silent on purpose', () => {
  for (const kind of Object.keys(MANY) as Drift[]) {
    for (let i = 0; i < MANY[kind]; i++) for (const t of [0, 1.7, 60, 3600]) {
      const m = mote(kind, i, t);
      assert.deepEqual(m, mote(kind, i, t));
      assert.ok(m.x > -20 && m.x < PIC.w + 20 && m.y > -20 && m.y < PIC.h + 20 && m.a <= 1 && /^#[0-9a-f]{6}$/.test(m.c), `${kind} ${i} at ${t}`);
    }
    if (kind !== 'dust') assert.ok(BOOK_SOUNDS.includes(HEARD[kind]!), kind);
  }
  for (let t = 0; t < 20; t += 0.1) assert.ok(glow(1, t) > 0.3 && glow(1, t) <= 1.01 && [0, 1, 2].includes(breath(1, t)));
  assert.ok(Math.abs(DEPTH.front) > DEPTH.back, 'what is near moves further');
});

test('every sound of the book is written, and is over after three and a half seconds', () => {
  let made = 0;
  let last = 0;
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 };
  const node = () => ({ connect: (n: unknown) => n, frequency: param, gain: param, Q: param, type: '', buffer: null as { duration: number } | null, start(t: number) { made++; if (this.buffer) last = Math.max(last, t + this.buffer.duration); }, stop(t: number) { last = Math.max(last, t); } });
  const ctx = { currentTime: 0, sampleRate: 8000, createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node, createBuffer: (_: number, n: number, rate: number) => ({ duration: n / rate, getChannelData: () => new Float32Array(n) }) };
  for (const name of BOOK_SOUNDS) {
    made = last = 0;
    bookNotes({ ctx: ctx as unknown as BaseAudioContext, out: node() as unknown as AudioNode }, name);
    assert.ok(made > 0 && last <= 3.5, `${name}: ${made} notes, ${last.toFixed(2)} s`);
  }
});
