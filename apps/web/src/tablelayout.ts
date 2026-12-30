// Where everybody sits and where their card lies (D-089, D-091). You sit at the near side of a big table seen in
// perspective, the others along its edge in turn order: up the left side, across the back, down the right side.
// One rule for all seats, yours too: the card lies on the table right in front of its player. The middle of the table is
// free: the turn wheel and the words are there. What is nearer is bigger.
export type Place = {
  /** The middle of the name plate, in px of the arena. */
  x: number; y: number;
  /** The middle of the card, and its zoom (a card is 150 x 216 px at 1). */
  cx: number; cy: number; z: number;
};
/** The table's outline, in px of the arena; its near edge is below the window. */
export type Ellipse = { x: number; y: number; a: number; b: number };
/** The words in the middle: how far their lower edge is from the arena's, and how wide they can be with cards on the table (`w`) and without (`wide`). */
export type Words = { bottom: number; w: number; wide: number };
export type Layout = { places: Place[]; table: Ellipse; words: Words };
export type Size = { w: number; h: number };
/** The size of a name plate. `shield`: only yours has one (a fight, D-194), so the others are narrower by that. */
export type Plate = Size & { shield?: number };
/** The size of the i-th one; the first is yours. */
const sizeOf = ({ w, h, shield = 0 }: Plate, i: number): Size => ({ w: i ? w - shield : w, h });

const CARD_W = 150;
const CARD_H = 216;
const GAP = 8;
/** Above your card there is room for its "Winning" tag. */
const TAG = 20;

/** The table: `w` x `h` is the arena, `below` what lies under it (your hand) down to the end of the window; `far` is its far edge. */
export function tableEllipse(w: number, h: number, below: number, far: number, phone: boolean): Ellipse {
  const b = ((h + below) * 1.03 - far) / 2;
  return { x: w / 2, y: far + b, a: phone ? w * 0.85 : Math.min(w / 2 - 12, b * 1.9), b };
}

type Rect = { x: number; y: number; w: number; h: number };
const touch = (a: Rect, b: Rect, gap: number) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;
/** Played cards lie a little askew, up to this many degrees; a tilted card needs a bit more room. */
export const TILT = 2.1;
const LEAN = Math.sin((TILT * Math.PI) / 180);
const TILTED_W = CARD_W + CARD_H * LEAN;
const TILTED_H = CARD_H + CARD_W * LEAN;
/** Always free between two cards. */
const APART = 7;
const cardOf = (p: Place): Rect => ({ x: p.cx, y: p.cy, w: TILTED_W * p.z, h: TILTED_H * p.z });
/** A card lies on the table: all four corners inside the rim. */
const onTable = (c: Rect, t: Ellipse) =>
  [-1, 1].every((i) => [-1, 1].every((j) => ((c.x + (i * c.w) / 2 - t.x) / t.a) ** 2 + ((c.y + (j * c.h) / 2 - t.y) / t.b) ** 2 <= 0.97));

/** How far round the table the others sit (degrees from its far end) and how they spread along the edge: tried in this order. */
const SPANS = [100, 106, 94, 112, 88, 118, 82, 76, 70, 60];
const SPREADS = [1, 0.92, 1.1, 0.84, 1.2];
/** Which way a card lies from its plate: towards the middle, or more to the front or the side. */
const AIMS = [1.15, 1.8, 0.7, 3];

/**
 * Big and middle-sized windows. The first place is yours, the others follow in turn order. The cards are as big as they
 * can be with all of them on the table and none touching another card, a plate or the words (`words`: their size; null: they
 * are not on the table).
 */
