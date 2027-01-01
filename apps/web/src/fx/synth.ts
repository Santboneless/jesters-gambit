// Two small chiptune jingles for the score, made with Web Audio. The cards' own sounds are in cardsounds.ts.
import { audio, getSoundSettings } from './audio.ts';
import { D4, HIT_SOUNDS, HIT_TIERS, noteOf } from '../force.ts';
import type { HitSound } from '../force.ts';

/** `from`: everything begins so many seconds later. */
export type A = { ctx: BaseAudioContext; out: AudioNode; from?: number };
const startOf = (a: A, at = 0): number => a.ctx.currentTime + (a.from ?? 0) + at;

type ToneOpts = {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  at?: number;
  dur: number;
  vol?: number;
  attack?: number;
  vibrato?: [rate: number, depth: number];
  curve?: 'exp' | 'lin';
};

export function tone(a: A, o: ToneOpts) {
  const t = startOf(a, o.at);
  const osc = a.ctx.createOscillator();
  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.f0, t);
  if (o.f1 !== undefined) {
    if (o.curve === 'lin') osc.frequency.linearRampToValueAtTime(o.f1, t + o.dur);
    else osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + o.dur);
  }
  const g = a.ctx.createGain();
  const vol = (o.vol ?? 0.2) * (osc.type === 'sine' || osc.type === 'triangle' ? 1.6 : 1);
  const atk = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  if (o.vibrato) {
    const lfo = a.ctx.createOscillator();
    const depth = a.ctx.createGain();
    lfo.frequency.value = o.vibrato[0];
    depth.gain.value = o.vibrato[1];
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + o.dur + 0.05);
  }
  osc.connect(g).connect(a.out);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

const semi = (f: number, n: number) => f * Math.pow(2, n / 12);

/** Noise through a narrow filter, struck and fading. */
export function snap(a: A, at: number, freq: number, dur: number, vol: number, q = 1.4) {
  const t = startOf(a, at);
  const buf = a.ctx.createBuffer(1, Math.ceil(a.ctx.sampleRate * dur), a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-7 * i) / d.length);
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const f = a.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.out);
  src.start(t);
}

/** Air that is pushed aside: noise whose colour moves from `f0` to `f1`, swelling to `top` (0 to 1) of its length. */
export function air(a: A, at: number, f0: number, f1: number, dur: number, vol: number, top = 0.8, q = 1.1) {
  const t = startOf(a, at);
  const buf = a.ctx.createBuffer(1, Math.ceil(a.ctx.sampleRate * dur), a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const x = i / d.length; d[i] = (Math.random() * 2 - 1) * (x < top ? (x / top) ** 2 : (1 - x) / (1 - top)); }
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const f = a.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  f.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.out);
  src.start(t);
}

/** How your bid stands (D-105): it is reached, your heart beats, it breaks. */
export type BidSound = 'bid-exact' | 'heart' | 'crack';
export function bidSound(name: BidSound, volume = 1) {
  const a = audio();
  if (!a || getSoundSettings().muted) return;
  const g = a.ctx.createGain();
  g.gain.value = volume;
  g.connect(a.out);
  bidNotes({ ctx: a.ctx, out: g }, name);
}
/** The same into any audio graph (native/tools/sounds.mjs). */
export function bidNotes(a: A, name: BidSound) {
  if (name === 'bid-exact') {
    // A latch, and a fifth that stays in the air: D and A, as the music.
    snap(a, 0, 2600, 0.05, 0.5);
    [587.33, 880, 1174.66].forEach((f0, i) => tone(a, { type: 'triangle', f0, at: 0.04 + i * 0.07, dur: 0.55 - i * 0.08, vol: 0.075 }));
  } else if (name === 'heart') {
    // Deep, but with enough above 200 Hz to be heard on a phone.
    [[0, 1], [0.21, 0.7]].forEach(([at, k]) => {
      tone(a, { type: 'sine', f0: 118, f1: 46, at: at!, dur: 0.17, vol: 0.22 * k! });
      tone(a, { type: 'triangle', f0: 420, f1: 225, at: at!, dur: 0.13, vol: 0.12 * k!, attack: 0.012 });
    });
  } else {
    [[0, 3200, 0.05, 1], [0.045, 2100, 0.07, 0.8], [0.07, 4200, 0.04, 0.7], [0.13, 1500, 0.09, 0.6], [0.24, 3600, 0.03, 0.35], [0.33, 2700, 0.03, 0.25]]
      .forEach(([at, f, dur, v]) => snap(a, at!, f!, dur!, v!));
    tone(a, { type: 'triangle', f0: 210, f1: 70, at: 0, dur: 0.16, vol: 0.16 });
  }
}

