// The pictures on the cards (D-061): decodes the generated grids (cards.ts), colours them for a suit and
// paints them on small canvases, so a card in the page is one image instead of thousands of SVG shapes.
import { CROWN } from '@wizard/game-engine';
import type { BossId, Card } from '@wizard/game-engine';
import { mix, suitColours } from './Pixel.tsx';
import { FIG, SCENE } from './cards.ts';
import { FACE_ELSE, FACES, PORTRAIT } from './portraits.ts';
import type { Part } from './cards.ts';
import { FIGURES } from './figures.ts';
import { PACKS, activeLook } from './theme.ts';
import type { LookId, Pack } from './theme.ts';

/** The row of the card where a character picture's unit 0 lies: the sky above stays free for the scene. */
export const FIG_ROW = 16;
/** How much of the suit's dusk colour lies over a scene, so the character stands out and the suit shows. */
const HAZE = 0.2;
const SUIT_TONES = 13;

type RGB = readonly [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB;
const fixedOf = new Map<Paints, RGB[]>();

/** Same maths as suit_tones() in tools/pixel-art/kit.py. */
function suitTones({ main, dark, light, tint }: { main: string; dark: string; light: string; tint: string }): string[] {
  return [
    mix(dark, '#140c22', 0.5), dark, main, mix(main, light, 0.55), mix(light, '#ffffff', 0.25), mix(tint, main, 0.22), mix(tint, main, 0.42),
    mix(dark, '#0c0818', 0.72), mix(dark, '#120c20', 0.42), mix(dark, main, 0.3), mix(main, tint, 0.28), mix(main, tint, 0.58), mix(main, tint, 0.84),
  ];
}
/** The Sorcerer and the Jester have no suit: their few suit tones are the jester's purple. */
const NO_SUIT = { main: '#7a55b0', dark: '#3a2566', light: '#cfb3f3', tint: '#e6dcf2' };

/** The boss a card belongs to (bossCard() in story.ts). */
const bossOn = (card: Card): BossId | null => (card.id.startsWith('boss-') ? (card.id.slice(5) as BossId) : null);

/**
 * Which character is on a card: its rank, "wizard" or "jester", with the look in front unless it is the old kingdom
 * ("clockwork:7"). A card that a look has no picture of yet is the old kingdom's. Moves, effects and sounds go by it too.
 */
export function artKey(card: Card, look: LookId = activeLook()): string {
  // The Crown (the Road, D-157) is a trump with a number of its own, and looks like nothing but itself.
  const id = card.id === CROWN ? CROWN : card.kind === 'number' ? String(card.rank) : card.kind;
  // A boss without a costume in this look comes as itself, from the old kingdom.
  const boss = bossOn(card);
  if (boss && !PACKS[look]?.bosses?.[boss]) return id;
  return look !== 'medieval' && PACKS[look]?.cards[id] ? `${look}:${id}` : id;
}
type Paints = Pick<Pack, 'codes' | 'fixed'>;
/** `paints`: the colours of its parts. Those of a boss are its own (D-204): it isn't the card in another colour. */
function art(key: string, card?: Card): { pack: Pack; card: Pack['cards'][string]; paints: Paints } {
  const [look, id] = key.includes(':') ? (key.split(':') as [LookId, string]) : (['medieval', key] as const);
  const pack = PACKS[look]!;
  const own = pack.cards[id]!;
  const boss = card && bossOn(card);
  const figures = look === 'medieval' ? FIGURES : pack.figures;
  const parts = boss && figures?.of[boss];
  return parts ? { pack, card: { ...own, parts }, paints: figures! } : { pack, card: own, paints: pack };
}
/** The name on the ribbon. */
export const artName = (card: Card, look?: LookId): string => art(artKey(card, look)).card?.name ?? '';
const suitKey = (card: Card) => (card.kind === 'number' ? card.suit : '-');
export const hasArt = (card: Card) => !!art(artKey(card)).card;

function decode(code: string, size: number, codes: string): Uint16Array {
  const out = new Uint16Array(size);
  let at = 0;
  let run = 0;
  for (const ch of code) {
    if (ch >= '0' && ch <= '9') run = run * 10 + Number(ch);
    else {
      const n = run || 1;
      out.fill(codes.indexOf(ch), at, at + n);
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

function memo<T>(make: (card: Card, look?: LookId) => T): (card: Card, look?: LookId) => T {
  const cache = new Map<string, T>();
  return (card, look) => {
    const k = `${artKey(card, look)}|${bossOn(card) ?? suitKey(card)}`;
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = make(card, look)));
    return v;
  };
}

function paint(card: Card, pack: Paints, code: string, w: number, h: number, haze: number): ImageData {
  const tones = suitTones(card.kind === 'number' ? suitColours(card.suit) : NO_SUIT);
  const over = rgb(card.kind === 'number' ? tones[SUIT_TONES - 5]! : '#2a1a4a');
  let fixed = fixedOf.get(pack);
  if (!fixed) fixedOf.set(pack, (fixed = pack.fixed.map(rgb)));
  // A boss's figure has no suit, and its codes begin with its own colours (D-204, tools/pixel-art/pack.py).
  const colours = 'of' in pack ? [null, ...fixed] : [null, ...tones.map(rgb), ...fixed];
  const px = decode(code, w * h, pack.codes);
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
export const limbs = memo((card, look): Limb[] => art(artKey(card, look), card).card.parts.map(({ px, ...p }) => {
  const h = lengthOf(px) / p.w;
  const data = paint(card, art(artKey(card, look), card).paints, px, p.w, h, 0);
  const image = canvas(p.w, h);
  image.getContext('2d')!.putImageData(data, 0, 0);
  return { ...p, h, data, image };
}));

const sceneCanvas = memo((card, look) => {
  const c = canvas(SCENE.w, SCENE.h);
  const { pack, card: picture } = art(artKey(card, look));
  c.getContext('2d')!.putImageData(paint(card, pack, picture.scene, SCENE.w, SCENE.h, HAZE), 0, 0);
  return c;
});
/** The empty scene, as an image address (while its character is out of the card). */
export const sceneURL = memo((card) => sceneCanvas(card).toDataURL());

/** The character in its scene, at rest: `w` x `h` pixels of the card from (x, y). */
function picture(card: Card, look: LookId | undefined, x: number, y: number, w: number, h: number): string {
  const c = canvas(w, h);
  const g = c.getContext('2d')!;
  g.drawImage(sceneCanvas(card, look), -x, -y);
  for (const p of limbs(card, look)) if (!p.alt) g.drawImage(p.image, p.x0 - FIG.o - x, p.y0 - FIG.o + FIG_ROW - y);
  return c.toDataURL();
}
/** The whole picture. */
export const cardURL = memo((card, look) => picture(card, look, 0, 0, SCENE.w, SCENE.h));
/** Only the face, for a small square. A boss may hold its head elsewhere than its card does: "boss-goblin", "clockwork:boss-goblin". */
export const faceURL = memo((card, look) => picture(card, look, ...(FACES[artKey(card, look).replace(/[^:]+$/, card.id)] ?? FACES[artKey(card, look)] ?? FACE_ELSE), PORTRAIT.w, PORTRAIT.h));
/** Somebody without a card, a scene or a frame: the figure at rest, cut to its size, and where its unit 0 lies in the picture (for story mode). */
export const figureURL = memo((card, look): { url: string; w: number; h: number; x: number; y: number } => {
  const drawn = limbs(card, look).filter((p) => !p.alt);
  const [x0, y0] = [Math.min(...drawn.map((p) => p.x0)), Math.min(...drawn.map((p) => p.y0))];
  const c = canvas(Math.max(...drawn.map((p) => p.x0 + p.w)) - x0, Math.max(...drawn.map((p) => p.y0 + p.h)) - y0);
  const g = c.getContext('2d')!;
  for (const p of drawn) g.drawImage(p.image, p.x0 - x0, p.y0 - y0);
  return { url: c.toDataURL(), w: c.width, h: c.height, x: FIG.o - x0, y: FIG.o - y0 };
});