export function ringLayout(n: number, w: number, h: number, below: number, plate: Plate, size: number, words: Size | null): Layout & { /** Of the others' cards. 0: nothing fits, and something touches. */ zoom: number } {
  const table = tableEllipse(w, h, below, plate.h * 0.55 + 4, false);
  const best = (box: Size | null, from: number, to: number): { l: Layout; zoom: number } | null => {
    for (let zoom = from; zoom >= to; zoom -= 0.02) for (const aim of AIMS) for (const span of SPANS) for (const spread of SPREADS) {
      const l = ring(n, w, h, table, plate, size, box, zoom, span, spread, aim);
      if (fits(l, plate, box, h)) return { l: widths(l, plate, box, w, h), zoom };
    }
    return null;
  };
  let found = best(words, 0.72 * size, 0.16);
  // Where one line leaves only small cards (tablets), the words take two shorter ones, if that makes the cards much bigger.
  for (const k of !words ? [] : (w < 1070 * size ? [0.8, 0.64, 0.5] : [0.8]).filter((k) => words!.w * k > 310 * size)) {
    const more = best({ w: words!.w * k, h: words!.h + 44 * size }, 0.72 * size, (found?.zoom ?? 0.12) * 1.12);
    if (more) found = more;
  }
  // The words always get their width, also where not even the smallest cards fit (D-127): a panel without one would be a strip.
  return found ? { ...found.l, zoom: found.zoom } : { ...widths(ring(n, w, h, table, plate, size, words, 0.2, 100, 1, 1), plate, words, w, h), zoom: 0 };
}

function ring(n: number, w: number, h: number, t: Ellipse, plate: Plate, size: number, words: Size | null, zoom: number, span: number, spread: number, aim: number): Layout {
  const zMe = Math.min(zoom * 1.22, 0.78 * size);
  const you: Place = { cx: w / 2, cy: h - (CARD_H * zMe) / 2 - 6, z: zMe, x: w / 2 - (CARD_W * zMe) / 2 - GAP - plate.w / 2, y: h - plate.h / 2 - 8 };
  const others = n - 1;
  plate = sizeOf(plate, 1);
  const many = others > 7; // small cards: the far ones must stay easy to read
  const reach = others === 1 ? 0 : others === 2 ? Math.min(span, 58) : others === 3 ? Math.min(span, 84) : span;
  const places = [you];
  for (let i = 0; i < others; i++) {
    const u = others === 1 ? 0 : (2 * i) / (others - 1) - 1;
    const phi = (Math.sign(u) * Math.abs(u) ** spread * reach * Math.PI) / 180;
    // The plate lies on the rim, the card on the way from there to the middle, as near as it can be.
    const x = clamp(t.x + t.a * Math.sin(phi) + Math.sin(phi) * plate.w * 0.12, plate.w / 2 + 2, w - plate.w / 2 - 2);
    const y = Math.max(plate.h / 2 + 2, t.y - t.b * Math.cos(phi));
    const depth = Math.min(1, (y + 40) / h);
    const dx = t.x - x;
    const dy = (t.y - y) * aim;
    const len = Math.hypot(dx, dy) || 1;
    const z = zoom * (many ? 0.96 + 0.22 * depth : 0.84 + 0.36 * depth);
    const far = (d: number, room: number) => (Math.abs(d / len) > 0.05 ? room / Math.abs(d / len) : Infinity);
    const k = Math.min(far(dx, (plate.w + CARD_W * z) / 2 + 6), far(dy, (plate.h + CARD_H * z) / 2 + 6));
    places.push({ x, y, z, cx: x + (dx / len) * k, cy: y + (dy / len) * k });
  }
  return { places, table: t, words: { bottom: words ? CARD_H * zMe + 12 + TAG * size : 0, w: 0, wide: 0 } };
}
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function fits(l: Layout, plate: Plate, words: Size | null, h: number): boolean {
  const cards = l.places.map(cardOf);
  const plates = l.places.map((p, i) => ({ x: p.x, y: p.y, ...sizeOf(plate, i) }));
  // On the table, nobody's nearer than yours, and beside or below its plate: above it, it could be the next player's.
  if (!cards.every((c, i) => i === 0 || (onTable(c, l.table) && c.y + c.h / 2 <= h - 7 && c.y + c.h / 2 >= l.places[i]!.y))) return false;
  if (cards.some((c, i) => plates.some((q, j) => touch(c, q, i === j ? 3 : 12)) || cards.some((d, j) => j < i && touch(c, d, APART)))) return false;
  if (plates.some((c, i) => plates.some((d, j) => j < i && touch(c, d, 3)))) return false;
  if (!words) return true;
  const middle = { x: l.table.x, y: h - l.words.bottom - words.h / 2, w: words.w + 24, h: words.h };
  return !cards.some((c, i) => i > 0 && touch(c, middle, 3)) && !plates.some((q, i) => i > 0 && touch(q, middle, 3));
}