/** The coin (D-161): it is tossed, touches the table, goes over its edge, stands on it, and lies. */
export const COIN_SOUNDS = ['coin-up', 'coin-land', 'coin-click', 'coin-hang', 'coin-fell'] as const;
export type CoinSound = (typeof COIN_SOUNDS)[number];
export function coinSound(name: CoinSound, volume = 1) {
  const a = audio();
  if (!a || getSoundSettings().muted) return;
  const g = a.ctx.createGain();
  g.gain.value = volume;
  g.connect(a.out);
  coinNotes({ ctx: a.ctx, out: g }, name);
}
/** The same into any audio graph (native/tools/sounds.mjs). */
export function coinNotes(a: A, name: CoinSound) {
  /** Struck metal: tones that don't belong together. */
  const ring = (f0: number, dur: number, vol: number) => [1, 1.587, 2.41, 3.62].forEach((k, i) => tone(a, { type: 'sine', f0: f0 * k, dur: dur / (1 + i * 0.6), vol: vol / (1 + i * 0.8), attack: 0.002 }));
  if (name === 'coin-up') {
    snap(a, 0, 4200, 0.03, 0.6);
    ring(1760, 0.8, 0.09);
    tone(a, { type: 'sine', f0: 260, f1: 820, dur: 0.42, vol: 0.05, attack: 0.05 });
  } else if (name === 'coin-land') {
    snap(a, 0, 2400, 0.04, 0.9);
    tone(a, { type: 'sine', f0: 190, f1: 80, dur: 0.13, vol: 0.2 });
    ring(1318, 0.4, 0.08);
  } else if (name === 'coin-click') {
    snap(a, 0, 3100, 0.028, 0.6, 2.4);
    tone(a, { type: 'triangle', f0: 1175, dur: 0.05, vol: 0.05 });
  } else if (name === 'coin-hang') {
    // Nothing but a thin, trembling note, a half tone beside the music's.
    tone(a, { type: 'sine', f0: 932.33, f1: 1108.73, curve: 'lin', dur: 0.85, vol: 0.05, attack: 0.25, vibrato: [11, 9] });
    tone(a, { type: 'triangle', f0: 116.54, f1: 138.59, curve: 'lin', dur: 0.85, vol: 0.09, attack: 0.3 });
  } else {
    snap(a, 0, 900, 0.09, 1.3);
    tone(a, { type: 'sine', f0: 130, f1: 42, dur: 0.34, vol: 0.3 });
    ring(988, 0.7, 0.1);
  }
}

