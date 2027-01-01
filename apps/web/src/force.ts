// How hard a blow is (D-209): one measure for all that is seen, heard and felt of it. It grows with the order of magnitude of
// the damage, so fifty, five thousand and fifty million are as far apart as they sound, and it has no end: whatever has one on
// a screen (how far a table can shake) comes closer to it all the time and never gets there. In C#: Engine/Force.cs, which
// gets the same numbers (native/tools/blow.mjs).

/** 1 for ten, 2 for a hundred, 6 for a million. */
const log = (n: number): number => Math.log10(Math.max(1, n));
/** The size of a number: 0.7 for 50, 1.7 for 500, 2.7 for 5,000, 5 for a million, 8 for a billion. */
export const sizeOf = (n: number): number => Math.max(0, log(n) - 1);
/** The same in whole steps: 0 below 100, 1 from 100 on, 2 from 1,000, 5 from a million, 8 from a billion … */
export function tierOf(n: number): number {
  let tier = 0;
  while (n >= 10 ** (tier + 2)) tier++;
  return tier;
}
/** What the number looks like: white, light, gold, orange, red, molten from a million on, a night full of stars from a billion, and beyond that dawn. */
export const HEATS = ['0', '1', '2', '3', '4', 'million', 'million', 'million', 'billion', 'billion', 'billion', 'trillion'] as const;
export const heatOf = (n: number): (typeof HEATS)[number] => HEATS[Math.min(HEATS.length - 1, tierOf(n))]!;
/** How hard it lands: its size, and up to a step more for the part of his life that it takes (which is what counts in the story). */
export const forceOf = (hit: number, share = 0): number => (hit > 0 ? sizeOf(hit) + 1.2 * Math.min(1, share) : 0);
/** And his on you: your life never gets as long as his, so only the part of it counts. */
export const painOf = (share: number): number => 4 * Math.min(1, share);
/** From 0 towards 1: half of the way at `half`, and half of the rest with every `half` more. */
export const towards = (force: number, half: number): number => 1 - 2 ** (-force / half);

// ---- time (ms) -------------------------------------------------------------------------------
/** The world stands still for so long when it hits. */
export const stopOf = (force: number): number => 190 * towards(force, 3.5);
/** Before a huge one it holds its breath: the number hangs so much longer in the air, and for so long nothing is heard. */
export const breathOf = (force: number): number => 480 * Math.max(0, towards(force, 4) - 0.42);
/** So much longer it takes until everything lies again. `last`: it was the last of his life. */
export const calmOf = (force: number, last = false): number => 420 * Math.max(0, towards(force, 4) - 0.36) + (last ? 330 * Math.max(0, towards(force, 4) - 0.3) : 0);
/** The number runs from one to the other for so long. */
export const rollOf = (from: number, to: number): number => 140 + 130 * Math.min(1.6, Math.abs(log(to) - log(from)));

/** His face when it lands: how long it all takes (ms), and when it is pressed in, let go, and at its three turns on the way back (0 to 1). Never one before the other: a browser refuses such a film. */
export function thrownBack(force: number, stop: number): { long: number; at: readonly [number, number, number, number, number] } {
  const long = stop + 400 + 320 * towards(force, 3);
  const free = stop / long;
  const way = (k: number) => free + k * (1 - free);
  return { long, at: [Math.min(0.1, 24 / long, free), free, way(0.1), way(0.38), way(0.68)] };
}

// ---- shaking ---------------------------------------------------------------------------------
/** How far the table shakes at most (pixels on a screen 768 high), for how long (ms), and how far it turns (degrees). */
export const shakeOf = (force: number): { far: number; ms: number; turn: number } => ({ far: 44 * towards(force, 4), ms: 260 + 640 * towards(force, 4), turn: 1.2 * Math.max(0, towards(force, 5) - 0.2) });
/** A × on the way: the same, smaller. */
export const kickOf = (force: number): { far: number; ms: number; turn: number } => ({ far: 2 + 13 * towards(force, 4.5), ms: 200, turn: 0 });
/** Where the table is `t` ms after it was hit: several waves at once, that die away. It begins with a jump upwards, where the blow went. `room`: 1 to 0, how much of it is left. */
export function tremor({ far, ms, turn }: { far: number; ms: number; turn: number }, t: number): { x: number; y: number; turn: number; room: number } {
  if (t < 0 || t >= ms) return { x: 0, y: 0, turn: 0, room: 0 };
  const room = (1 - t / ms) ** 2;
  const wave = (hertz: number, from: number) => Math.sin((t / 1000) * hertz * 2 * Math.PI + from);
  return { x: far * 0.8 * room * (0.65 * wave(8.3, 0.7) + 0.35 * wave(19, 0)), y: -far * room * (0.7 * wave(10.5, Math.PI / 2) + 0.3 * wave(23, Math.PI / 2)), turn: turn * room * wave(7.1, 0.4), room };
}

