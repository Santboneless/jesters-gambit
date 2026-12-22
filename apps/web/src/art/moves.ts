// How each character moves when its card is played (D-062). A picture is a puppet: "bones" turn a part of it
// around a joint (a wing, an arm, a jaw), the whole body leaps, charges or floats, and hair or water can
// ripple. All coordinates are the drawing's units: 0..32 across the card, y down (tools/pixel-art/kit.py).

/** How a movement runs over the show: v goes from 0 to 1. */
const CURVES = {
  /** Draws back, strikes at STRIKE, holds, comes back. */
  strike: (v: number) => (v < 0.3 ? -0.4 * ease(v / 0.3) : v < STRIKE ? -0.4 + 1.4 * ease((v - 0.3) / (STRIKE - 0.3)) : v < 0.7 ? 1 : 1 - ease((v - 0.7) / 0.3)),
  /** Three beats, for wings. */
  flap: (v: number) => Math.sin(v * Math.PI * 6) * Math.sin(v * Math.PI) ** 0.5,
  /** Side to side, twice. */
  sway: (v: number) => Math.sin(v * Math.PI * 4) * Math.sin(v * Math.PI) ** 0.5,
  /** Up, held, and down again. */
  raise: (v: number) => (v < 0.35 ? ease(v / 0.35) : v < 0.75 ? 1 : 1 - ease((v - 0.75) / 0.25)),
  /** Quick shivers around the strike: a roar, a laugh. */
  shiver: (v: number) => (v > 0.35 && v < 0.85 ? Math.sin(v * 70) * (1 - Math.abs(v - 0.6) / 0.25) : 0),
};
type Curve = keyof typeof CURVES;
/** When a strike lands, as a share of the action. */
export const STRIKE = 0.45;
/** The show: the character comes out, acts, and goes back. Shares of SHOW_MS. */
export const SHOW_MS = 1200;
const OUT = 0.16;
const BACK = 0.84;
/** From the start of the show to the strike: the moment for sounds, sparks and shaking. */
export const STRIKE_MS = Math.round(SHOW_MS * (OUT / 2 + (BACK - OUT / 2) * STRIKE));

export function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** A part that turns around (x, y): everything within `r` of the line to (tx, ty). `by`: also shifts, in units. */
type Bone = { x: number; y: number; tx: number; ty: number; r: number; deg: number; curve: Curve; by?: [number, number] };
type Body = { x?: number; y?: number; deg?: number; grow?: number; curve: Curve };
export type Move = {
  /** Size when out of the card (1 = as in the card). */
  pop: number;
  bones: Bone[];
  body: Body[];
  /** The arm, weapon or wing on its own layer (figures32.py: limb): turns, shifts and grows around a joint. */
  limb?: { x: number; y: number; deg: number; curve: Curve; by?: [number, number]; grow?: number };
  /** A ripple running up the picture: size in units, over how many waves. */
  ripple?: { a: number; n: number };
};

const bone = (x: number, y: number, tx: number, ty: number, r: number, deg: number, curve: Curve, by?: [number, number]): Bone => ({ x, y, tx, ty, r, deg, curve, ...(by ? { by } : {}) });
/** The same bone on both sides. */
const pair = (x: number, y: number, tx: number, ty: number, r: number, deg: number, curve: Curve): Bone[] => [bone(x, y, tx, ty, r, deg, curve), bone(32 - x, y, 32 - tx, ty, r, -deg, curve)];
const LEAP: Body = { y: -6, curve: 'raise' };
const LUNGE: Body = { grow: 0.22, y: 2, curve: 'strike' };
const STOMP: Body = { y: 3, grow: 0.08, curve: 'strike' };
const FLOAT: Body = { y: -3, curve: 'raise' };
const ROAR: Body = { x: 0.7, curve: 'shiver' };

