// Where everybody sits and where their card stands (D-089). You sit at the near side of a big table seen in perspective;
// the others sit along its far edge, in turn order: up the left side, across the back, down the right side.
// One rule for all seats: a player's card stands right beside that player's name plate. What is nearer is bigger.
export type Place = {
  /** The middle of the name plate, in px of the arena. */
  x: number; y: number;
  /** The middle of the card, and its zoom (a card is 150 x 216 px at 1). */
  cx: number; cy: number; z: number;
};
export type Layout = { places: Place[]; table: Ellipse };
/** The table's outline, in px of the arena; its near edge is below the window. */
export type Ellipse = { x: number; y: number; a: number; b: number };

const CARD_W = 150;
const CARD_H = 216;
const GAP = 8;

/** The table: `w` x `h` is the arena, `below` what lies under it (action bar, hand) down to the end of the window. */
export function tableEllipse(w: number, h: number, below: number, plateH: number, phone: boolean): Ellipse {
  const all = h + below;
  const far = phone ? plateH * 0.9 : plateH * 0.62;
  const b = (all * 1.05 - far) / 2;
  return { x: w / 2, y: far + b, a: phone ? w * 0.66 : Math.min(w / 2 - 24, b * 1.86), b };
}
/** Half the table's width at height y. */
const edge = (t: Ellipse, y: number) => t.a * Math.sqrt(Math.max(0, 1 - ((y - t.y) / t.b) ** 2));

/** How many sit at each side and at the back, for 1 to 11 opponents. */
const SIDES = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3];

/** Big and middle-sized windows. The first place is yours, the others follow in turn order. Cards get smaller until none touches another card or a plate. */
export function ringLayout(n: number, w: number, h: number, below: number, plate: { w: number; h: number }, size: number): Layout {
  let l = ring(n, w, h, below, plate, size, 1);
  for (let k = 0.95; k > 0.45 && crowded(l.places, plate); k -= 0.05) l = ring(n, w, h, below, plate, size, k);
  return l;
}
function crowded(places: Place[], plate: { w: number; h: number }): boolean {
  const cards = places.map((p) => ({ x: p.cx, y: p.cy, w: CARD_W * p.z, h: CARD_H * p.z }));
  const plates = places.map((p) => ({ x: p.x, y: p.y, ...plate }));
  const near = (a: (typeof cards)[number], b: (typeof cards)[number]) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 3 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 2;
  return cards.some((c, i) => plates.some((q) => near(c, q)) || cards.some((d, j) => j < i && near(c, d)));
}
function ring(n: number, w: number, h: number, below: number, plate: { w: number; h: number }, size: number, shrink: number): Layout {
  const others = n - 1;
  const side = SIDES[others] ?? 0;
  const back = others - 2 * side;
  const many = others > 5;
  const table = tableEllipse(w, h, below, plate.h, false);
  const mid = w / 2;
  // The back row and your card stand one above the other; beside them there is room for the columns at the sides.
  const near = many ? 1.22 : 1.3;
  const fit = (h - 14 - 10) / (CARD_H * (1 + near));
  let far = Math.min((many ? 0.44 : 0.58) * size, fit);
  if (many) far = Math.min(far, (h / (side + 1) - 7) / CARD_H);
  // The back row must fit next to each other: plate, card, plate, card…
  far = Math.min(far, ((w - 20) / Math.max(1, back) - plate.w - 2 * GAP) / CARD_W);
  far *= shrink;
  const place = (x: number, y: number, z: number, dir: -1 | 1): Place => ({ x, y, z, cx: x + dir * (plate.w / 2 + GAP + (CARD_W * z) / 2), cy: y });

  const zNear = many ? Math.min(0.6 * size, (h - CARD_H * far - 34) / CARD_H) * shrink : Math.min(far * near, 0.86 * size);
  const pair = plate.w + GAP + CARD_W * zNear;
  // You: the plate at the left of your card, both together in the middle.
  const you: Place = { ...place(mid - pair / 2 + plate.w / 2, 0, zNear, 1), y: h - plate.h / 2 - 6, cy: h - (CARD_H * zNear) / 2 - 4 };

  const backRow: Place[] = [];
  const cw = CARD_W * far;
  const unit = plate.w + GAP + cw;
  const spread = back > 1 ? Math.min(unit + (back === 2 ? 90 : 72) * size, (w - unit - 12) / (back - 1)) : 0;
  for (let i = 0; i < back; i++) {
    const centre = mid + (i - (back - 1) / 2) * spread;
    // The card at the inner side of the plate, seen from the middle.
    const dir = centre > mid + 1 ? -1 : 1;
    const y = 5 + (CARD_H * far) / 2;
    backRow.push({ ...place(centre - (dir * (unit - plate.w)) / 2, y, far, dir), y: Math.min(y, 6 + plate.h / 2) });
  }
  const column = (dir: -1 | 1): Place[] => Array.from({ length: side }, (_, i) => {
    // From the back to the front, each a little bigger and farther out, like the table's edge.
    const top = many ? CARD_H * far + 12 : h * 0.3;
    const step = many ? (h - top) / side : 0;
    const y = many ? top + step * (i + 0.5) : h * 0.56;
    const z = many ? Math.min(far * (1 + 0.05 * i), (step - 5) / CARD_H) : far * 1.13;
    const x = Math.min(w / 2 - plate.w / 2 - 3, edge(table, y) + plate.w * 0.3);
    return place(mid + dir * x, y, z, dir === 1 ? -1 : 1);
  });
  return { places: [you, ...column(-1).reverse(), ...backRow, ...column(1)], table };
}

/** Phones with up to 4 opponents: everybody has a column, the card stands below the plate; yours is in front. */
export function phoneLayout(n: number, w: number, h: number, below: number, plateH: number): Layout & { plateW: number } {
  const m = n - 1;
  const col = w / m;
  const plateW = Math.min(118, col - 5);
  const wheel = 68; // the turn wheel's strip at the table's near edge
  const table = tableEllipse(w, h, below, plateH, true);
  const drop = (i: number) => (m > 2 && (i === 0 || i === m - 1) ? 20 : 0);
  const room = h - wheel - plateH - drop(0) - 4 - 12;
  const z = Math.min(0.62, (col - 9) / CARD_W, room / (CARD_H * 2.12));
  const zNear = Math.min(z * 1.12 + 0.04, 0.72);
  const others = Array.from({ length: m }, (_, i): Place => {
    const x = col * (i + 0.5);
    const y = plateH / 2 + 2 + drop(i);
    return { x, y, z, cx: x, cy: y + plateH / 2 + 5 + (CARD_H * z) / 2 };
  });
  const cw = CARD_W * zNear;
  const pair = 104 + GAP + cw;
  const cy = h - wheel - (CARD_H * zNear) / 2;
  return { places: [{ x: w / 2 - pair / 2 + 52, y: h - wheel - plateH / 2, z: zNear, cx: w / 2 + pair / 2 - cw / 2, cy }, ...others], table, plateW };
}
