// Two small chiptune jingles for the score, made with Web Audio. The cards' own sounds are in cardsounds.ts.
import { audio, getSoundSettings } from './audio.ts';

type A = { ctx: BaseAudioContext; out: AudioNode };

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

function tone(a: A, o: ToneOpts) {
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
function snap(a: A, at: number, freq: number, dur: number, vol: number, q = 1.4) {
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

/** A blow in a fight (D-181): a × hammers it larger, it lands on the boss, or on you. */
export const HIT_SOUNDS = ['times', 'blow', 'hurt'] as const;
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
  } else {
    snap(a, 0, 760, 0.07, 1);
    tone(a, { type: 'sine', f0: 210, f1: 62, dur: 0.2, vol: 0.24, attack: 0.002 });
    tone(a, { type: 'triangle', f0: 233, f1: 174, at: 0.02, dur: 0.16, vol: 0.07 });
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