export const MOVES: Record<string, Move> = {
  // Gnome: swings his lantern and trudges on
  1: { pop: 1.32, bones: [bone(24, 4, 29, 10, 4, 22, 'sway')], body: [{ x: -2.5, y: -1, curve: 'raise' }, { y: -1.4, curve: 'flap' }], limb: { x: 10, y: 21, deg: 26, curve: 'sway' } },
  // Goblin: ears twitch, he leans in with a snigger
  2: { pop: 1.34, bones: [...pair(9, 13, 0, 6, 5, 16, 'flap'), bone(16, 24, 16, 4, 11, 9, 'sway')], body: [{ x: 0.5, y: 0.5, curve: 'shiver' }, { grow: 0.08, curve: 'strike' }] },
  // Peasant: a nod, and a jab with the fork
  3: { pop: 1.3, bones: [bone(16, 24, 16, 4, 10, 6, 'sway')], body: [{ grow: 0.05, curve: 'strike' }], limb: { x: 23, y: 25, deg: 12, curve: 'strike', by: [3, -8] } },
  // Archer: draws further, lets go, the recoil
  4: { pop: 1.32, bones: [bone(15, 16, 3, 14, 6, 10, 'strike'), bone(20, 15, 29, 14, 8, -7, 'strike')], body: [{ x: -2.4, deg: -4, curve: 'strike' }] },
  // Monk: lifts his cross
  5: { pop: 1.3, bones: [bone(17, 18, 17, 2, 9, 5, 'sway')], body: [FLOAT], limb: { x: 13, y: 28, deg: -8, curve: 'raise', by: [-1, -8], grow: 0.15 } },
  // Witch: cackles over the brew
  6: { pop: 1.32, bones: [bone(24, 20, 10, 8, 10, -13, 'strike')], body: [{ deg: 3, curve: 'sway' }, { y: 0.5, curve: 'shiver' }] },
  // Knight: rears, then charges
  7: { pop: 1.36, bones: [bone(20, 18, 29, 21, 5, 28, 'flap')], body: [{ x: 5, deg: 9, y: -1.5, curve: 'strike' }] },
  // Crusader: a blow with the shield
  8: { pop: 1.32, bones: [], body: [{ x: 1.5, grow: 0.08, curve: 'strike' }], limb: { x: 25, y: 22, deg: -14, curve: 'strike', by: [-3, -6], grow: 0.3 } },
  // Troll: brings the club down
  9: { pop: 1.34, bones: [bone(16, 26, 16, 6, 11, -5, 'strike')], body: [STOMP, ROAR], limb: { x: 29, y: 29, deg: -84, curve: 'strike', by: [2, -1], grow: 0.15 } },
  // Necromancer: the skull rises on its flame
  10: { pop: 1.32, bones: [], body: [FLOAT], limb: { x: 20, y: 27, deg: 12, curve: 'raise', by: [-1, -3], grow: 0.12 }, ripple: { a: 0.35, n: 2 } },
  // Queen: a sweep of the sceptre
  11: { pop: 1.3, bones: [bone(17, 21, 17, 2, 9, -5, 'sway')], body: [], limb: { x: 12, y: 30, deg: -12, curve: 'strike', by: [-1, -5], grow: 0.35 } },
  // King: his word is law, the sceptre comes down
  12: { pop: 1.32, bones: [bone(16, 21, 16, 2, 9, 4, 'strike')], body: [STOMP], limb: { x: 26, y: 24, deg: 14, curve: 'strike', by: [2, -6], grow: 0.35 } },
  // Dragon: wings beat, he rears back and roars fire
  13: { pop: 1.36, bones: pair(12, 18, 2, 8, 9, 20, 'flap'), body: [LUNGE, ROAR], limb: { x: 16, y: 19, deg: 0, curve: 'strike', grow: 0.45 } },
  // Griffin: a wingbeat and a leap
  14: { pop: 1.34, bones: [bone(20, 12, 28, 8, 7, 9, 'strike')], body: [{ x: 3, y: -5, deg: -6, curve: 'raise' }], limb: { x: 18, y: 19, deg: 24, curve: 'flap' } },
  // Golem: the fist falls
  15: { pop: 1.36, bones: [], body: [STOMP], limb: { x: 19, y: 15, deg: 52, curve: 'strike', by: [-3, 0], grow: 0.3 } },
  // Minotaur: lowers his horns and charges out
  16: { pop: 1.3, bones: [bone(16, 28, 16, 6, 14, 0, 'strike', [0, 4])], body: [{ grow: 0.32, y: 3, curve: 'strike' }] },
  // Hydra: the three heads snap one after another
  17: { pop: 1.32, bones: [bone(7, 22, 4, 5, 8, -22, 'strike'), bone(25, 22, 28, 5, 8, -20, 'sway'), bone(16, 28, 16, 12, 6.5, 0, 'strike', [0, 3])], body: [{ grow: 0.1, curve: 'strike' }] },
  // Basilisk: sways, then strikes
  18: { pop: 1.32, bones: [bone(16, 30, 16, 6, 15, 11, 'sway')], body: [LUNGE] },
  // Kraken: heaves up, the ship rocks in its arms
  19: { pop: 1.32, bones: [bone(8, 25, 6, 5, 8, -20, 'sway'), bone(24, 27, 29, 21, 6, 14, 'flap')], body: [{ y: -4, grow: 0.1, curve: 'raise' }], ripple: { a: 0.5, n: 2 } },
  // Phoenix: great wingbeats, up out of the card
  20: { pop: 1.36, bones: [...pair(13, 19, 1, 8, 11, 20, 'flap'), bone(16, 15, 15, 5, 5, -9, 'strike')], body: [{ y: -8, curve: 'raise' }], ripple: { a: 0.3, n: 3 } },
  // Lich: rises, the jaw rattling
  21: { pop: 1.34, bones: [bone(16, 21, 16, 4, 10, 7, 'sway'), ...pair(10, 22, 3, 14, 5, 14, 'raise')], body: [{ y: -4, curve: 'raise' }, { y: 0.4, curve: 'shiver' }] },
  // Giant: lifts the boulder high, slams it
  22: { pop: 1.36, bones: [bone(16, 17, 16, 0, 14, 0, 'strike', [0, 5])], body: [{ y: -3, curve: 'raise' }, STOMP] },
  // Unicorn: tosses its head, the horn flashes
  23: { pop: 1.34, bones: [bone(21, 24, 7, 12, 12, 20, 'strike')], body: [{ y: -3, deg: -5, curve: 'raise' }], ripple: { a: 0.4, n: 2 } },
  // Cyclops: leans right out to look at you
  24: { pop: 1.34, bones: [bone(16, 26, 16, 4, 13, 7, 'sway')], body: [{ grow: 0.3, y: 2, curve: 'raise' }] },
  // Sphinx: spreads its wing, turns its head
  25: { pop: 1.36, bones: [bone(14, 20, 10, 6, 8, -8, 'raise')], body: [FLOAT], limb: { x: 17, y: 19, deg: -22, curve: 'flap', grow: 0.2 } },
  // Siren: sings, the tail splashes
  26: { pop: 1.36, bones: [bone(27, 29, 27, 9, 7, 17, 'sway'), bone(16, 23, 12, 6, 9, -9, 'raise')], body: [FLOAT], ripple: { a: 0.45, n: 2 } },
  // Archmage: raises the rune circle
  27: { pop: 1.38, bones: [], body: [FLOAT], limb: { x: 12, y: 30, deg: 10, curve: 'raise', by: [-2, -5], grow: 0.35 } },
  // Angel: unfolds its wings and rises
  28: { pop: 1.38, bones: pair(13, 19, 0, 9, 11, 17, 'flap'), body: [{ y: -8, curve: 'raise' }] },
  // Demon: wings wide, the fire flung forward
  29: { pop: 1.4, bones: pair(8, 21, -6, 8, 9, 17, 'flap'), body: [LUNGE, ROAR], limb: { x: 27, y: 32, deg: 10, curve: 'strike', by: [2, -4], grow: 0.4 } },
  // Titan: hurls the lightning
  30: { pop: 1.42, bones: [], body: [{ grow: 0.1, y: 2, curve: 'strike' }], limb: { x: 25, y: 20, deg: -14, curve: 'strike', by: [3, -4], grow: 0.55 } },
  // Wizard: lifts the star, robe and hat billowing
  wizard: { pop: 1.44, bones: [bone(20, 8, 26, 2, 6, -18, 'sway')], body: [{ y: -6, curve: 'raise' }, { grow: 0.12, curve: 'strike' }], limb: { x: 16, y: 29, deg: 0, curve: 'raise', by: [0, -3], grow: 0.35 }, ripple: { a: 0.3, n: 2 } },
  // Jester: bounces, the bells of his hat flying
  jester: { pop: 1.4, bones: [...pair(12, 10, 3, 14, 6, 24, 'flap'), bone(17, 9, 21, 2, 5, 20, 'sway'), bone(16, 26, 16, 14, 10, 14, 'sway')], body: [{ y: -4, curve: 'raise' }, { y: -2.4, curve: 'flap' }, { deg: 5, curve: 'sway' }], limb: { x: 26, y: 31, deg: -20, curve: 'strike', by: [-2, -9], grow: 0.4 } },
};

