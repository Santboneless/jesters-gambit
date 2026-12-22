// A tiny chiptune synth (our own, in the spirit of ZzFX): every card rank has its own short "voice",
// played on top of the recorded card sound. Pure Web Audio oscillators and noise, no files.
import type { Card, Suit } from '@wizard/game-engine';
import { audio, duckMusic, getSoundSettings } from './audio.ts';

type A = { ctx: AudioContext; out: AudioNode };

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

let noiseBuf: AudioBuffer | null = null;
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

type NoiseOpts = { at?: number; dur: number; vol?: number; filter?: BiquadFilterType; f0: number; f1?: number; q?: number; attack?: number };

function noise(a: A, o: NoiseOpts) {
  const t = a.ctx.currentTime + (o.at ?? 0);
  const src = a.ctx.createBufferSource();
  src.buffer = noiseBuffer(a.ctx);
  src.loop = true;
  const f = a.ctx.createBiquadFilter();
  f.type = o.filter ?? 'bandpass';
  f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.f0, t);
  if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.2, t + (o.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(a.out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + o.dur + 0.05);
}

const semi = (f: number, n: number) => f * Math.pow(2, n / 12);

/** Each suit sings in its own key, so the same rank sounds a little different per colour. */
const SUIT_SHIFT: Record<Suit, number> = { hearts: 0, spades: -3, clubs: 2, diamonds: 5, white: 7, black: -5 };

