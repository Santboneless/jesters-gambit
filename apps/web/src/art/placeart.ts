// The pictures of the story book (D-205) on a canvas: the place in two layers, whoever stands there (puppets, as on the cards),
// and what moves in the air. What moves how is in bookplan.ts; which picture shows what in places.ts, which is loaded late.
import { useEffect, useSyncExternalStore } from 'react';
import { bossById } from '@wizard/game-engine';
import type { BossId, Card } from '@wizard/game-engine';
import { CAST_SUIT, DEPTH, MANY, PIC, breath, glow, mote } from '../bookplan.ts';
import { bossCard } from '../story.ts';
import { decode, limbs } from './cardart.ts';
import { FIG } from './cards.ts';
import { puppet } from './LivingCard.tsx';
import { FOOT, moveOf, pose } from './moves.ts';
import type { Move } from './moves.ts';
import type { Place, PlaceId, Places } from './places.ts';
import { PACKS } from './theme.ts';
import type { LookId } from './theme.ts';

/** Canvas pixels for one of a picture. */
export const FINE = 2;
const U = FIG.unit;
type G = CanvasRenderingContext2D;

// ---- loading -----------------------------------------------------------------------------------
const there: Partial<Record<LookId, Places>> = {};
const waiting = new Set<() => void>();
export async function loadPlaces(look: LookId): Promise<void> {
  if (there[look]) return;
  there[look] = await PACKS[look]?.places?.();
  for (const w of waiting) w();
}
const watch = (w: () => void) => { waiting.add(w); return () => { waiting.delete(w); }; };
/**
 * Are the pictures of this look there? Whoever asks is drawn again as soon as they are, whoever has fetched them. Without a
 * connection the book is read without them.
 */
export function usePlaces(look: LookId): boolean {
  useEffect(() => { loadPlaces(look).catch(() => {}); }, [look]);
  return useSyncExternalStore(watch, () => !!there[look]);
}

// ---- painting ----------------------------------------------------------------------------------
const sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
type Layers = { place: Place; back: HTMLCanvasElement; front: HTMLCanvasElement | null };
const known = new Map<string, Layers>();
const PLAIN: Place = { back: '', stand: [68, 96] };
function layersOf(look: LookId, id: PlaceId): Layers {
  const all = there[look];
  const place = all?.of[id];
  if (!all || !place) {
    const back = sheet(PIC.w, PIC.h);
    const g = back.getContext('2d')!;
    g.fillStyle = '#241b2c';
    g.fillRect(0, 0, PIC.w, PIC.h);
    return { place: PLAIN, back, front: null };
  }
  const key = `${look}:${id}`;
  let v = known.get(key);
  if (!v) {
    const paint = (code: string) => {
      const c = sheet(PIC.w, PIC.h);
      const g = c.getContext('2d')!;
      const img = g.createImageData(PIC.w, PIC.h);
      const px = new Uint32Array(img.data.buffer);
      const tones = [0, ...all.colours.map((h) => 0xff000000 | (parseInt(h.slice(5, 7), 16) << 16) | (parseInt(h.slice(3, 5), 16) << 8) | parseInt(h.slice(1, 3), 16))];
      decode(code, PIC.w * PIC.h, all.codes).forEach((n, i) => { px[i] = tones[n]!; });
      g.putImageData(img, 0, 0);
      return c;
    };
    known.set(key, (v = { place, back: paint(place.back), front: place.front ? paint(place.front) : null }));
  }
  return v;
}
/** Who stands on a picture. A look tells of its own people, so its cards are asked for by that look. */
const who = (id: BossId | number, look: LookId): Card => (typeof id === 'number' ? { id: `cast-${id}`, kind: 'number', suit: CAST_SUIT[look][id] ?? 'clubs', rank: id } : bossCard(bossById(id)));
export const bossAtPlace = (id: PlaceId): Card | null => (/^(world|begin|end)\d$|^by$/.test(id) ? null : bossCard(bossById(id as BossId)));
export const standOf = (look: LookId, id: PlaceId): readonly [number, number] => layersOf(look, id).place.stand ?? PLAIN.stand!;
export const airOf = (look: LookId, id: PlaceId) => layersOf(look, id).place.air;

/** Somebody with the middle at x and cut off at row y; `up`: breathes, in half pixels; `t`: how far his move is, 0 at rest. */
export function paintSomebody(g: G, card: Card, x: number, y: number, { up = 0, t = 0, flip = false, look, move = moveOf(card), size = 1 }: { up?: number; t?: number; flip?: boolean; look?: LookId; move?: Move; size?: number } = {}): void {
  const all = pose(move, 'all', t);
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(x, y - 3 * size);
  if (flip) g.scale(-1, 1);
  g.translate(all.x * U * size, all.y * U * size);
  g.rotate((all.r * Math.PI) / 180);
  g.scale(size * all.sx, size * all.sy * (1 + up / 2 / 48));
  g.translate(-FOOT.x * U, -FOOT.y * U);
  const o = look ? { look } : {};
  if (move.smear && t > move.hit - 0.13 && t < move.hit + 0.05) {
    for (const [back, alpha] of [[0.05, 0.18], [0.025, 0.34]] as const) { g.globalAlpha = alpha; puppet(g, card, move, t - back, { ...o, only: move.smear }); }
    g.globalAlpha = 1;
  }
  puppet(g, card, move, t, o);
  g.restore();
}