/** Where a point of the swinging limb comes from in the drawing (units). */
export function swing(move: Move, t: number): (x: number, y: number) => [number, number] {
  const b = move.limb;
  if (!b) return (x, y) => [x, y];
  const k = CURVES[b.curve](action(t));
  const a = (-b.deg * k * Math.PI) / 180;
  const s = 1 / (1 + (b.grow ?? 0) * Math.max(0, k));
  const cos = Math.cos(a) * s;
  const sin = Math.sin(a) * s;
  const sx = (b.by?.[0] ?? 0) * k;
  const sy = (b.by?.[1] ?? 0) * k;
  return (x, y) => {
    const px = x - sx - b.x;
    const py = y - sy - b.y;
    return [b.x + px * cos - py * sin, b.y + px * sin + py * cos];
  };
}

/** How far the character is out of the card (0 = in it), with a small overshoot. */
export function outOfCard(t: number): number {
  if (t < OUT) { const x = t / OUT; return ease(x) * (1 + 0.25 * Math.sin(x * Math.PI)); }
  return t < BACK ? 1 : 1 - ease((t - BACK) / (1 - BACK));
}
/** Share of the action done at time t (0..1) of the show. */
const action = (t: number) => Math.min(1, Math.max(0, (t - OUT / 2) / (BACK - OUT / 2)));