/** Voices for ranks 1–13 (index = rank). `k` is the suit's pitch multiplier. */
const VOICES: Record<number, (a: A, k: number) => void> = {
  // 1 Gnome: two tiny squeaks
  1: (a, k) => {
    tone(a, { f0: 1400 * k, f1: 1900 * k, dur: 0.06, vol: 0.06 });
    tone(a, { f0: 1600 * k, f1: 2200 * k, at: 0.08, dur: 0.06, vol: 0.05 });
  },
  // 2 Goblin: a nasty little cackle
  2: (a, k) => {
    [0, 0.07, 0.14].forEach((at, i) => tone(a, { f0: (700 - i * 90) * k, f1: (520 - i * 80) * k, at, dur: 0.06, vol: 0.06, vibrato: [40, 60] }));
  },
  // 3 Peasant: a straw-soft thud and a shrug
  3: (a, k) => {
    tone(a, { type: 'triangle', f0: 260 * k, f1: 180 * k, dur: 0.16, vol: 0.09 });
    noise(a, { dur: 0.12, vol: 0.05, filter: 'lowpass', f0: 1800 });
  },
  // 4 Archer: bowstring twang + arrow whoosh
  4: (a, k) => {
    tone(a, { type: 'triangle', f0: 330 * k, f1: 300 * k, dur: 0.22, vol: 0.08, vibrato: [28, 12] });
    noise(a, { at: 0.03, dur: 0.22, vol: 0.09, filter: 'bandpass', f0: 5000, f1: 900, q: 2 });
  },
  // 5 Monk: a small temple bell
  5: (a, k) => {
    tone(a, { type: 'sine', f0: 880 * k, dur: 0.9, vol: 0.07, attack: 0.003 });
    tone(a, { type: 'sine', f0: 880 * 2.76 * k, dur: 0.4, vol: 0.025, attack: 0.003 });
  },
  // 6 Witch: a wobbly falling spell
  6: (a, k) => {
    tone(a, { type: 'sine', f0: 760 * k, f1: 300 * k, dur: 0.5, vol: 0.07, vibrato: [9, 40] });
    tone(a, { type: 'triangle', f0: 1520 * k, f1: 900 * k, at: 0.05, dur: 0.35, vol: 0.03, vibrato: [11, 70] });
  },
  // 7 Knight: steel clank
  7: (a, k) => {
    noise(a, { dur: 0.09, vol: 0.12, filter: 'highpass', f0: 3000 });
    tone(a, { f0: 660 * k, f1: 640 * k, dur: 0.18, vol: 0.05 });
    tone(a, { type: 'triangle', f0: 1870 * k, dur: 0.25, vol: 0.03 });
  },
  // 8 Crusader: a short heraldic call (perfect fourth up)
  8: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 392 * k, dur: 0.12, vol: 0.05 });
    tone(a, { type: 'sawtooth', f0: 523 * k, at: 0.11, dur: 0.3, vol: 0.06 });
    tone(a, { type: 'square', f0: 1046 * k, at: 0.11, dur: 0.25, vol: 0.02 });
  },
  // 9 Troll: low growl and a heavy stomp
  9: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 95 * k, f1: 70 * k, dur: 0.45, vol: 0.09, vibrato: [14, 8] });
    noise(a, { dur: 0.3, vol: 0.14, filter: 'lowpass', f0: 400, f1: 120 });
  },
  // 10 Necromancer: an eerie minor chord sinking into the grave
  10: (a, k) => {
    [0, 3, 7].forEach((n, i) =>
      tone(a, { type: 'sine', f0: semi(440 * k, n), f1: semi(440 * k, n - 5), at: i * 0.03, dur: 0.8, vol: 0.04, vibrato: [5, 6], attack: 0.08 }),
    );
    noise(a, { dur: 0.7, vol: 0.03, filter: 'bandpass', f0: 600, f1: 300, q: 4, attack: 0.2 });
  },
  // 11 Queen: a sparkling rising arpeggio
  11: (a, k) => {
    [0, 4, 7, 12].forEach((n, i) => tone(a, { type: 'triangle', f0: semi(784 * k, n), at: i * 0.05, dur: 0.3, vol: 0.05 }));
  },
  // 12 King: brass fanfare
  12: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 392 * k, dur: 0.1, vol: 0.05 });
    tone(a, { type: 'sawtooth', f0: 392 * k, at: 0.1, dur: 0.1, vol: 0.05 });
    tone(a, { type: 'sawtooth', f0: 523 * k, at: 0.2, dur: 0.45, vol: 0.06, vibrato: [6, 4] });
    tone(a, { type: 'square', f0: 659 * k, at: 0.2, dur: 0.45, vol: 0.025 });
  },
  // 13 Dragon: a roar with a fiery hiss
  13: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 140 * k, f1: 55 * k, dur: 0.8, vol: 0.12, vibrato: [22, 18], attack: 0.04 });
    tone(a, { type: 'square', f0: 70 * k, f1: 45 * k, dur: 0.7, vol: 0.06, attack: 0.04 });
    noise(a, { dur: 0.9, vol: 0.16, filter: 'bandpass', f0: 1800, f1: 300, q: 0.8, attack: 0.05 });
  },
};