/** How wide the words can be where they are, between the cards and between the plates. */
function widths(l: Layout, plate: Plate, words: Size | null, w: number, h: number): Layout {
  if (!words) return l;
  const middle = { x: w / 2, y: h - l.words.bottom - words.h / 2, w, h: words.h };
  const free = (boxes: Rect[]) => Math.min(w, ...boxes.filter((b) => touch(b, middle, 0)).map((b) => 2 * (Math.abs(b.x - w / 2) - b.w / 2 - 10)));
  const plates = l.places.slice(1).map((p) => ({ x: p.x, y: p.y, ...sizeOf(plate, 1) }));
  const wide = Math.min(w, Math.max(words.w, free(plates)));
  return { ...l, words: { ...l.words, wide, w: clamp(free([...plates, ...l.places.slice(1).map(cardOf)]), words.w, wide) } };
}

/** Phones with up to 4 opponents: they sit in an arc along the far edge, the card below the plate; yours lies in front of your hand. */
export function phoneLayout(n: number, w: number, h: number, below: number, plateH: number, wordsH: number): Layout & { plateW: number } {
  const others = n - 1;
  const col = w / others;
  const room = h - wordsH - plateH - 38;
  const z = Math.min(0.64, (col - APART) / TILTED_W, (room - 10) / (CARD_H * 2.12));
  const mine = Math.min(z * 1.12 + 0.04, 0.74, (w - 2 * (104 + GAP)) / CARD_W);
  const drop = clamp(room - CARD_H * (z + mine), 8, 46);
  const places = Array.from({ length: others }, (_, i): Place => {
    const u = others === 1 ? 0 : (2 * i) / (others - 1) - 1;
    const x = col * (i + 0.5);
    const y = plateH / 2 + 2 + drop * u * u;
    return { x, y, z, cx: x, cy: y + plateH / 2 + 5 + (CARD_H * z) / 2 };
  });
  const cy = h - 6 - (CARD_H * mine) / 2;
  const you: Place = { cx: w / 2, cy, z: mine, x: w / 2 - (CARD_W * mine) / 2 - GAP - 52, y: h - 8 - plateH / 2 };
  return {
    places: [you, ...places], table: tableEllipse(w, h, below, plateH * 0.7, true), plateW: Math.min(118, col - 5),
    words: { bottom: CARD_H * mine + 8 + TAG * 0.8, w, wide: w },
  };
}

/** Your row on phones on their side: how wide what lies left of the words is, with your card and without it (while bidding). */
export type LowRow = { h: number; /** Your plate. */ plate: number; wheel: number; me: number; meBidding: number };

/**
 * Phones on their side (D-141). Height is what is missing, so nothing stands above anything else that could stand beside it: the
 * others sit side by side along the far edge, each with the card beside the plate, or below it where the columns are narrow;
 * in front of your hand there is one row with the turn wheel, your plate, your card and the words.
 * `talk`: somebody speaks in the words' place (lessons): your card moves to the left and leaves them the rest of the row.
 * `high`: a question comes that takes most of a phone's table (Sealed Fate, side bets): where that is lower than this, the plates
 * stay at its upper edge.
 */