export type Pose = { x: number; y: number; deg: number; scale: number; out: number };
export function bodyPose(move: Move, t: number): Pose {
  const out = outOfCard(t);
  const v = action(t);
  const p = { x: 0, y: 0, deg: 0, scale: 1 + (move.pop - 1) * out, out };
  for (const b of move.body) {
    const k = CURVES[b.curve](v);
    p.x += (b.x ?? 0) * k;
    p.y += (b.y ?? 0) * k;
    p.deg += (b.deg ?? 0) * k;
    p.scale *= 1 + (b.grow ?? 0) * k;
  }
  return p;
}

/**
 * Where a point of the posed picture comes from in the drawing (both in units). Bones are applied one after
 * another; their pull fades in along the first third of the bone and out toward the edge of its reach.
 */
export function warp(move: Move, t: number): (x: number, y: number) => [number, number] {
  const v = action(t);
  const set = move.bones.map((b) => {
    const k = CURVES[b.curve](v);
    const dx = b.tx - b.x;
    const dy = b.ty - b.y;
    return { ...b, dx, dy, len2: dx * dx + dy * dy, a: (-b.deg * k * Math.PI) / 180, sx: (b.by?.[0] ?? 0) * k, sy: (b.by?.[1] ?? 0) * k };
  });
  const rip = move.ripple;
  const strength = rip ? rip.a * Math.sin(v * Math.PI) : 0;
  return (x, y) => {
    for (const b of set) {
      const px = x - b.x;
      const py = y - b.y;
      const along = (px * b.dx + py * b.dy) / b.len2;
      const c = Math.min(1, Math.max(0, along));
      const off = Math.hypot(px - b.dx * c, py - b.dy * c) / b.r;
      if (off >= 1.35 || along <= -0.2) continue;
      const w = ease((along + 0.2) / 0.5) * (off < 0.9 ? 1 : 1 - ease((off - 0.9) / 0.45));
      const cos = Math.cos(b.a * w);
      const sin = Math.sin(b.a * w);
      const qx = px - b.sx * w;
      const qy = py - b.sy * w;
      x = b.x + qx * cos - qy * sin;
      y = b.y + qx * sin + qy * cos;
    }
    if (rip) x += strength * Math.sin((y / 32) * rip.n * 2 * Math.PI + v * 14) * Math.min(1, Math.max(0, (33 - y) / 20));
    return [x, y];
  };
}