/** Voices for the figures 14–30 (D-055), one motif each (≤ 0.8 s), in the same style and volume range. */
const HIGH_VOICES: Record<number, (a: A, k: number) => void> = {
  // 14 Griffin: an eagle's screech and a beat of wings
  14: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 1900 * k, f1: 1250 * k, dur: 0.32, vol: 0.05, vibrato: [30, 60], attack: 0.02 });
    noise(a, { at: 0.12, dur: 0.3, vol: 0.08, filter: 'bandpass', f0: 600, f1: 1400, q: 1.5, attack: 0.08 });
  },
  // 15 Golem: grinding stone and a heavy step
  15: (a, k) => {
    noise(a, { dur: 0.5, vol: 0.12, filter: 'lowpass', f0: 500, f1: 120, attack: 0.03 });
    tone(a, { type: 'square', f0: 85 * k, f1: 55 * k, dur: 0.35, vol: 0.07 });
    noise(a, { at: 0.05, dur: 0.08, vol: 0.06, filter: 'highpass', f0: 2500 });
  },
  // 16 Minotaur: a snort, then a bellow
  16: (a, k) => {
    noise(a, { dur: 0.12, vol: 0.1, filter: 'bandpass', f0: 900, q: 1.2 });
    tone(a, { type: 'sawtooth', f0: 150 * k, f1: 100 * k, at: 0.14, dur: 0.6, vol: 0.09, vibrato: [7, 6], attack: 0.06 });
    tone(a, { type: 'square', f0: 75 * k, f1: 50 * k, at: 0.14, dur: 0.55, vol: 0.04, attack: 0.06 });
  },
  // 17 Hydra: three hisses from three heads, each a little higher
  17: (a, k) => {
    [0, 0.13, 0.26].forEach((at, i) => {
      noise(a, { at, dur: 0.2, vol: 0.09, filter: 'bandpass', f0: (3000 + i * 1200) * k, q: 3 });
      tone(a, { type: 'triangle', f0: (420 + i * 140) * k, f1: (300 + i * 100) * k, at, dur: 0.16, vol: 0.04 });
    });
  },
  // 18 Basilisk: a long hiss, then stone setting with a crackle
  18: (a, k) => {
    noise(a, { dur: 0.45, vol: 0.1, filter: 'highpass', f0: 4500, attack: 0.04 });
    tone(a, { type: 'triangle', f0: 260 * k, f1: 110 * k, at: 0.2, dur: 0.45, vol: 0.06 });
    [0.42, 0.5, 0.57].forEach((at) => noise(a, { at, dur: 0.04, vol: 0.07, filter: 'highpass', f0: 2000 }));
  },
  // 19 Kraken: bubbles rising out of a deep swell
  19: (a, k) => {
    tone(a, { type: 'sine', f0: 70 * k, f1: 45 * k, dur: 0.7, vol: 0.09, attack: 0.08 });
    [0.05, 0.13, 0.2, 0.29, 0.36, 0.45].forEach((at, i) =>
      tone(a, { type: 'sine', f0: (260 + i * 45) * k, f1: (520 + i * 80) * k, at, dur: 0.07, vol: 0.05 }));
  },
  // 20 Phoenix: a whoosh of fire and a rising cry
  20: (a, k) => {
    noise(a, { dur: 0.6, vol: 0.13, filter: 'bandpass', f0: 350, f1: 2600, q: 0.8, attack: 0.08 });
    tone(a, { type: 'triangle', f0: 620 * k, f1: 1500 * k, at: 0.15, dur: 0.5, vol: 0.06, vibrato: [12, 25] });
  },
  // 21 Lich: an eerie choir in a minor key, slowly swelling
  21: (a, k) => {
    [0, 3, 7, 10].forEach((n, i) =>
      tone(a, { type: i % 2 ? 'triangle' : 'sine', f0: semi(330 * k, n), at: i * 0.04, dur: 0.66, vol: 0.035, vibrato: [4.5, 5], attack: 0.2 }));
    noise(a, { dur: 0.7, vol: 0.03, filter: 'bandpass', f0: 1200, f1: 500, q: 5, attack: 0.25 });
  },
  // 22 Giant: two thunderous footsteps
  22: (a, k) => {
    [0, 0.32].forEach((at, i) => {
      noise(a, { at, dur: 0.3, vol: 0.16 - i * 0.02, filter: 'lowpass', f0: 260, f1: 80 });
      tone(a, { type: 'square', f0: 62 * k, f1: 40 * k, at, dur: 0.28, vol: 0.08 });
    });
  },
  // 23 Unicorn: a magical chime running up the scale
  23: (a, k) => {
    [0, 4, 7, 12, 16, 19].forEach((n, i) => tone(a, { type: 'triangle', f0: semi(1046 * k, n), at: i * 0.05, dur: 0.3, vol: 0.04 }));
    tone(a, { type: 'sine', f0: 2093 * k, at: 0.3, dur: 0.5, vol: 0.04, attack: 0.003 });
  },
  // 24 Cyclops: the eye-beam: a falling zap over a low growl
  24: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 1200 * k, f1: 140 * k, dur: 0.35, vol: 0.06 });
    tone(a, { type: 'square', f0: 2400 * k, f1: 280 * k, dur: 0.3, vol: 0.02 });
    tone(a, { type: 'sawtooth', f0: 90 * k, f1: 75 * k, at: 0.2, dur: 0.45, vol: 0.06, vibrato: [16, 6] });
  },
  // 25 Sphinx: a riddle in an old scale, over shifting sand
  25: (a, k) => {
    [0, 1, 4, 1].forEach((n, i) => tone(a, { type: 'sine', f0: semi(392 * k, n), at: i * 0.15, dur: 0.22, vol: 0.06, vibrato: [6, 5] }));
    noise(a, { dur: 0.65, vol: 0.04, filter: 'highpass', f0: 5000, attack: 0.1 });
  },
  // 26 Siren: a short, haunting song
  26: (a, k) => {
    [0, 7, 5, 12].forEach((n, i) =>
      tone(a, { type: 'sine', f0: semi(587 * k, n), at: i * 0.17, dur: i === 3 ? 0.28 : 0.22, vol: 0.06, vibrato: [5.5, 7], attack: 0.04 }));
  },
  // 27 Archmage: a rising arcane run and a shimmering chord
  27: (a, k) => {
    [0, 2, 4, 7, 9, 12, 14, 16].forEach((n, i) => tone(a, { type: 'square', f0: semi(440 * k, n), at: i * 0.035, dur: 0.12, vol: 0.03 }));
    [0, 4, 7, 11].forEach((n) => tone(a, { type: 'sine', f0: semi(880 * k, n), at: 0.3, dur: 0.5, vol: 0.03, vibrato: [7, 5], attack: 0.03 }));
  },
  // 28 Angel: a bright "aah" chord and a bell
  28: (a, k) => {
    [0, 4, 7, 12].forEach((n) => tone(a, { type: 'triangle', f0: semi(523 * k, n), dur: 0.75, vol: 0.03, vibrato: [5, 4], attack: 0.12 }));
    tone(a, { type: 'sine', f0: 1568 * k, at: 0.1, dur: 0.6, vol: 0.05, attack: 0.003 });
  },
  // 29 Demon: a growl and a low laugh
  29: (a, k) => {
    tone(a, { type: 'sawtooth', f0: 85 * k, f1: 65 * k, dur: 0.4, vol: 0.09, vibrato: [24, 10] });
    noise(a, { dur: 0.35, vol: 0.08, filter: 'lowpass', f0: 600, f1: 200 });
    [0.38, 0.5, 0.62].forEach((at, i) => tone(a, { type: 'square', f0: (160 - i * 18) * k, f1: (130 - i * 15) * k, at, dur: 0.09, vol: 0.05 }));
  },
  // 30 Titan: a lightning crack and rolling thunder
  30: (a, k) => {
    noise(a, { dur: 0.1, vol: 0.2, filter: 'highpass', f0: 2800 });
    tone(a, { type: 'sawtooth', f0: 1600 * k, f1: 200 * k, dur: 0.12, vol: 0.04 });
    noise(a, { at: 0.06, dur: 0.72, vol: 0.18, filter: 'lowpass', f0: 800, f1: 90, attack: 0.03 });
    tone(a, { type: 'sawtooth', f0: 62 * k, f1: 42 * k, at: 0.06, dur: 0.7, vol: 0.06, vibrato: [8, 6] });
  },
};