export { HIT_SOUNDS, HIT_TIERS };
export type { HitSound };
/** `pitch`: 2 is an octave higher. `after`: so many ms from now. */
export function hitSound(name: HitSound, volume = 1, pitch = 1, tier = 0, after = 0) {
  const a = audio();
  if (!a || getSoundSettings().muted) return;
  const g = a.ctx.createGain();
  g.gain.value = volume;
  g.connect(a.out);
  hitNotes({ ctx: a.ctx, out: g, from: after / 1000 }, name, pitch, tier);
}
/** Nothing sings above this (Hz): what glitters must not hurt. */
const HIGHEST = 7000;
/** Glass that is struck: as clear as `f0`, softer the higher it is, because ears take that for louder. */
function glass(a: A, f0: number, at: number, dur: number, vol: number, parts: readonly (readonly [times: number, vol: number])[]) {
  const soft = Math.min(1, Math.sqrt(900 / f0));
  for (const [k, v] of parts) if (f0 * k < HIGHEST) tone(a, { type: 'sine', f0: f0 * k, at, dur: dur / Math.sqrt(k), vol: vol * v * soft, attack: 0.002 });
}
function quieter(a: A, k: number): AudioNode { const g = a.ctx.createGain(); g.gain.value = k; g.connect(a.out); return g; }
/** Steps of the music's scale from D4 up, as a frequency. */
const step = (n: number): number => { const { octave, pitch } = noteOf(n); return D4 * 2 ** octave * pitch; };
/** The same into any audio graph (native/tools/sounds.mjs). */
export function hitNotes(a: A, name: HitSound, pitch = 1, tier = 0) {
  /** The D of this octave, or a note above it. */
  const f = D4 * 2 ** tier * pitch;
  if (name === 'pip') {
    snap(a, 0, Math.min(5200, 2200 + f * 0.5), 0.014, 0.22 / (1 + tier * 0.3), 2.4);
    glass(a, f, 0, 0.11, 0.075, [[1, 1], [2, 0.3], [3.01, 0.12]]);
  } else if (name === 'bell') {
    // Where the run ends it rings, and an octave above it glitters.
    snap(a, 0, Math.min(5600, 2600 + f * 0.5), 0.02, 0.3 / (1 + tier * 0.3), 2);
    glass(a, f, 0, 0.55, 0.1, [[1, 1], [1.5, 0.22], [2, 0.42], [2.76, 0.2], [5.4, 0.07]]);
    [0.05, 0.1].forEach((t, i) => glass(a, f * (i ? 3 : 2), t, 0.2, 0.026, [[1, 1]]));
  } else if (name === 'add') {
    // A coin on a counter; the note says how much it is by now.
    snap(a, 0, 3400, 0.022, 0.5, 2);
    glass(a, f, 0, 0.22, 0.1, [[1, 1], [2, 0.42], [3.01, 0.24]]);
  } else if (name === 'mark') {
    // Another nought: a few bells, one after the other.
    [1, 1.5, 2, 2.52].forEach((k, i) => glass(a, f * k, i * 0.035, 0.55 - i * 0.07, 0.055, [[1, 1], [2, 0.2]]));
  } else if (name === 'fanfare') {
    // A thousand has its bells; a million has horns; a billion has the drum as well, and a trillion everybody.
    const horn = (up: number, t: number, dur: number, vol: number) => { tone(a, { type: 'triangle', f0: 146.83 * 2 ** (up / 12), at: t, dur, vol, attack: 0.018 }); tone(a, { type: 'sawtooth', f0: 146.83 * 2 ** (up / 12) * 1.003, at: t, dur: dur * 0.7, vol: vol * 0.16, attack: 0.03 }); };
    const n = tier + 1;
    const calls = [[[0, 0.3, [12, 19, 24]]], [[0, 0.12, [12, 19]], [0.1, 0.7, [12, 16, 19, 24]]], [[0, 0.11, [7, 12]], [0.1, 0.13, [12, 19]], [0.21, 0.95, [0, 12, 16, 19, 24, 28]]], [[0, 0.11, [7, 12]], [0.1, 0.11, [12, 16]], [0.2, 0.14, [12, 19, 24]], [0.33, 1.2, [0, 12, 16, 19, 24, 28, 31]]]][tier] as [number, number, number[]][];
    for (const [t, dur, chord] of calls) for (const k of chord) horn(k, t, dur, 0.115 / Math.sqrt(chord.length));
    const lands = calls.at(-1)![0];
    if (n > 1) tone(a, { type: 'sine', f0: 92, f1: 73.42, at: lands, dur: 0.4 + 0.15 * n, vol: 0.1 + 0.03 * n, attack: 0.004 });
    if (n > 2) for (let i = 0; i < 6; i++) { tone(a, { type: 'sine', f0: 98, f1: 73.42, at: i * 0.036, dur: 0.09, vol: 0.05 + 0.014 * i }); }
    // Glitter goes up over it, longer every time.
    for (let i = 0; i < 3 + 3 * n; i++) glass(a, step(9 + i % 5 + 5 * Math.min(1, Math.floor(i / 5))), lands + 0.06 + i * 0.045, 0.3, 0.05 * (1 - i / (6 + 4 * n)), [[1, 1], [2, 0.2]]);
  } else if (name === 'riser') {
    // Two seconds of it, or (`pitch`) as long as there is to rise: something is coming.
    const long = 2 / pitch;
    air(a, 0, 260 * pitch, 3400 * pitch, long, 0.42, 0.94, 1);
    [1, 1.5].forEach((k) => tone(a, { type: 'triangle', f0: 146.83 * k * pitch, f1: 587.33 * k * pitch, dur: long * 0.98, vol: 0.075 / k, attack: long * 0.9, vibrato: [9 * pitch, 5] }));
  } else if (name === 'times') {
    // A hammer on an anvil; in D, as the music. (The note of the number is `bell`.)
    snap(a, 0, 2600 * pitch, 0.035, 0.7);
    tone(a, { type: 'sine', f0: 146.83 * pitch, f1: 73.42 * pitch, dur: 0.14, vol: 0.22 });
    [1, 1.5, 2.76].forEach((k, i) => tone(a, { type: 'triangle', f0: 587.33 * k * pitch, dur: 0.18 / (1 + i * 0.7), vol: 0.05 / (1 + i), attack: 0.002 }));
  } else if (name === 'blow') {
    // A fist in a sack of flour, and something in there breaks. The bigger, the deeper it goes and the wider: the floor gives way
    // (from 1,000), stones fall for a while, and from a million on glass rains down out of the music's own scale.
    const n = tier;
    // The more there is in it, the softer each: all together stay below what a loudspeaker can do.
    a = { ...a, out: quieter(a, 1 / (1.06 + 0.055 * n)) };
    snap(a, 0, 420, 0.16 + 0.02 * n, 1.35, 0.7);
    tone(a, { type: 'sine', f0: 165, f1: 38, dur: 0.32 + 0.03 * n, vol: 0.3, attack: 0.002 });
    tone(a, { type: 'triangle', f0: 330, f1: 82, dur: 0.12, vol: 0.14, attack: 0.002 });
    [[0.012, 1900, 0.05, 0.8], [0.05, 3100, 0.035, 0.5], [0.1, 1400, 0.05, 0.4]].forEach(([t, hz, dur, v]) => snap(a, t!, hz!, dur!, v!));
    if (n > 1) {
      tone(a, { type: 'sine', f0: 98 - 2 * n, f1: 27, at: 0.01, dur: 0.55 + 0.09 * n, vol: 0.13 + 0.022 * n, attack: 0.003 });
      snap(a, 0, 180, 0.3 + 0.07 * n, 0.6 + 0.14 * n, 0.5);
      snap(a, 0, 4600, 0.02 + 0.006 * n, 0.3 + 0.07 * n, 0.8);
      [1, 1.41, 2.09, 2.83].forEach((k, i) => tone(a, { type: 'triangle', f0: 196 * k, dur: (0.4 + 0.05 * n) / (1 + i * 0.4), vol: (0.02 + 0.006 * n) / (1 + i * 0.7), attack: 0.002 }));
      const stones = 1 + 2 * n;
      for (let i = 0; i < stones; i++) snap(a, 0.13 + (0.2 + 0.08 * n) * (i / stones) ** 1.2, 850 + ((i * 577) % 1500), 0.05, (0.25 + 0.045 * n) * (1 - i / (stones + 3)));
    }
    if (n > 3) for (const [k, v] of [[1, 1], [1.5, 0.7], [2, 0.6], [3, 0.35]] as const) tone(a, { type: 'triangle', f0: 73.42 * k, at: 0.03, dur: 0.6 + 0.07 * n, vol: (0.012 + 0.006 * n) * v, attack: 0.02 });
    if (n > 4) for (let i = 0; i < 2 * n - 4; i++) glass(a, step(Math.max(4, 10 + n - i)), 0.14 + i * 0.05, 0.42, 0.05 * (1 - i / (2 * n)), [[1, 1], [2, 0.3]]);
    if (n > 6) { snap(a, 0.17, 300, 0.4, 0.9, 0.6); tone(a, { type: 'sine', f0: 120, f1: 30, at: 0.17, dur: 0.7, vol: 0.12 + 0.02 * (n - 6), attack: 0.003 }); }
  } else if (name === 'hurt') {
    // The more of your life it takes, the lower and the longer.
    snap(a, 0, 760 - 70 * tier, 0.07 + 0.03 * tier, 1);
    tone(a, { type: 'sine', f0: 210 - 14 * tier, f1: 62 - 7 * tier, dur: 0.2 + 0.09 * tier, vol: 0.22 + 0.02 * tier, attack: 0.002 });
    tone(a, { type: 'triangle', f0: 233, f1: 174 - 14 * tier, at: 0.02, dur: 0.16 + 0.05 * tier, vol: 0.07 });
    if (tier > 1) for (let i = 0; i < 2 * tier; i++) snap(a, 0.06 + i * 0.045, 1700 - ((i * 370) % 900), 0.045, 0.45 - 0.04 * i);
  } else if (name === 'sum') {
    // It is put on the table: a soft drum, and an open fifth.
    tone(a, { type: 'sine', f0: 150, f1: 73.42, dur: 0.22, vol: 0.2, attack: 0.003 });
    snap(a, 0, 900, 0.05, 0.5);
    [293.66, 440].forEach((f0) => tone(a, { type: 'triangle', f0, dur: 0.32, vol: 0.05, attack: 0.012 }));
  } else if (name === 'slip') {
    // Somebody steps on a banana skin, and sits.
    tone(a, { type: 'square', f0: 520, f1: 1240, dur: 0.11, vol: 0.03 });
    tone(a, { type: 'triangle', f0: 1240, f1: 196, at: 0.1, dur: 0.16, vol: 0.08 });
    tone(a, { type: 'sine', f0: 170, f1: 70, at: 0.23, dur: 0.14, vol: 0.2, attack: 0.002 });
    snap(a, 0.23, 700, 0.05, 0.7);
  } else if (name === 'bounce') {
    // Iron on stone.
    snap(a, 0, 1700, 0.04, 1);
    [1, 1.52, 2.31].forEach((k, i) => tone(a, { type: 'square', f0: 311 * k, dur: 0.12 / (1 + i * 0.4), vol: 0.028 / (1 + i), attack: 0.002 }));
    tone(a, { type: 'sine', f0: 140, f1: 90, dur: 0.1, vol: 0.14, attack: 0.002 });
  } else if (name === 'bite') {
    [0, 0.075, 0.15].forEach((at, i) => { snap(a, at, 1500 + 500 * i, 0.045, 0.9 - 0.15 * i, 0.9); tone(a, { type: 'square', f0: 150 - 18 * i, f1: 80, at, dur: 0.05, vol: 0.035 }); });
  } else if (name === 'fury') {
    air(a, 0, 260, 1500, 0.34, 1.1, 0.35, 0.6);
    tone(a, { type: 'sawtooth', f0: 73.42, f1: 146.83, dur: 0.32, vol: 0.055, attack: 0.03, vibrato: [27, 9] });
    tone(a, { type: 'sine', f0: 110, f1: 55, at: 0.05, dur: 0.3, vol: 0.2 });
  } else if (name === 'wind') {
    // It draws back, and flies: as long as an ordinary one hangs in the air and is on its way (HANG_MS + STRIKE_MS); a huge one hangs longer, and there is silence.
    air(a, 0, 240, 2600, 0.46, 0.6, 0.86, 0.9);
    tone(a, { type: 'triangle', f0: 146.83, f1: 587.33, dur: 0.44, vol: 0.05, attack: 0.2 });
  } else if (name === 'fall') {
    a = { ...a, out: quieter(a, 1 / (1 + 0.09 * tier)) };
    // The last of his life: it goes down, down, and lies.
    [587.33, 440, 349.23, 293.66, 220].forEach((f0, i) => tone(a, { type: 'triangle', f0, f1: f0 * 0.94, at: 0.1 + i * 0.075, dur: 0.16, vol: 0.075 }));
    tone(a, { type: 'sine', f0: 110, f1: 36, at: 0.5, dur: 0.4, vol: 0.3, attack: 0.003 });
    snap(a, 0.5, 300, 0.22 + 0.06 * tier, 1.4, 0.6);
    // Who falls under a blow of thousands and millions falls deeper; then it opens into the music's own chord, and it rains gold.
    if (tier) {
      tone(a, { type: 'sine', f0: 82, f1: 26, at: 0.5, dur: 0.6 + 0.15 * tier, vol: 0.12 + 0.05 * tier, attack: 0.003 });
      [73.42, 146.83, 220, 293.66, 369.99, 440].slice(0, 3 + tier).forEach((f0, i) => tone(a, { type: 'triangle', f0, at: 0.54 + i * 0.025, dur: 0.6 + 0.2 * tier, vol: 0.026 + 0.008 * tier, attack: 0.03 }));
      for (let i = 0; i < 4 * tier; i++) glass(a, step(5 + 2 * tier + 5 - (i * 3) % (4 + 2 * tier)), 0.6 + i * 0.055, 0.4, 0.055 * (1 - i / (5 * tier + 2)), [[1, 1], [2, 0.25]]);
    }
  } else if (name === 'ward') {
    // A shield takes it.
    snap(a, 0, 2100, 0.04, 0.6);
    [1, 1.34, 2.02, 2.9].forEach((k, i) => tone(a, { type: 'triangle', f0: 440 * k, dur: 0.34 / (1 + i * 0.5), vol: 0.07 / (1 + i * 0.6), attack: 0.002 }));
  } else {
    // Something warm.
    [440, 554.37, 659.26, 880].forEach((f0, i) => tone(a, { type: 'sine', f0, at: i * 0.055, dur: 0.34, vol: 0.06, attack: 0.02 }));
  }
}

/** Score sounds: rising coins for points, a sad falling slide for a missed bid. */
export function scoreTone(gain: boolean, wait = 0) {
  const a = audio();
  if (a && !getSoundSettings().muted) scoreNotes(a, gain, wait / 1000 + 0.25);
}
/** The same into any audio graph, `at` seconds from now (native/tools/sounds.mjs). */
export function scoreNotes(a: A, gain: boolean, at: number) {
  if (gain) [0, 4, 7, 12].forEach((n, i) => tone(a, { type: 'square', f0: semi(988, n), at: at + i * 0.07, dur: 0.12, vol: 0.03 }));
  else tone(a, { type: 'square', f0: 392, f1: 196, at, dur: 0.5, vol: 0.04, vibrato: [8, 10] });
}