export function lowLayout(n: number, w: number, h: number, below: number, own: Plate, slim: Size, t: number, talk: boolean, high = 0): Layout & { row: LowRow; plate: Size; slim: boolean; /** The card lies beside its plate, not below it. */ beside: boolean } {
  const m = Math.max(1, n - 1);
  const plate = sizeOf(own, 1);
  const shield = own.shield ?? 0;
  const col = w / m;
  const gap = 6 * t;
  const rim = 10 * t; // the outer ones sit a little nearer: the edge of the table is round
  const MINE = 1.08;
  const near = 5;
  // (Seven at the table of a fight: two lines close together, or there is no room for their cards.)
  const words = talk ? 88 : shield && n > 6 ? 41 : Math.max(56, 62 * t); // your row is at least as high as what is said there: his bubble, or two short lines
  /** The biggest card zoom if `over` px of the height go to other things and a card can be `wide`. */
  const zoomOf = (over: number, wide: number) => {
    const free = h - 2 - rim - gap - near - over;
    const both = free / (TILTED_H * (1 + MINE));
    return Math.min(0.72, wide / TILTED_W, both * MINE * TILTED_H < words ? (free - words) / TILTED_H : both);
  };
  const least = 118 * Math.max(t, 0.9) - shield; // a plate narrower than this has no room for a shield and a name
  const beside = zoomOf(0, col - Math.min(plate.w, 172 * t - shield) - 6 - APART);
  const narrow = col - 5 < least;
  const above = zoomOf((narrow ? slim.h : plate.h) + 4, col - APART);
  const stacked = beside < 0.2 || above >= beside * 0.94;
  const z = Math.max(0.16, stacked ? above : beside);
  const thin = stacked && narrow;
  const size: Size = thin ? { w: Math.min(slim.w, col - 5), h: slim.h } : { w: Math.min(plate.w * (n > 6 ? 1 : 1.12), stacked ? col - 5 : col - TILTED_W * z - 6 - APART), h: plate.h };
  const cardW = TILTED_W * z, cardH = TILTED_H * z;
  const mine = Math.min(z * MINE, 0.78);
  const rowH = Math.max(TILTED_H * mine, words);
  const far = stacked ? size.h + 4 + cardH : Math.max(size.h, cardH);
  const spare = Math.max(0, h - 2 - far - rim - gap - near - rowH);
  const up = h < high;
  const drop = up ? 4 * t : rim + Math.min(spare * 0.6, 44 * t);
  const others = Array.from({ length: m }, (_, i): Place => {
    const u = m === 1 ? 0 : (2 * i) / (m - 1) - 1;
    const x = col * (i + 0.5);
    const top = 2 + (up ? 0 : spare * 0.2) + drop * u * u;
    if (stacked) return { x, y: top + size.h / 2, z, cx: x, cy: top + size.h + 4 + cardH / 2 };
    // The card towards the middle of the table.
    const side = u > 0.01 ? 1 : -1;
    const all = size.w + 6 + cardW;
    return { x: x + side * (all - size.w) / 2, y: top + (up ? size.h : far) / 2, z, cx: x - side * (all - cardW) / 2, cy: top + far / 2 };
  });
  const meW = Math.min(own.w, 200 * t, thin ? slim.w * 1.25 : size.w + shield); // you know your own name
  const myW = TILTED_W * mine;
  const cx = talk ? 4 + meW + gap + myW / 2 : w / 2;
  const cy = h - near - rowH / 2;
  const left = cx - myW / 2 - gap - meW;
  const you: Place = { cx, cy, z: mine, x: left + meW / 2, y: cy };
  const wheel = left - gap - 4;
  const ROLL = 205; // the turn wheel needs this much
  const at = Math.max(0, left - gap); // the first column ends here
  const b = ((h + below) * 1.03 - size.h * 0.6) / 2;
  return {
    places: [you, ...others], table: { x: w / 2, y: size.h * 0.6 + b, a: w * 0.72, b }, words: { bottom: near, w, wide: w }, plate: { w: size.w, h: size.h }, slim: thin, beside: !stacked,
    row: { h: rowH, plate: meW, wheel: !talk && wheel >= ROLL ? at : 0, me: cx + myW / 2 + gap - (!talk && wheel >= ROLL ? at : 0), meBidding: left + meW + gap + 2 - (!talk && wheel >= ROLL ? at : 0) },
  };
}

