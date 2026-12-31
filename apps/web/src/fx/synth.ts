// Two small chiptune jingles for the score, made with Web Audio. The cards' own sounds are in cardsounds.ts.
import { audio, getSoundSettings } from './audio.ts';

export type A = { ctx: BaseAudioContext; out: AudioNode };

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
  const t = a.ctx.currentTime + (o.at ?? 0);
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
  const t = a.ctx.currentTime + at;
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
  const t = a.ctx.currentTime + at;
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

/**
 * A blow in a fight (D-181, D-203), in the order in which it is heard. `sum`: the first number stands there. `add`: something
 * comes to it, every time a step higher. What the boss does to it has sounds of its own: `slip`, his missed bid; `bounce`, his
 * stone; `bite`, the Bookworm in his life; `fury`. `times`: a × hammers it larger, and `climb`: the number runs up. `mark`: it has
 * passed 100, 1,000, … `wind`: it flies. Then it lands: `blow`, `crush` for a third of his life and more, `fall` for the last
 * of it; `hurt` on you, `ward` where something has protected you, `mend` where something heals.
 */
export const HIT_SOUNDS = ['sum', 'add', 'slip', 'bounce', 'bite', 'fury', 'times', 'climb', 'mark', 'wind', 'blow', 'crush', 'fall', 'hurt', 'ward', 'mend'] as const;
export type HitSound = (typeof HIT_SOUNDS)[number];
/** `pitch`: 2 is an octave higher. */
export function hitSound(name: HitSound, volume = 1, pitch = 1) {
  const a = audio();
  if (!a || getSoundSettings().muted) return;
  const g = a.ctx.createGain();
  g.gain.value = volume;
  g.connect(a.out);
  hitNotes({ ctx: a.ctx, out: g }, name, pitch);
}
/** The same into any audio graph (native/tools/sounds.mjs). */
export function hitNotes(a: A, name: HitSound, pitch = 1) {
  if (name === 'times') {
    // A hammer on an anvil; in D, as the music.
    snap(a, 0, 2600 * pitch, 0.035, 0.7);
    tone(a, { type: 'sine', f0: 146.83 * pitch, f1: 73.42 * pitch, dur: 0.14, vol: 0.2 });
    [1, 1.5, 2.76].forEach((k, i) => tone(a, { type: 'triangle', f0: 587.33 * k * pitch, dur: 0.3 / (1 + i * 0.7), vol: 0.09 / (1 + i), attack: 0.002 }));
  } else if (name === 'blow') {
    // A fist in a sack of flour, and something in there breaks.
    snap(a, 0, 420, 0.16, 1.5, 0.7);
    tone(a, { type: 'sine', f0: 165, f1: 38, dur: 0.32, vol: 0.34, attack: 0.002 });
    tone(a, { type: 'triangle', f0: 330, f1: 82, dur: 0.12, vol: 0.14, attack: 0.002 });
    [[0.012, 1900, 0.05, 0.8], [0.05, 3100, 0.035, 0.5], [0.1, 1400, 0.05, 0.4]].forEach(([at, f, dur, v]) => snap(a, at!, f!, dur!, v!));
  } else if (name === 'hurt') {
    snap(a, 0, 760, 0.07, 1);
    tone(a, { type: 'sine', f0: 210, f1: 62, dur: 0.2, vol: 0.24, attack: 0.002 });
    tone(a, { type: 'triangle', f0: 233, f1: 174, at: 0.02, dur: 0.16, vol: 0.07 });
  } else if (name === 'sum') {
    // It is put on the table: a soft drum, and an open fifth.
    tone(a, { type: 'sine', f0: 150, f1: 73.42, dur: 0.22, vol: 0.2, attack: 0.003 });
    snap(a, 0, 900, 0.05, 0.5);
    [293.66, 440].forEach((f0) => tone(a, { type: 'triangle', f0, dur: 0.32, vol: 0.05, attack: 0.012 }));
  } else if (name === 'add') {
    // A coin on a counter; the note says how far it has come.
    snap(a, 0, 3400, 0.022, 0.6, 2);
    [1, 2, 3.01].forEach((k, i) => tone(a, { type: 'triangle', f0: 587.33 * k * pitch, dur: 0.2 / (1 + i * 0.5), vol: 0.11 / (1 + 1.4 * i), attack: 0.002 }));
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
  } else if (name === 'climb') {
    // A counter that runs: six teeth, closer and higher.
    [0, 0.045, 0.085, 0.12, 0.15, 0.175].forEach((at, i) => { snap(a, at, 2600 + 380 * i, 0.016, 0.45, 2.6); tone(a, { type: 'triangle', f0: 587.33 * pitch * 2 ** (([0, 2, 4, 7, 9, 12] as const)[i]! / 12), at, dur: 0.06, vol: 0.045 + 0.006 * i, attack: 0.002 }); });
  } else if (name === 'mark') {
    // A new place in the number: a small fanfare of bells.
    [587.33, 880, 1174.66, 1480].forEach((f, i) => tone(a, { type: 'sine', f0: f * pitch, at: i * 0.035, dur: 0.6 - i * 0.07, vol: 0.05, attack: 0.003 }));
    [2349, 2960, 3520].forEach((f, i) => tone(a, { type: 'triangle', f0: Math.min(6000, f * pitch), at: 0.12 + i * 0.05, dur: 0.16, vol: 0.016 }));
  } else if (name === 'wind') {
    // It draws back, and flies: exactly as long as it hangs in the air and is on its way (HANG_MS + STRIKE_MS).
    air(a, 0, 240, 2600, 0.46, 0.6, 0.86, 0.9);
    tone(a, { type: 'triangle', f0: 146.83, f1: 587.33, dur: 0.44, vol: 0.05, attack: 0.2 });
  } else if (name === 'crush') {
    // Under the blow: the floor gives way, and stones fall for a while.
    tone(a, { type: 'sine', f0: 98, f1: 27, dur: 0.75, vol: 0.26, attack: 0.002 });
    snap(a, 0, 180, 0.5, 1.6, 0.5);
    [1, 1.41, 2.09, 2.83].forEach((k, i) => tone(a, { type: 'triangle', f0: 196 * k, dur: 0.6 / (1 + i * 0.4), vol: 0.05 / (1 + i * 0.7), attack: 0.002 }));
    [[0.14, 1300], [0.2, 2200], [0.27, 900], [0.35, 1700], [0.45, 1100], [0.57, 1500]].forEach(([at, f], i) => snap(a, at!, f!, 0.05, 0.6 - 0.08 * i));
  } else if (name === 'fall') {
    // The last of his life: it goes down, down, and lies.
    [587.33, 440, 349.23, 293.66, 220].forEach((f0, i) => tone(a, { type: 'triangle', f0, f1: f0 * 0.94, at: 0.1 + i * 0.075, dur: 0.16, vol: 0.075 }));
    tone(a, { type: 'sine', f0: 110, f1: 36, at: 0.5, dur: 0.4, vol: 0.3, attack: 0.003 });
    snap(a, 0.5, 300, 0.22, 1.4, 0.6);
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
