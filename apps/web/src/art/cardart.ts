// The pictures on the cards (D-061): decodes the generated grids (cards.ts), colours them for a suit and
// paints them on small canvases, so a card in the page is one image instead of thousands of SVG shapes.
import type { Card } from '@wizard/game-engine';
import { mix, suitColours } from './Pixel.tsx';
import { CARDS, CODES, FIG, FIXED, SCENE } from './cards.ts';
import type { Part } from './cards.ts';

/** The row of the card where a character picture's unit 0 lies: the sky above stays free for the scene. */
export const FIG_ROW = 16;
/** How much of the suit's dusk colour lies over a scene, so the character stands out and the suit shows. */
const HAZE = 0.2;
const SUIT_TONES = 13;

type RGB = readonly [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB;
const fixed = FIXED.map(rgb);

/** Same maths as suit_tones() in tools/pixel-art/kit.py. */
function suitTones({ main, dark, light, tint }: { main: string; dark: string; light: string; tint: string }): string[] {
  return [
    mix(dark, '#140c22', 0.5), dark, main, mix(main, light, 0.55), mix(light, '#ffffff', 0.25), mix(tint, main, 0.22), mix(tint, main, 0.42),
    mix(dark, '#0c0818', 0.72), mix(dark, '#120c20', 0.42), mix(dark, main, 0.3), mix(main, tint, 0.28), mix(main, tint, 0.58), mix(main, tint, 0.84),
  ];
}
/** The Wizard and the Jester have no suit: their few suit tones are the jester's purple. */
const NO_SUIT = { main: '#7a55b0', dark: '#3a2566', light: '#cfb3f3', tint: '#e6dcf2' };

export function artKey(card: Card): string {
  return card.kind === 'number' ? String(card.rank) : card.kind;
}
const suitKey = (card: Card) => (card.kind === 'number' ? card.suit : '-');
export const hasArt = (card: Card) => artKey(card) in CARDS;

function decode(code: string, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  let run = 0;
  for (const ch of code) {
    if (ch >= '0' && ch <= '9') run = run * 10 + Number(ch);
    else {
      const n = run || 1;
      out.fill(CODES.indexOf(ch), at, at + n);
      at += n;
      run = 0;
    }
  }
  return out;
}

/** How many pixels a run-length string stands for. */
function lengthOf(code: string): number {
  let n = 0;
  let run = 0;
  for (const ch of code) {
    if (ch >= '0' && ch <= '9') run = run * 10 + Number(ch);
    else {
      n += run || 1;
      run = 0;
    }
  }
  return n;
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function memo<T>(make: (card: Card) => T): (card: Card) => T {
  const cache = new Map<string, T>();
  return (card) => {
    const k = `${artKey(card)}|${suitKey(card)}`;
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = make(card)));
    return v;
  };
}

function paint(card: Card, code: string, w: number, h: number, haze: number): ImageData {
  const tones = suitTones(card.kind === 'number' ? suitColours(card.suit) : NO_SUIT);
  const over = rgb(card.kind === 'number' ? tones[SUIT_TONES - 5]! : '#2a1a4a');
  const colours = [null, ...tones.map(rgb), ...fixed];
  const px = decode(code, w * h);
  const img = new ImageData(w, h);
  px.forEach((c, i) => {
    const col = colours[c];
    if (!col) return;
    for (let k = 0; k < 3; k++) img.data[i * 4 + k] = Math.round(col[k]! + (over[k]! - col[k]!) * haze);
    img.data[i * 4 + 3] = 255;
  });
  return img;
}

/** A character's parts, painted for its suit, back to front. */
export type Limb = Omit<Part, 'px'> & { h: number; data: ImageData; image: HTMLCanvasElement };
export const limbs = memo((card): Limb[] => CARDS[artKey(card)]!.parts.map(({ px, ...p }) => {
  const h = lengthOf(px) / p.w;
  const data = paint(card, px, p.w, h, 0);
  const image = canvas(p.w, h);
  image.getContext('2d')!.putImageData(data, 0, 0);
  return { ...p, h, data, image };
}));

const sceneCanvas = memo((card) => {
  const c = canvas(SCENE.w, SCENE.h);
  c.getContext('2d')!.putImageData(paint(card, CARDS[artKey(card)]!.scene, SCENE.w, SCENE.h, HAZE), 0, 0);
  return c;
});
/** The empty scene, as an image address (while its character is out of the card). */
export const sceneURL = memo((card) => sceneCanvas(card).toDataURL());

/** The whole picture: the character in its scene, at rest. */
export const cardURL = memo((card) => {
  const c = canvas(SCENE.w, SCENE.h);
  const g = c.getContext('2d')!;
  g.drawImage(sceneCanvas(card), 0, 0);
  for (const p of limbs(card)) if (!p.alt) g.drawImage(p.image, p.x0 - FIG.o, p.y0 - FIG.o + FIG_ROW);
  return c.toDataURL();
});