/**
 * Low phones, where a place of your own would leave cards too small to see (D-127): your card is the first of the row, the others
 * follow in turn order, in one row or two, and the words go down to the end of the arena.
 */
function lowCards(n: number, w: number, h: number, wordsH: number, name: number): Omit<Layout, 'table'> {
  const size = (rows: number) => Math.min(0.56, (w / Math.ceil(n / rows) - APART) / TILTED_W, ((h - wordsH - 24) / rows - name) / CARD_H);
  const rows = size(2) > size(1) ? 2 : 1;
  const z = Math.max(0.1, size(rows));
  const inRow = Math.ceil(n / rows);
  const places = Array.from({ length: n }, (_, i): Place => {
    const row = Math.floor(i / inRow);
    const cx = w / 2 + ((i % inRow) - (inRow - 1) / 2) * Math.min(w / inRow, TILTED_W * z + 16);
    return { cx, cy: 12 + (CARD_H * z) / 2 + (CARD_H * z + name) * row, z, x: cx, y: -34 };
  });
  return { places, words: { bottom: 4, w, wide: w } };
}

/**
 * Phones with 5 to 11 opponents: the plates are a strip above the table; on it every card has its fixed place, in the same
 * order: up the left side, across the back, down the right side, yours in front. `w` x `h` is the table's part of the arena.
 */
export function phoneCards(n: number, w: number, h: number, wordsH: number): Omit<Layout, 'table'> {
  const m = n - 1;
  const NAME = 17; // the name under each card
  let best = { z: 0, sides: 0, rows: 0 };
  for (let rows = 0; rows <= 2; rows++) for (let sides = rows ? 1 : 0; sides <= (rows ? 3 : 0); sides++) {
    const back = m - 2 * sides * rows;
    if (back < 1) continue;
    const z = Math.min(0.56, (w / Math.max(back, 2 * sides) - APART) / TILTED_W, (h - wordsH - 36 - (rows + 1) * NAME) / (CARD_H * (rows + 1 + 1.16)));
    if (z > best.z + 0.004) best = { z, sides, rows };
  }
  if (best.z < 0.2) return lowCards(n, w, h, wordsH, NAME);
  const { z, sides, rows } = best;
  const step = CARD_H * z + NAME;
  const at = (x: number, row: number): Place => ({ cx: x, cy: 6 + (CARD_H * z) / 2 + step * row, z, x, y: -34 });
  const cw = TILTED_W * z;
  // The rows at the sides: from the near one up, in each from the middle outwards.
  const side = (dir: -1 | 1) => Array.from({ length: sides * rows }, (_, i) =>
    at(w / 2 + dir * (w / 2 - 3 - cw / 2 - (sides - 1 - (i % sides)) * (cw + APART)), rows - Math.floor(i / sides)));
  const back = m - 2 * sides * rows;
  const gap = Math.min(w / back, cw + 16);
  const far = Array.from({ length: back }, (_, i) => at(w / 2 + (i - (back - 1) / 2) * gap, 0));
  const mine = z * 1.16;
  const you: Place = { cx: w / 2, cy: h - 6 - (CARD_H * mine) / 2, z: mine, x: w / 2, y: h };
  return { places: [you, ...side(-1), ...far, ...side(1).reverse()], words: { bottom: CARD_H * mine + 8 + TAG * 0.8, w, wide: w } };
}