/** A layer that is still on its way from the side: what is missing at the edge is its last column again. */
function shifted(g: G, c: HTMLCanvasElement, dx: number) {
  g.drawImage(c, dx, 0);
  if (dx > 0) g.drawImage(c, 0, 0, 1, PIC.h, 0, 0, dx, PIC.h);
  if (dx < 0) g.drawImage(c, PIC.w - 1, 0, 1, PIC.h, PIC.w + dx, 0, -dx, PIC.h);
}
function motes(g: G, place: Place, t: number, near: boolean) {
  if (!place.air) return;
  for (let i = 0; i < MANY[place.air]; i++) {
    const m = mote(place.air, i, t);
    if (m.near !== near || m.a <= 0.02) continue;
    g.globalAlpha = Math.min(1, m.a);
    g.fillStyle = m.c;
    g.fillRect(m.x, m.y, m.w, m.h);
  }
  g.globalAlpha = 1;
}
function lamps(g: G, place: Place, t: number) {
  if (!place.lights?.length) return;
  g.globalCompositeOperation = 'lighter';
  place.lights.forEach(([x, y, r], i) => {
    const k = glow(i, t);
    g.fillStyle = '#ffb347';
    for (const [far, a] of [[1, 0.07], [0.68, 0.09], [0.38, 0.13]] as const) {
      const q = r * far * (0.9 + 0.12 * k);
      g.globalAlpha = a * k;
      for (let j = Math.ceil(-q); j <= q; j++) { const w = Math.round(Math.sqrt(Math.max(0, q * q - j * j))); if (w) g.fillRect(Math.round(x) - w, Math.round(y) + j, 2 * w, 1); }
    }
  });
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/** `t`: seconds since it came up; `come`: how far its layers have come together, 0 to 1; `act`: how far the boss's own move is. */
export type Moment = { t: number; come?: number; act?: number };
/** Everything behind the boss. The canvas has FINE pixels for each of the picture. */
export function paintBehind(g: G, look: LookId, id: PlaceId, { t, come = 1 }: Moment): void {
  const { place, back } = layersOf(look, id);
  const off = (d: number) => Math.round(d * (1 - come) * FINE) / FINE;
  g.setTransform(FINE, 0, 0, FINE, 0, 0);
  g.imageSmoothingEnabled = false;
  shifted(g, back, off(DEPTH.back));
  motes(g, place, t, false);
  place.cast?.forEach(([id, x, y, flip], i) => paintSomebody(g, who(id, look), x + off(DEPTH.cast), y, { up: breath(i + 1, t), flip: !!flip, look }));
  lamps(g, place, t);
}
export function paintBefore(g: G, look: LookId, id: PlaceId, { t, come = 1 }: Moment): void {
  const { place, front } = layersOf(look, id);
  g.setTransform(FINE, 0, 0, FINE, 0, 0);
  g.imageSmoothingEnabled = false;
  if (front) shifted(g, front, Math.round(DEPTH.front * (1 - come) * FINE) / FINE);
  motes(g, place, t, true);
}
/** The whole picture. */
export function paintPicture(g: G, look: LookId, id: PlaceId, now: Moment): void {
  paintBehind(g, look, id, now);
  const card = bossAtPlace(id);
  if (card) paintSomebody(g, card, ...standOf(look, id), { up: breath(0, now.t), look, ...(now.act ? { t: now.act } : {}) });
  paintBefore(g, look, id, now);
}

const stills = new Map<string, string>();
/** A picture that stands still, as an image address, for the small ones. */
export function stillURL(look: LookId, id: PlaceId): string {
  const key = `${look}:${id}`;
  if (!there[look]) return '';
  let url = stills.get(key);
  if (!url) {
    const c = sheet(PIC.w, PIC.h);
    const g = c.getContext('2d')!;
    const { place, back, front } = layersOf(look, id);
    const stands = (card: Card, x: number, y: number, flip = false) => {
      g.save();
      g.translate(x, y);
      if (flip) g.scale(-1, 1);
      for (const p of limbs(card, look)) if (!p.alt) g.drawImage(p.image, p.x0 - 45, p.y0 - FIG.h);
      g.restore();
    };
    g.drawImage(back, 0, 0);
    for (const [id, x, y, flip] of place.cast ?? []) stands(who(id, look), x, y, flip);
    const card = bossAtPlace(id);
    if (card) stands(card, ...(place.stand ?? PLAIN.stand!));
    if (front) g.drawImage(front, 0, 0);
    stills.set(key, (url = c.toDataURL()));
  }
  return url;
}
/** What a small picture must show: the head of whoever stands there, or the middle. */
export function focusOf(look: LookId, id: PlaceId, w: number, h: number): readonly [number, number] {
  const [x, y] = bossAtPlace(id) ? standOf(look, id) : [PIC.w / 2, PIC.h / 2 + 36];
  const keep = (v: number, half: number, all: number) => Math.min(all - half, Math.max(half, v));
  return [keep(x, w / 2, PIC.w), keep(y - 36, h / 2, PIC.h)];
}