/** The Wizard: a thunderclap, a rising spell, a shimmering chord and falling sparkles. */
function wizardVoice(a: A) {
  // thunder: a sharp crack, then a long low rumble
  noise(a, { dur: 0.12, vol: 0.22, filter: 'highpass', f0: 2500 });
  noise(a, { at: 0.03, dur: 1.4, vol: 0.2, filter: 'lowpass', f0: 900, f1: 90, attack: 0.02 });
  tone(a, { type: 'sawtooth', f0: 70, f1: 40, at: 0.03, dur: 1.0, vol: 0.06, vibrato: [7, 6] });
  // the spell: a fast rising arpeggio over two octaves
  [0, 4, 7, 11, 12, 16, 19, 23, 24].forEach((n, i) => tone(a, { type: 'square', f0: semi(392, n), at: 0.12 + i * 0.04, dur: 0.18, vol: 0.035 }));
  // the magic lands: a shimmering major-seventh chord
  [0, 4, 7, 11].forEach((n, i) =>
    tone(a, { type: i % 2 ? 'triangle' : 'sine', f0: semi(523, n), at: 0.5, dur: 1.3, vol: 0.035, vibrato: [6 + i, 5], attack: 0.03 }),
  );
  // sparkles
  for (let i = 0; i < 7; i++) tone(a, { type: 'sine', f0: semi(1568, [0, 4, 7, 12, 16, 19, 24][i]!), at: 0.55 + i * 0.07, dur: 0.25, vol: 0.025 });
}