// ---- what flies ------------------------------------------------------------------------------
/** What bursts out of him when it lands: how far the ring runs and how thick it is (pixels), how many rings, and how many of everything else. All of it together stays below 330, so that a slow computer keeps up. */
export function burstOf(force: number): { ring: number; width: number; rings: number; sparks: number; speed: number; chips: number; cracks: number; coins: number; stars: number } {
  const [soon, late] = [towards(force, 3), towards(force, 6)];
  const from = (least: number, most: number) => (force < least ? 0 : Math.round(most * towards(force - least + 0.6, 3)));
  return { ring: 45 + 640 * late, width: 6 + 22 * late, rings: 1 + (force >= 3 ? 1 : 0) + (force >= 6 ? 1 : 0), sparks: Math.round(12 + 118 * soon), speed: 170 + 620 * late, chips: Math.round(4 + 30 * soon), cracks: from(1.6, 12), coins: from(1.6, 62), stars: from(5, 46) };
}
/** Sparks from a number that was just multiplied. */
export const embersOf = (force: number): number => Math.round(10 + 54 * towards(force, 4));

// ---- the note of a number --------------------------------------------------------------------
/** The scale of the music, D major without its half tones: this many half tones above D. */
const SCALE = [0, 2, 4, 7, 9] as const;
/** Which step of it belongs to a number: D for ten, four octaves up in the end. 7 for 500, 15 for a million, 18 for a billion. */
export const stepOf = (n: number): number => Math.round(22 * (1 - Math.exp(-sizeOf(n) / 4.6)));
/** The octave of a step (0 begins at the D above middle C, `D4`), and how far above its D it is (1 to 2). */
export const noteOf = (step: number): { octave: number; pitch: number } => ({ octave: Math.floor(step / 5), pitch: 2 ** (SCALE[((step % 5) + 5) % 5]! / 12) });
export const D4 = 293.66;
/** The big marks: 1 for a thousand, 2 for a million, 3 for a billion, 4 for a trillion and more; 0 if none was passed. */
export function markOf(from: number, to: number): number {
  for (let k = 4; k; k--) if (to >= 1000 ** k && from < 1000 ** k) return k;
  return 0;
}

// ---- sounds ------------------------------------------------------------------------------------
/**
 * The sounds of a blow (D-181, D-203, D-209; made in fx/synth.ts), in the order in which it is heard. `sum`: the first number stands there. `add`:
 * something comes to it. What the boss does to it has sounds of its own: `slip`, his missed bid; `bounce`, his stone; `bite`,
 * the Bookworm in his life; `fury`. `times`: a × hammers it larger; `pip`, `pip`, `bell`: the number runs up to its new note.
 * `mark`: it has passed 100, 10,000 …; `fanfare`: a thousand, a million, a billion, a trillion. `riser`: under many ×.
 * `wind`: it draws back and flies. Then it lands: `blow`, and `fall` for the last of his life; `hurt` on you, `ward` where
 * something has protected you, `mend` where something heals.
 */
export const HIT_SOUNDS = ['sum', 'add', 'slip', 'bounce', 'bite', 'fury', 'times', 'pip', 'bell', 'mark', 'fanfare', 'riser', 'wind', 'blow', 'fall', 'hurt', 'ward', 'mend'] as const;
export type HitSound = (typeof HIT_SOUNDS)[number];
/** Some of them there are several of: what has a note in every octave (from D4 up), what lands in every size. The highest `tier` of each. */
export const HIT_TIERS = { add: 4, pip: 4, bell: 4, mark: 4, fanfare: 3, blow: 9, fall: 3, hurt: 4 } as const satisfies Partial<Record<HitSound, number>>;