/** The Jester: a slide whistle up and down, jingling bells, a "wah-wah" and a honk. */
function jesterVoice(a: A) {
  tone(a, { type: 'sine', f0: 400, f1: 1400, dur: 0.22, vol: 0.07, curve: 'lin' });
  tone(a, { type: 'sine', f0: 1400, f1: 300, at: 0.22, dur: 0.3, vol: 0.07, curve: 'lin' });
  // bells on the hat
  for (let i = 0; i < 8; i++) {
    tone(a, { type: 'triangle', f0: semi(2093, [0, 7, 4, 12, 7, 16, 12, 19][i]!), at: 0.1 + i * 0.06, dur: 0.12, vol: 0.03 });
    noise(a, { at: 0.1 + i * 0.06, dur: 0.05, vol: 0.03, filter: 'highpass', f0: 7000 });
  }
  // wah-wah-wah-waaah
  [0, -1, -2].forEach((n, i) => tone(a, { type: 'sawtooth', f0: semi(330, n), at: 0.6 + i * 0.18, dur: 0.16, vol: 0.04, vibrato: [10, 6] }));
  tone(a, { type: 'sawtooth', f0: semi(330, -3), f1: semi(330, -5), at: 1.14, dur: 0.5, vol: 0.045, vibrato: [7, 9] });
  // honk
  tone(a, { type: 'square', f0: 220, at: 0.52, dur: 0.07, vol: 0.05 });
  tone(a, { type: 'square', f0: 330, at: 0.52, dur: 0.07, vol: 0.03 });
}

/** The card's own little sound. */
export function cardVoice(card: Card) {
  const a = audio();
  if (!a || getSoundSettings().muted) return;
  if (card.kind === 'wizard') {
    duckMusic(0.25, 1.9);
    return wizardVoice(a);
  }
  if (card.kind === 'jester') {
    duckMusic(0.3, 1.8);
    return jesterVoice(a);
  }
  const k = Math.pow(2, SUIT_SHIFT[card.suit] / 12);
  (card.rank > 13 ? HIGH_VOICES : VOICES)[card.rank]?.(a, k);
}

/** Score sounds: rising coins for points, a sad falling slide for a missed bid. */
export function scoreTone(gain: boolean) {
  const a = audio();
  if (!a || getSoundSettings().muted) return;
  if (gain) [0, 4, 7, 12].forEach((n, i) => tone(a, { type: 'square', f0: semi(988, n), at: 0.25 + i * 0.07, dur: 0.12, vol: 0.03 }));
  else {
    tone(a, { type: 'square', f0: 392, f1: 196, at: 0.25, dur: 0.5, vol: 0.04, vibrato: [8, 10] });
  }
}
