// What a character's move sounds like (D-067). Like its effects (cardfx.ts) every sound is a small score on the
// clock of the show: it starts with the move and its blow falls on the move's `hit`, so if a move is retimed in
// moves.ts the sound follows. All of it is made on the spot with Web Audio, no files. Notes are tuned to the music
// (D minor): each suit has its own chord out of that key.
import type { Card, Suit } from '@wizard/game-engine';
import { artKey } from '../art/cardart.ts';
import { moveOf } from '../art/moves.ts';
import { audio, duckMusic, getSoundSettings } from './audio.ts';
import { rectOf } from '../rect.ts';

type Curve = readonly number[];
type Vowel = 'a' | 'o' | 'e' | 'i' | 'u';
/** Where a mouth resonates for each vowel, in Hz. */
const MOUTH: Record<Vowel, readonly [number, number, number]> = {
  a: [800, 1250, 2700], o: [460, 850, 2500], e: [520, 1850, 2600], i: [310, 2300, 3100], u: [330, 780, 2300],
};
/** Major and minor chords that fit the music, one per suit: semitones from D. */
const MAJOR: Record<Suit, number> = { hearts: 3, spades: -4, clubs: -2, diamonds: 3, white: -2, black: -4 };
const MINOR: Record<Suit, number> = { hearts: 0, spades: -5, clubs: 0, diamonds: 5, white: 5, black: -5 };
export const D4 = 293.66;
export const semi = (f: number, n: number) => f * 2 ** (n / 12);
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---- raw material: noise, crackle and a room, made once ------------------------------------------------
type Stock = { white: AudioBuffer; crackle: AudioBuffer; room: AudioBuffer; warm: Float32Array<ArrayBuffer> };
const stocks = new WeakMap<BaseAudioContext, Stock>();
function stock(ctx: BaseAudioContext): Stock {
  let s = stocks.get(ctx);
  if (s) return s;
  const sr = ctx.sampleRate;
  const buffer = (sec: number, ch: number, fill: (d: Float32Array, c: number) => void) => {
    const b = ctx.createBuffer(ch, Math.round(sec * sr), sr);
    for (let c = 0; c < ch; c++) fill(b.getChannelData(c), c);
    return b;
  };
  const warm = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) warm[i] = Math.tanh((i / 512 - 1) * 2.6);
  s = {
    warm,
    white: buffer(2, 1, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }),
    // Single snaps of all sizes: burning wood, falling grit.
    crackle: buffer(2, 1, (d) => {
      for (let n = 0; n < 130; n++) {
        const at = Math.floor(Math.random() * (d.length - 900));
        const size = Math.random() ** 3;
        const len = 60 + Math.random() * 700;
        for (let i = 0; i < len; i++) d[at + i]! += (Math.random() * 2 - 1) * size * Math.exp((-6 * i) / len);
      }
    }),
    room: buffer(1.3, 2, (d) => { for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-5.2 * i) / d.length) * Math.min(1, i / 300); }),
  };
  stocks.set(ctx, s);
  return s;
}

type NoiseOpts = { f: Curve; q?: number; kind?: BiquadFilterType; vol: number; env?: Curve; from?: 'white' | 'crackle'; pan?: number; wet?: number };
type ToneOpts = { type?: OscillatorType; vol: number; env?: Curve; vib?: readonly [rate: number, cents: number]; pan?: number; wet?: number; low?: Curve };
type VoiceOpts = { vol: number; mouth?: readonly Vowel[]; size?: number; rough?: number; rate?: number; breath?: number; env?: Curve; vib?: readonly [number, number]; wet?: number; pan?: number };

/** Struck and fading. */
export const FADE: Curve = [1, 0.42, 0.17, 0.06, 0];
/** Swelling up to its end, or in and out. */
export const RISE: Curve = [0, 0.08, 0.25, 0.55, 1, 0];
export const SWELL: Curve = [0, 0.7, 1, 0.8, 0.45, 0];

/** The toolbox a sound is written with. Times in ms of the show, frequencies in Hz. */
export class Snd {
  readonly ms: number;
  readonly hit: number;
  /** Roots of a major and a minor chord that fit the music, around 260–390 Hz. */
  readonly maj: number;
  readonly min: number;
  private readonly t0: number;
  private readonly ctx: BaseAudioContext;
  private readonly dry: GainNode;
  private readonly room: GainNode;
  /** `move`: the clock it goes by, if that is not the card's own show (an emote). */
  constructor(ctx: BaseAudioContext, out: AudioNode, card: Card, start: number, volume: number, pan: number, move: { ms: number; hit: number } = moveOf(card)) {
    this.ctx = ctx;
    this.ms = move.ms;
    this.hit = move.ms * move.hit;
    this.t0 = start;
    const suit = card.kind === 'number' ? card.suit : 'hearts';
    this.maj = semi(D4, MAJOR[suit]);
    this.min = semi(D4, MINOR[suit]);
    this.dry = ctx.createGain();
    this.dry.gain.value = volume;
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    this.dry.connect(side).connect(out);
    this.room = ctx.createGain();
    const hall = ctx.createConvolver();
    hall.buffer = stock(ctx).room;
    this.room.connect(hall).connect(this.dry);
  }
  /** Fades everything out: the card was taken away before its show was over. */
  stop() {
    this.dry.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
  }
  /** Time of the show as a share (0..1), as in moves.ts. */
  f(share: number) { return share * this.ms; }

  private time(at: number) { return Math.max(this.ctx.currentTime, this.t0 + at / 1000); }
  private curve(p: AudioParam, c: Curve, t: number, dur: number, by = 1) {
    p.setValueAtTime(c[0]! * by, t);
    for (let i = 1; i < c.length; i++) p.linearRampToValueAtTime(c[i]! * by, t + (dur * i) / (c.length - 1));
  }
  /** Volume over time, then to the room and out. */
  private amp(t: number, dur: number, vol: number, env: Curve, wet: number, pan = 0): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    // The first few ms are always a ramp: no clicks.
    const lead = Math.min(0.004, dur / 4);
    g.gain.linearRampToValueAtTime(env[0]! * vol, t + lead);
    for (let i = 1; i < env.length; i++) g.gain.linearRampToValueAtTime(env[i]! * vol, t + lead + ((dur - lead) * i) / (env.length - 1));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
    let last: AudioNode = g;
    if (pan) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      last = g.connect(p);
    }
    last.connect(this.dry);
    if (wet) {
      const w = this.ctx.createGain();
      w.gain.value = wet;
      last.connect(w).connect(this.room);
    }
    return g;
  }
  private osc(type: OscillatorType, freq: Curve, t: number, dur: number, by = 1): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    this.curve(o.frequency, freq, t, dur, by);
    o.start(t);
    o.stop(t + dur + 0.03);
    return o;
  }

  // ---- basics
  tone(at: number, dur: number, freq: number | Curve, o: ToneOpts) {
    const t = this.time(at);
    const d = dur / 1000;
    const osc = this.osc(o.type ?? 'sine', typeof freq === 'number' ? [freq, freq] : freq, t, d);
    if (o.vib) {
      const depth = this.ctx.createGain();
      depth.gain.value = o.vib[1];
      this.osc('sine', [o.vib[0], o.vib[0]], t, d).connect(depth).connect(osc.detune);
    }
    const g = this.amp(t, d, o.vol, o.env ?? FADE, o.wet ?? 0.12, o.pan);
    if (o.low) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      this.curve(f.frequency, o.low, t, d);
      osc.connect(f).connect(g);
    } else osc.connect(g);
  }
  noise(at: number, dur: number, o: NoiseOpts) {
    const t = this.time(at);
    const d = dur / 1000;
    const src = this.ctx.createBufferSource();
    src.buffer = stock(this.ctx)[o.from ?? 'white'];
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = o.kind ?? 'bandpass';
    f.Q.value = o.q ?? 1;
    this.curve(f.frequency, o.f.length > 1 ? o.f : [o.f[0]!, o.f[0]!], t, d);
    src.connect(f).connect(this.amp(t, d, o.vol, o.env ?? FADE, o.wet ?? 0.1, o.pan));
    src.start(t, Math.random() * 1.5);
    src.stop(t + d + 0.03);
  }
  /**
   * A throat: a buzzing note through a mouth that moves from vowel to vowel. `size` > 1 is a bigger head (deeper),
   * `rough` makes it growl, `breath` adds air.
   */
  voice(at: number, dur: number, pitch: Curve, o: VoiceOpts) {
    const t = this.time(at);
    const d = dur / 1000;
    const { ctx } = this;
    const size = o.size ?? 1;
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    const main = this.osc('sawtooth', pitch, t, d);
    const under = this.osc('square', pitch, t, d, 0.503);
    const uG = ctx.createGain();
    uG.gain.value = o.rough ? 0.5 : 0.12;
    main.connect(mix);
    under.connect(uG).connect(mix);
    if (o.vib) {
      const depth = ctx.createGain();
      depth.gain.value = o.vib[1];
      const l = this.osc('sine', [o.vib[0], o.vib[0]], t, d);
      l.connect(depth);
      depth.connect(main.detune);
      depth.connect(under.detune);
    }
    let body: AudioNode = mix;
    if (o.rough) {
      // Loose vocal cords: the note flutters, unevenly.
      const flutter = ctx.createGain();
      flutter.gain.value = 1 - o.rough / 2;
      for (const [r, w] of [[1, 0.5], [1.37, 0.3]] as const) {
        const dep = ctx.createGain();
        dep.gain.value = o.rough * w;
        this.osc('sawtooth', [(o.rate ?? 38) * r * 1.1, (o.rate ?? 38) * r * 0.85], t, d).connect(dep).connect(flutter.gain);
      }
      const warm = ctx.createWaveShaper();
      warm.curve = stock(ctx).warm;
      body = mix.connect(flutter).connect(warm);
    }
    if (o.breath) {
      const air = ctx.createBufferSource();
      air.buffer = stock(ctx).white;
      air.loop = true;
      const aG = ctx.createGain();
      aG.gain.value = o.breath;
      air.connect(aG);
      air.start(t, Math.random());
      air.stop(t + d + 0.03);
      const sum = ctx.createGain();
      body.connect(sum);
      aG.connect(sum);
      body = sum;
    }
    const g = this.amp(t, d, o.vol, o.env ?? [0, 1, 0.9, 0.75, 0.4, 0], o.wet ?? 0.16, o.pan);
    const mouth = o.mouth ?? ['a', 'a'];
    [1, 0.7, 0.32].forEach((level, i) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 3.2 + i * 1.6;
      this.curve(f.frequency, (mouth.length > 1 ? mouth : [mouth[0]!, mouth[0]!]).map((v) => MOUTH[v][i]! / size), t, d);
      const l = ctx.createGain();
      l.gain.value = level * 1.7;
      body.connect(f).connect(l).connect(g);
    });
    const chest = ctx.createBiquadFilter();
    chest.type = 'lowpass';
    chest.frequency.value = 420 / size;
    const cG = ctx.createGain();
    cG.gain.value = 0.55;
    body.connect(chest).connect(cG).connect(g);
  }

  // ---- things
  /** Air pushed aside; loudest and brightest just before its end. */
  whoosh(at: number, dur: number, vol: number, hz = 900, pan = 0) {
    this.noise(at, dur, { f: [hz * 0.35, hz * 0.7, hz * 1.7, hz * 0.8], q: 1.3, vol, env: [0, 0.25, 1, 0.35, 0], pan });
    this.noise(at + dur * 0.25, dur * 0.7, { f: [hz * 2, hz * 5, hz * 2.4], q: 0.9, vol: vol * 0.35, env: [0, 1, 0.3, 0], pan });
  }
  /** Something heavy lands. `size` about 0.5–2. Most of it is in the middle, where small speakers can play it. */
  thud(at: number, size: number, vol = 0.5) {
    const d = 170 + 210 * size;
    const deep = size ** 0.4;
    this.tone(at, d, [170 / deep, 72 / deep, 50 / deep, 42], { vol: vol * 0.62, env: [1, 0.7, 0.35, 0.1, 0], wet: 0.05 });
    this.tone(at, d * 0.55, [420 / deep, 190 / deep, 130 / deep], { type: 'triangle', vol: vol * 0.8, wet: 0.08 });
    this.noise(at, d * 0.8, { f: [1500 / deep, 520 / deep, 300 / deep], q: 0.5, vol: vol * 1.15, env: [1, 0.5, 0.22, 0.08, 0], wet: 0.25 });
    this.noise(at, 26, { kind: 'highpass', f: [1800], vol: vol * 0.55 });
  }
  /** Stones and grit that fall after a blow. */
  debris(at: number, dur: number, vol: number, hz = 1500) {
    this.noise(at, dur, { from: 'crackle', f: [hz * 1.5, hz, hz * 0.6], q: 0.7, vol: vol * 2.4, env: [0.6, 1, 0.6, 0.3, 0], wet: 0.2 });
    for (let i = 0; i < 7; i++) this.knock(at + dur * (0.12 + 0.12 * i) + rnd(-20, 20), rnd(260, 620), vol * (0.6 - 0.06 * i), rnd(-0.5, 0.5));
  }
  /** A short dry knock: stone, bone, wood, hoof. */
  knock(at: number, hz: number, vol: number, pan = 0) {
    this.tone(at, 70, [hz * 1.25, hz, hz * 0.94], { type: 'triangle', vol, env: [1, 0.3, 0.08, 0], pan });
    this.noise(at, 30, { f: [hz * 3.4], q: 1.5, vol: vol * 0.9, pan });
  }
  /** Struck metal: partials that don't fit together. */
  metal(at: number, hz: number, dur: number, vol: number, pan = 0) {
    for (const [r, l, len] of [[1, 1, 1], [1.52, 0.6, 0.8], [2.33, 0.7, 0.62], [3.61, 0.45, 0.42], [5.13, 0.32, 0.28]] as const) this.tone(at, dur * len, hz * r, { vol: vol * l * 0.55, wet: 0.25, pan });
    this.noise(at, 45, { kind: 'highpass', f: [3600], vol: vol * 0.8, pan });
  }
  bell(at: number, hz: number, dur: number, vol: number) {
    for (const [r, l, len] of [[0.5, 0.5, 1], [1, 1, 0.9], [1.19, 0.4, 0.7], [2, 0.5, 0.6], [2.74, 0.32, 0.4], [4.07, 0.16, 0.25]] as const) this.tone(at, dur * len, hz * r, { vol: vol * l * 0.6, wet: 0.3 });
  }
  coin(at: number, vol: number, pan = 0, hz = rnd(2300, 3400)) {
    this.tone(at, 200, hz, { type: 'triangle', vol, pan });
    this.tone(at, 130, hz * 1.49, { vol: vol * 0.7, pan });
  }
  /** Notes run up (or down) a chord. */
  run(at: number, step: number, root: number, notes: readonly number[], o: { vol: number; type?: OscillatorType; len?: number; wet?: number }) {
    notes.forEach((n, i) => this.tone(at + i * step, o.len ?? 260, semi(root, n), { type: o.type ?? 'triangle', vol: o.vol, wet: o.wet ?? 0.3, pan: ((i % 3) - 1) * 0.35 }));
  }
  /** Glitter: high notes out of the chord, at random. */
  glitter(at: number, dur: number, n: number, root: number, vol: number, notes: readonly number[] = [0, 4, 7, 12]) {
    for (let i = 0; i < n; i++) this.tone(at + (dur * (i + rnd(0, 0.8))) / n, 240, semi(root * 8, notes[Math.floor(rnd(0, notes.length))]!), { vol: vol * rnd(0.5, 1), wet: 0.5, pan: rnd(-0.6, 0.6) });
  }
  /** Fire: a low blowing with snapping in it. */
  fire(at: number, dur: number, vol: number, env: Curve = [0.3, 1, 0.9, 0.8, 0.5, 0]) {
    this.noise(at, dur, { kind: 'lowpass', f: [300, 900, 700, 800, 300], vol: vol * 1.1, env });
    this.noise(at, dur, { f: [900, 2100, 1500, 1900, 800], q: 0.6, vol: vol * 0.5, env });
    this.noise(at, dur, { from: 'crackle', kind: 'highpass', f: [1300], vol: vol * 1.7, env });
  }
  splash(at: number, size: number, vol: number, pan = 0) {
    const d = 260 + 260 * size;
    this.noise(at, d, { f: [700, 2600, 1700, 900], q: 0.6, vol, env: [0.5, 1, 0.5, 0.2, 0], pan, wet: 0.2 });
    this.noise(at, d * 0.6, { kind: 'lowpass', f: [700, 240], vol: vol * 0.9, pan });
    this.bubbles(at + d * 0.35, d * 0.8, Math.round(4 + 4 * size), vol * 0.32, pan);
  }
  bubbles(at: number, dur: number, n: number, vol: number, pan = 0) {
    for (let i = 0; i < n; i++) {
      const hz = rnd(260, 760);
      this.tone(at + (dur * (i + rnd(0, 0.9))) / n, rnd(45, 90), [hz, hz * 1.9], { vol: vol * rnd(0.5, 1), env: [0.6, 1, 0], pan: pan + rnd(-0.3, 0.3) });
    }
  }
  /** One beat of big wings: down (loud) and back (soft). */
  flap(at: number, vol: number, hz = 420) {
    this.noise(at - 90, 230, { kind: 'lowpass', f: [hz * 0.6, hz * 2, hz], vol: vol * 1.3, env: [0, 0.4, 1, 0.3, 0] });
    this.noise(at - 40, 110, { f: [hz * 3, hz * 5, hz * 3], q: 0.8, vol: vol * 0.4, env: [0, 1, 0] });
  }
  zap(at: number, dur: number, vol: number, pan = 0) {
    const hz = rnd(90, 150);
    this.noise(at, dur, { kind: 'highpass', f: [2600, 1800], vol: vol * 0.7, env: [1, 0.2, 0.8, 0.1, 0.5, 0], pan });
    this.tone(at, dur, [hz * 9, hz * 3, hz * 7, hz * 2], { type: 'sawtooth', vol: vol * 0.32, env: [1, 0.3, 0.8, 0.2, 0], pan });
    this.tone(at, dur, hz, { type: 'square', vol: vol * 0.25, env: [1, 0.6, 0.7, 0], pan });
  }
  thunder(at: number, big: number, vol: number, pan = 0) {
    this.noise(at, 70, { kind: 'highpass', f: [1400], vol: vol * 1.1, env: [1, 0.5, 0.7, 0], pan });
    this.noise(at + 12, 260, { f: [2600, 700, 350], q: 0.5, vol, env: [1, 0.4, 0.5, 0.2, 0], pan, wet: 0.3 });
    this.noise(at + 20, 1000 * big, { kind: 'lowpass', f: [650, 260, 200, 110], vol: vol * 1.3, env: [1, 0.55, 0.75, 0.35, 0.3, 0], wet: 0.3 });
  }
  /** Many voices on a chord. */
  choir(at: number, dur: number, root: number, notes: readonly number[], vol: number, o: { mouth?: readonly Vowel[]; env?: Curve } = {}) {
    notes.forEach((n, i) => { for (const c of [-9, 8]) this.voice(at, dur, [semi(root, n + c / 100), semi(root, n + c / 100)], { vol: vol * 0.5, mouth: o.mouth ?? ['o', 'a'], env: o.env ?? [0, 0.7, 1, 0.9, 0.5, 0], vib: [4.6 + i * 0.4, 16], breath: 0.04, wet: 0.45, pan: c < 0 ? -0.4 : 0.4 }); });
  }
  brass(at: number, dur: number, root: number, notes: readonly number[], vol: number) {
    for (const n of notes) for (const c of [-0.06, 0.06]) this.tone(at, dur, semi(root, n + c), { type: 'sawtooth', vol: vol * 0.4, env: [0.5, 1, 0.8, 0.75, 0.6, 0], low: [700, 3000, 1900, 1500, 900], vib: [5.5, 7], wet: 0.25, pan: c * 5 });
  }
  /** Ha ha ha: one short voice per time given; falls a little with each. */
  laugh(times: readonly number[], pitch: number, len: number, o: VoiceOpts & { drop?: number }) {
    times.forEach((at, i) => {
      const p = pitch * (o.drop ?? 0.94) ** i;
      this.voice(at, len, [p * 1.12, p * 1.2, p * 0.86], { breath: 0.18, env: [0.2, 1, 0.7, 0.2, 0], ...o });
    });
  }
  /** Wood or a rope under strain: slow little snaps that speed up. */
  creak(at: number, dur: number, hz: number, vol: number) {
    const n = Math.round(dur / 17);
    for (let i = 0; i < n; i++) this.noise(at + dur * (i / n) ** 0.8, 15, { f: [hz * (1 + (0.5 * i) / n)], q: 7, vol: vol * (0.5 + (0.5 * i) / n) * rnd(0.6, 1) });
  }
}

/** Evenly spread times between two shares of the show. */
export const beats = (s: Snd, a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => s.f(a + ((b - a) * i) / n));

// ---- one score per character, beat for beat with moves.ts and cardfx.ts --------------------------------------
export const SCORES: Record<string, (s: Snd) => void> = {
  // Gnome: hop, hop, the hat slides up and pops off, tee-hee, and back on
  1: (s) => {
    s.tone(s.f(0.18), s.hit - s.f(0.18), [420, 560, 1150], { vol: 0.16, env: [0.2, 0.7, 1, 0] });
    s.tone(s.hit, 90, [340, 1300], { vol: 0.42, env: [1, 0.5, 0] });
    s.noise(s.hit, 60, { f: [1700], vol: 0.3 });
    s.glitter(s.hit + 30, 420, 9, s.maj, 0.075);
    s.laugh([s.f(0.44), s.f(0.52), s.f(0.6), s.f(0.68)], 620, 88, { vol: 0.34, size: 0.68, mouth: ['e', 'i'], drop: 1.03 });
    for (const t of beats(s, 0.1, 0.8, 5)) s.coin(t, 0.028, -0.4, 1900); // the lantern swings
    s.tone(s.f(0.72), s.f(0.12), [900, 420], { vol: 0.08, env: [0.4, 1, 0] });
    s.thud(s.f(0.84), 0.4, 0.22);
  },
  // Goblin: flick, the coin turns in the air, caught, a shower of gold and a dirty laugh
  2: (s) => {
    s.noise(s.f(0.215), 25, { f: [2600], vol: 0.35 });
    s.coin(s.f(0.22), 0.28, 0.3, 2500);
    // It flashes (and rings) with every half turn: higher as it climbs, lower as it falls.
    for (let i = 1; i < 10; i++) s.tone(s.f(0.22 + 0.04 * i), 60, 1900 + 900 * Math.sin((i / 10) * Math.PI), { type: 'triangle', vol: 0.045 + 0.02 * (i % 2), pan: 0.3 });
    s.noise(s.hit, 55, { f: [1300, 700], vol: 0.6 });
    s.thud(s.hit, 0.35, 0.22);
    for (let i = 0; i < 16; i++) s.coin(s.hit + 20 + i * rnd(30, 38), 0.1 * (1 - i / 26), rnd(-0.6, 0.6));
    s.laugh(beats(s, 0.655, 0.89, 5), 330, 68, { vol: 0.5, size: 0.82, rough: 0.55, rate: 62, mouth: ['e', 'a'], drop: 0.95 });
  },
  // Peasant: hey! hey! with the fork going up each time
  3: (s) => {
    for (const [at, v] of [[0.33, 1], [0.57, 0.8]] as const) {
      for (const p of [172, 215, 236]) s.voice(s.f(at), 250, [p, p * 1.22, p * 1.12, p * 0.8], { vol: 0.27 * v, mouth: ['e', 'a', 'i'], rough: 0.25, rate: 50, breath: 0.2, env: [0.3, 1, 0.9, 0.3, 0], pan: (p - 200) / 90 });
      s.whoosh(s.f(at) - 60, 150, 0.2 * v, 1100, 0.2);
      s.knock(s.f(at + 0.07), 330, 0.4 * v, 0.2);
      s.metal(s.f(at + 0.07), 1250, 260, 0.1 * v, 0.3);
    }
    s.thud(s.hit, 0.6, 0.3);
    s.noise(s.hit, s.f(0.42), { from: 'crackle', kind: 'highpass', f: [3200], vol: 0.4, env: [1, 0.6, 0.4, 0.3, 0] }); // straw
  },
  // Archer: the bow creaks, he holds his breath, lets go; the arrow flies off to the right and hits something
  4: (s) => {
    s.creak(s.f(0.19), s.f(0.19), 950, 0.8);
    s.tone(s.f(0.19), s.f(0.26), [120, 150, 190, 190], { type: 'triangle', vol: 0.07, env: RISE });
    s.tone(s.hit, 380, [196, 186, 184], { type: 'sawtooth', vol: 0.3, vib: [34, 60], low: [3200, 1000, 500], wet: 0.2 });
    s.tone(s.hit, 160, [392, 372], { type: 'triangle', vol: 0.3 });
    s.noise(s.hit, 30, { f: [2300], vol: 0.6 });
    s.noise(s.hit + 8, 300, { f: [5200, 3600, 1500], q: 1.6, vol: 0.55, env: [0.7, 1, 0.4, 0], pan: 0.6 });
    s.knock(s.hit + 330, 210, 0.42, 0.75);
    s.tone(s.hit + 335, 260, [120, 112], { type: 'sawtooth', vol: 0.12, vib: [26, 90], low: [1300, 500], pan: 0.75 });
  },
  // Monk: pages turn, a temple bell, and voices from above
  5: (s) => {
    for (const [at, v] of [[0.27, 0.35], [0.32, 0.45], [0.37, 0.5]] as const) s.noise(s.f(at), 95, { f: [2200, 4200, 2600], q: 0.8, vol: v, env: [0.1, 1, 0.3, 0] });
    s.bell(s.hit, s.maj * 2, 1300, 0.34);
    s.choir(s.hit - 40, s.f(0.5), s.maj, [0, 7, 12, 16], 0.17);
    s.glitter(s.hit + 80, s.f(0.38), 9, s.maj, 0.05);
  },
  // Witch: the pot bubbles, boils over, and she cackles in three goes
  6: (s) => {
    s.bubbles(60, s.f(0.42), 16, 0.17, -0.3);
    for (const t of beats(s, 0.08, 0.44, 4)) s.knock(t, 190, 0.13, -0.3); // the ladle
    s.whoosh(s.hit - 90, 260, 0.45, 700, -0.3);
    s.splash(s.hit, 0.9, 0.62, -0.3);
    s.thud(s.hit, 0.6, 0.36);
    s.run(s.hit, 42, s.min * 2, [0, 3, 6, 9, 12, 15], { type: 'sine', vol: 0.09 });
    s.bubbles(s.hit + 120, s.f(0.34), 13, 0.18, -0.2);
    const cackle = (at: number, n: number, p: number) => s.laugh(Array.from({ length: n }, (_, i) => s.f(at) + i * 66), p, 60, { vol: 0.42, size: 0.88, rough: 0.3, rate: 75, mouth: ['e', 'a'], drop: 1.05 });
    cackle(0.42, 3, 390); cackle(0.6, 3, 450); cackle(0.755, 3, 510);
  },
  // Knight: the horse rears and neighs, hooves, then lance on shield
  7: (s) => {
    s.voice(s.f(0.08), s.f(0.27), [620, 980, 860, 720, 480], { vol: 0.36, mouth: ['i', 'e', 'a'], rough: 0.55, rate: 17, breath: 0.25, vib: [14, 110] });
    for (const [at, v] of [[0.2, 0.26], [0.28, 0.3], [0.36, 0.34]] as const) { s.knock(s.f(at), 420, v); s.knock(s.f(at) + 55, 350, v * 0.8); }
    s.metal(s.f(0.3), 2100, 130, 0.07); s.metal(s.f(0.38), 1800, 130, 0.07);
    s.whoosh(s.hit - 130, 170, 0.45, 900, 0.3);
    s.metal(s.hit, 540, 620, 0.42, 0.35);
    s.thud(s.hit, 0.95, 0.5);
    s.debris(s.hit + 60, 330, 0.12);
    for (const at of [0.6, 0.66, 0.73]) s.knock(s.f(at), 380, 0.24);
  },
  // Crusader: steel drawn, a gleam, the cut, and one more
  8: (s) => {
    s.noise(s.f(0.1), s.f(0.21), { f: [2400, 4200, 6800], q: 5, vol: 0.55, env: [0.1, 0.5, 1, 0.3, 0] });
    s.tone(s.f(0.14), s.f(0.24), [1900, 2700, 3100], { vol: 0.06, env: RISE, wet: 0.4 });
    s.coin(s.hit - 320, 0.1, -0.3, 3520);
    s.whoosh(s.hit - 150, 200, 0.6, 1300, -0.1);
    s.metal(s.hit, 830, 700, 0.42, 0.2);
    s.metal(s.hit + 14, 1240, 420, 0.2, 0.3);
    s.thud(s.hit, 0.6, 0.42);
    s.whoosh(s.hit + 60, 170, 0.32, 1900, 0.2);
  },
  // Troll: bellows, swings the tree, the ground gives
  9: (s) => {
    s.voice(s.f(0.12), s.f(0.33), [92, 128, 118, 84], { vol: 0.62, mouth: ['o', 'a', 'a', 'o'], size: 1.35, rough: 0.8, rate: 29, breath: 0.3 });
    s.whoosh(s.hit - 170, 210, 0.6, 520, -0.2);
    s.thud(s.hit, 1.5, 0.72);
    s.knock(s.hit, 150, 0.5, -0.3);
    s.debris(s.hit + 70, 520, 0.2);
    s.voice(s.f(0.58), s.f(0.2), [88, 106, 70], { vol: 0.42, mouth: ['u', 'o'], size: 1.35, rough: 0.8, rate: 26, breath: 0.25 });
  },
  // Necromancer: a cold wind rises with the skull, and the skull screams
  10: (s) => {
    s.noise(100, s.hit - 60, { f: [260, 420, 900], q: 5, vol: 0.7, env: RISE, wet: 0.3 });
    for (const n of [-12, -9, -5]) s.tone(s.f(0.1), s.f(0.8), [semi(s.min, n - 1), semi(s.min, n), semi(s.min, n)], { type: 'sawtooth', vol: 0.075, env: [0, 0.6, 1, 0.8, 0], low: [240, 900, 500], vib: [5, 22], wet: 0.3 });
    for (const t of beats(s, 0.2, 0.44, 5)) s.knock(t, rnd(700, 1100), 0.12, rnd(-0.4, 0.4));
    s.voice(s.hit - 40, s.f(0.36), [520, 940, 880, 700, 380], { vol: 0.42, mouth: ['a', 'i', 'e', 'a'], size: 0.95, rough: 0.6, rate: 83, breath: 0.45, env: [0.2, 1, 0.9, 0.7, 0.35, 0], wet: 0.45 });
    for (let i = 0; i < 4; i++) s.thud(s.hit + i * 125, 1.1, 0.42 - i * 0.08);
  },
  // Queen: a rustle of silk, the fan snaps open rib by rib, and a glance like a little bell
  11: (s) => {
    s.noise(s.f(0.1), s.f(0.17), { f: [3000, 5200, 3600], q: 0.7, vol: 0.2, env: SWELL });
    for (let i = 0; i < 8; i++) s.knock(s.hit - 76 + i * 11, 900 + i * 130, 0.2 + i * 0.022, -0.3 + i * 0.05);
    s.noise(s.hit, 90, { f: [2600, 1500], q: 0.8, vol: 0.75, pan: -0.2 });
    s.run(s.hit + 20, 38, s.maj * 2, [0, 4, 7, 11, 12, 16, 19, 23, 24], { vol: 0.12, len: 420 });
    for (const at of [0.46, 0.54, 0.62, 0.7]) s.noise(s.f(at) - 40, 110, { f: [1200, 2400, 1300], q: 0.9, vol: 0.2, env: [0, 1, 0], pan: -0.3 });
    s.tone(s.f(0.47), 700, semi(s.maj * 4, 7), { vol: 0.11, wet: 0.5 });
    s.tone(s.f(0.47) + 90, 700, semi(s.maj * 4, 12), { vol: 0.12, wet: 0.5 });
  },
  // King: up from the throne, ta-DAA, and "HA!"
  12: (s) => {
    s.creak(s.f(0.17), s.f(0.16), 520, 0.5);
    s.noise(s.f(0.2), s.f(0.18), { f: [700, 1500, 900], q: 0.7, vol: 0.2, env: SWELL });
    s.brass(s.f(0.35), 130, s.maj, [0, 4, 7], 0.24);
    s.brass(s.hit, 640, s.maj, [-12, 0, 5, 9, 12], 0.27);
    s.thud(s.hit, 1, 0.55);
    s.tone(s.hit, 420, [semi(s.maj, -19), semi(s.maj, -19.4)], { vol: 0.4 }); // timpani
    s.voice(s.hit, 330, [165, 208, 180, 120], { vol: 0.5, mouth: ['a', 'a', 'o'], size: 1.12, rough: 0.35, rate: 47, breath: 0.15, env: [0.7, 1, 0.8, 0.3, 0] });
    for (let i = 0; i < 6; i++) s.coin(s.hit + 160 + i * 70, 0.05, rnd(-0.5, 0.5));
  },
  // The Crown (the Road): a spring, a glitter while it turns, then a short fanfare and falling gold
  crown: (s) => {
    s.tone(s.f(0.2), 190, [semi(s.maj, -12), semi(s.maj, 5)], { vol: 0.26 });
    s.noise(s.f(0.24), s.f(0.24), { f: [900, 2400, 1300], q: 0.8, vol: 0.18, env: SWELL });
    for (let i = 0; i < 5; i++) s.coin(s.f(0.28) + i * 60, 0.03, rnd(-0.4, 0.4));
    s.brass(s.hit, 150, s.maj, [0, 4, 7], 0.22);
    s.brass(s.hit + 160, 620, s.maj, [-12, 4, 7, 12, 16], 0.26);
    s.thud(s.hit, 0.8, 0.5);
    for (let i = 0; i < 8; i++) s.coin(s.hit + 120 + i * 65, 0.05, rnd(-0.6, 0.6));
  },
  // Dragon: a long breath in, then the roar and the river of fire for exactly as long as it burns
  13: (s) => {
    const to = s.f(0.79);
    s.noise(s.f(0.06), s.hit - s.f(0.08), { f: [300, 600, 1500], q: 1.4, vol: 0.5, env: RISE });
    s.voice(s.f(0.08), s.f(0.28), [58, 66, 78], { vol: 0.34, mouth: ['u', 'o'], size: 1.5, rough: 0.9, rate: 21, env: [0, 0.6, 1, 0.4, 0] });
    s.thud(s.hit, 1.5, 0.62);
    s.voice(s.hit - 10, to - s.hit, [130, 196, 172, 150, 92], { vol: 0.62, mouth: ['o', 'a', 'a', 'a', 'o'], size: 1.3, rough: 0.75, rate: 33, breath: 0.4 });
    s.fire(s.hit, to - s.hit + 160, 0.62, [1, 0.95, 0.9, 0.85, 0.7, 0]);
    s.flap(s.f(0.44), 0.4, 300); s.flap(s.f(0.74), 0.25, 300);
    s.noise(to + 30, 330, { f: [900, 400], q: 0.8, vol: 0.2, env: [0.3, 1, 0.3, 0] });
  },
  // Griffin: three beats of the wings, an eagle's scream, three claws
  14: (s) => {
    s.flap(s.f(0.3), 0.5); s.flap(s.f(0.5), 0.6); s.flap(s.f(0.78), 0.36);
    s.voice(s.hit - 30, s.f(0.27), [1500, 2150, 1980, 1700, 1250], { vol: 0.34, mouth: ['i', 'e', 'a'], size: 0.62, rough: 0.5, rate: 58, breath: 0.35, env: [0.4, 1, 0.85, 0.6, 0.3, 0], wet: 0.35 });
    for (let i = 0; i < 3; i++) { s.noise(s.hit + i * 45, 130, { f: [5200, 2400, 1300], q: 1.2, vol: 0.5, pan: -0.4 + i * 0.4 }); s.metal(s.hit + i * 45, 2300 + i * 260, 160, 0.09, -0.4 + i * 0.4); }
    s.thud(s.hit, 0.8, 0.42);
  },
  // Golem: stone grinds on stone, the core hums up, both fists
  15: (s) => {
    s.noise(s.f(0.05), s.f(0.33), { kind: 'lowpass', f: [260, 520, 700], vol: 0.55, env: SWELL });
    s.creak(s.f(0.06), s.f(0.32), 330, 1.1);
    s.tone(s.f(0.22), s.hit - s.f(0.22), [semi(s.min, -12), semi(s.min, -5), s.min], { type: 'sawtooth', vol: 0.13, env: RISE, low: [300, 1400] });
    s.whoosh(s.hit - 130, 160, 0.5, 420);
    s.thud(s.hit, 1.8, 0.78);
    s.thud(s.hit + 34, 1.3, 0.4);
    s.debris(s.hit + 70, 640, 0.27, 1100);
    for (const n of [-12, -5, 0]) s.tone(s.hit, s.f(0.42), semi(s.min, n), { type: 'triangle', vol: 0.09, vib: [7, 14], wet: 0.4 });
  },
  // Minotaur: two scrapes of the hoof, a snort for each, then head down and through the wall
  16: (s) => {
    for (const at of [0.2, 0.31]) {
      s.noise(s.f(at), 120, { f: [500, 1200, 700], q: 0.9, vol: 0.36, env: [0.3, 1, 0], pan: at < 0.25 ? -0.4 : 0.4 });
      s.knock(s.f(at) + 60, 240, 0.32, at < 0.25 ? -0.4 : 0.4);
      s.noise(s.f(at) + 60, 150, { f: [650, 1300, 500], q: 1.6, vol: 0.5, env: [0.4, 1, 0.3, 0] });
    }
    s.voice(s.hit - 60, s.f(0.32), [96, 150, 142, 122, 78], { vol: 0.62, mouth: ['u', 'o', 'a', 'o'], size: 1.35, rough: 0.6, rate: 31, breath: 0.25 });
    s.thud(s.hit, 1.6, 0.74);
    s.debris(s.hit + 70, 420, 0.2);
    s.noise(s.hit + 90, 260, { f: [900, 1500, 500], q: 1.2, vol: 0.4, env: [0.5, 1, 0.3, 0] });
  },
  // Hydra: left bites, right bites, and then the one in the middle
  17: (s) => {
    const bite = (at: number, big: number, pan: number, p: number) => {
      s.noise(at - 190, 200, { kind: 'highpass', f: [3000, 4600], vol: 0.26 * big, env: RISE, pan });
      s.voice(at - 90, 230 * big, [p * 0.8, p * 1.2, p * 0.7], { vol: 0.36 * big, mouth: ['e', 'a', 'o'], size: 1 + 0.25 * (big - 1), rough: 0.75, rate: 41, breath: 0.4, pan });
      s.knock(at, 520 / big, 0.6 * big, pan); s.knock(at + 16, 760 / big, 0.36 * big, pan);
      s.splash(at + 20, 0.35 * big, 0.24 * big, pan);
    };
    bite(s.f(0.3), 0.8, -0.6, 260); bite(s.f(0.44), 0.8, 0.6, 310); bite(s.hit, 1.35, 0, 150);
    s.thud(s.hit, 1.1, 0.5);
  },
  // Basilisk: the tongue flicks, a rattle, then the stare: a drone, and everything sets to stone
  18: (s) => {
    for (const [at, d] of [[0.14, 90], [0.25, 90], [0.35, 80]] as const) s.noise(s.f(at), d, { kind: 'highpass', f: [4200, 6200], vol: 0.34, env: [0.4, 1, 0.5, 0] });
    s.noise(s.f(0.08), s.hit - s.f(0.08), { kind: 'highpass', f: [2800, 5200], vol: 0.2, env: RISE });
    for (let i = 0; i < 16; i++) s.knock(s.hit - 420 + i * 25, 1900, 0.03 + i * 0.006, 0.3); // rattle
    for (const n of [-12, -11.8, 0, 6]) s.tone(s.hit, s.f(0.34), [semi(s.min, n), semi(s.min, n + 0.4)], { type: 'sawtooth', vol: 0.12, env: [1, 0.9, 0.9, 0.7, 0], low: [400, 2600, 1300, 600], vib: [9, 25], wet: 0.3 });
    s.thud(s.hit, 0.9, 0.42);
    s.noise(s.hit + 60, s.f(0.32), { from: 'crackle', f: [1500, 1000], q: 0.7, vol: 0.95, env: [0.3, 1, 0.9, 0.8, 0] });
    for (let i = 0; i < 6; i++) s.knock(s.hit + 90 + i * 68, 300 - i * 18, 0.22, i % 2 ? 0.4 : -0.4);
  },
  // Kraken: water left, water right, the ship's timbers, and down it goes
  19: (s) => {
    s.splash(s.f(0.22), 0.7, 0.32, -0.5); s.splash(s.f(0.34), 0.7, 0.34, 0.5);
    s.creak(s.f(0.24), s.f(0.28), 420, 1);
    s.voice(s.f(0.28), s.f(0.42), [52, 70, 82, 64, 44], { vol: 0.58, mouth: ['u', 'o', 'a', 'u'], size: 1.7, rough: 0.55, rate: 15, wet: 0.35 });
    for (const [d, hz] of [[0, 300], [26, 210], [64, 380], [118, 250]] as const) s.knock(s.hit + d, hz, 0.55, -0.3); // planks
    s.thud(s.hit, 1.3, 0.55);
    s.splash(s.hit, 1.6, 0.6);
    s.bubbles(s.hit + 260, s.f(0.34), 18, 0.18);
  },
  // Phoenix: three burning wingbeats, bursts into flame on the second and cries out
  20: (s) => {
    s.fire(60, s.f(0.86), 0.2, [0.2, 0.7, 1, 0.9, 0.6, 0]);
    s.flap(s.f(0.28), 0.5, 380); s.flap(s.hit, 0.6, 380); s.flap(s.f(0.7), 0.45, 380);
    for (const [at, v] of [[0.28, 0.24], [0.7, 0.24]] as const) s.fire(s.f(at), 260, v, FADE);
    s.thud(s.hit, 1.2, 0.5);
    s.fire(s.hit, 560, 0.62, [1, 0.8, 0.5, 0.25, 0]);
    s.voice(s.hit - 20, s.f(0.3), [880, 1420, 1700, 1560, 1180], { vol: 0.26, mouth: ['o', 'a', 'e'], size: 0.62, breath: 0.12, vib: [9, 55], env: [0.2, 1, 0.9, 0.6, 0.3, 0], wet: 0.5 });
    s.run(s.hit, 50, s.maj * 2, [0, 7, 12, 16, 19, 24], { vol: 0.07, len: 420 });
  },
  // Lich: teeth chatter, a black bell, lightning in the hands and a slow, hollow laugh
  21: (s) => {
    for (let t = 0.165; t < 0.42; t += 0.037) s.knock(s.f(t), rnd(980, 1250), 0.3);
    for (const [n, w] of [[-12, 1], [0, 0.8], [3, 0.8], [6, 0.6]] as const) s.voice(s.f(0.2), s.f(0.7), [semi(s.min, n), semi(s.min, n)], { vol: 0.12 * w, mouth: ['u', 'o', 'a', 'o'], env: [0, 0.4, 1, 0.8, 0.5, 0], vib: [4.3, 22], breath: 0.1, wet: 0.5 });
    s.bell(s.hit, s.min, 1300, 0.36);
    s.thud(s.hit, 1.1, 0.5);
    for (let i = 0; i < 5; i++) s.zap(s.hit + i * 90, 80, 0.2 - i * 0.02, i % 2 ? 0.5 : -0.5);
    s.laugh([s.f(0.55), s.f(0.645), s.f(0.74)], 118, 135, { vol: 0.55, size: 1.15, rough: 0.55, rate: 44, mouth: ['a', 'o'], wet: 0.4 });
  },
  // Giant: heaves it up with a groan, and the boulder comes down like a house
  22: (s) => {
    s.voice(s.f(0.06), s.f(0.34), [68, 78, 96, 112], { vol: 0.5, mouth: ['u', 'u', 'o'], size: 1.5, rough: 0.6, rate: 24, breath: 0.2, env: [0, 0.6, 0.8, 1, 0] });
    s.noise(s.f(0.18), s.f(0.24), { from: 'crackle', f: [700, 1100], q: 0.7, vol: 0.6, env: SWELL });
    s.voice(s.f(0.44), s.f(0.24), [120, 156, 130, 84], { vol: 0.5, mouth: ['o', 'a', 'a', 'o'], size: 1.45, rough: 0.7, rate: 29, breath: 0.3 });
    s.whoosh(s.hit - 180, 190, 0.6, 380);
    s.thud(s.hit - 20, 2.2, 0.9);
    s.noise(s.hit - 15, 850, { kind: 'lowpass', f: [900, 260, 130], vol: 0.7, env: [1, 0.6, 0.45, 0.2, 0] });
    s.thud(s.hit + 130, 1.4, 0.36);
    s.debris(s.hit + 80, 820, 0.32, 1000);
  },
  // Unicorn: a clear neigh, hooves in the air, and the horn strikes the rainbow colour by colour
  23: (s) => {
    s.voice(s.f(0.12), s.f(0.28), [820, 1240, 1120, 900, 640], { vol: 0.28, mouth: ['i', 'e', 'a'], size: 0.85, rough: 0.4, rate: 16, breath: 0.15, vib: [13, 90] });
    s.glitter(s.f(0.3), s.hit - s.f(0.3), 9, s.maj, 0.055);
    s.run(s.hit, 35, s.maj * 2, [0, 4, 7, 12, 16, 19], { vol: 0.2, len: 620, wet: 0.45 });
    s.tone(s.hit, 900, s.maj * 8, { vol: 0.08, wet: 0.6 });
    s.choir(s.hit, s.f(0.38), s.maj, [12, 16, 19], 0.11, { mouth: ['a', 'a'], env: [0.4, 1, 0.8, 0.5, 0] });
    s.knock(s.f(0.63), 420, 0.36); s.knock(s.f(0.63) + 70, 360, 0.3);
    s.glitter(s.hit + 150, s.f(0.34), 14, s.maj, 0.055);
  },
  // Cyclops: the eye squeaks left, squeaks right, blinks, and there you are: BWONG
  24: (s) => {
    s.tone(s.f(0.14), 95, [520, 760], { vol: 0.2, env: SWELL, pan: -0.4 });
    s.tone(s.f(0.35) - 55, 105, [700, 1050], { vol: 0.2, env: SWELL, pan: 0.4 });
    for (const at of [0.31, 0.47]) { s.knock(s.f(at), 760, 0.24); s.knock(s.f(at + 0.03), 980, 0.18); }
    s.tone(s.hit, s.f(0.34), [semi(s.min, -10), semi(s.min, -12), semi(s.min, -12.5)], { type: 'sawtooth', vol: 0.36, low: [2600, 900, 400, 250], vib: [9.5, 130], wet: 0.3 });
    s.bell(s.hit, semi(s.min, -12), 900, 0.34);
    s.thud(s.hit, 1.3, 0.6);
    for (let i = 1; i < 5; i++) s.tone(s.hit + i * 105, 110, [240 - i * 20, 120], { vol: 0.24 - i * 0.04, env: [0.5, 1, 0] });
    s.laugh([s.f(0.68), s.f(0.745), s.f(0.81)], 98, 95, { vol: 0.5, size: 1.45, rough: 0.45, rate: 27, mouth: ['o', 'u'] });
  },
  // Sphinx: sand on the wind, stone wings, a gong and the light of the eyes
  25: (s) => {
    s.noise(110, s.f(0.78), { f: [1800, 3400, 2300, 3800, 2000], q: 1.1, vol: 0.24, env: [0.2, 0.8, 1, 0.8, 0.5, 0] });
    s.noise(s.f(0.28), s.f(0.17), { kind: 'lowpass', f: [350, 800], vol: 0.5, env: SWELL });
    s.creak(s.f(0.29), s.f(0.15), 300, 0.9);
    s.run(s.f(0.12), s.f(0.1), semi(D4, 0), [0, 1, 4], { type: 'sine', vol: 0.12, len: 300 });
    s.thud(s.hit, 1.1, 0.52);
    s.metal(s.hit, 146.8, 1300, 0.42);
    for (const n of [-12, 0, 7]) s.tone(s.hit, s.f(0.36), semi(D4, n), { type: 'sawtooth', vol: 0.1, env: [0.6, 1, 0.9, 0.6, 0], low: [500, 2400, 1500, 600], vib: [6, 10], wet: 0.4 });
    s.run(s.hit + 90, 105, D4 * 2, [7, 4, 1, 0], { type: 'sine', vol: 0.12, len: 320 });
    s.debris(s.hit + 70, 340, 0.1);
  },
  // Siren: she sings for as long as her mouth is open, over the water
  26: (s) => {
    s.noise(60, s.f(0.88), { f: [500, 900, 450, 1000, 500], q: 0.7, vol: 0.16, env: [0.2, 1, 0.5, 1, 0.4, 0] });
    s.voice(s.f(0.32), s.f(0.54), [s.min, s.min * 2, s.min * 2, semi(s.min, 10), semi(s.min, 10), semi(s.min, 7), semi(s.min, 7), semi(s.min, 7)].map((v) => v * 2), { vol: 0.34, mouth: ['u', 'o', 'a', 'a', 'o'], size: 0.86, vib: [5.6, 38], breath: 0.06, env: [0, 0.9, 1, 0.9, 0.95, 0.7, 0], wet: 0.7 });
    s.choir(s.f(0.36), s.f(0.5), s.min, [0, 7], 0.1, { mouth: ['u', 'o'] });
    s.splash(s.hit, 0.6, 0.17, -0.5); s.splash(s.hit + 60, 0.6, 0.17, 0.5);
    s.run(s.f(0.34), s.f(0.055), s.min * 2, [0, 3, 7, 10, 12, 10, 7, 3], { vol: 0.055, len: 420 });
    s.bubbles(150, s.f(0.7), 10, 0.09);
  },
  // Archmage: the circles spin up, spring open, and the air is full of it
  27: (s) => {
    for (let i = 0, t = 60; t < s.hit - 20; i++, t += 78 - Math.min(48, i * 5)) s.tone(t, 60, semi(s.min * 2, i % 2 ? 7 : 0) * (1 + (0.5 * t) / s.hit), { type: 'triangle', vol: 0.05 + (0.07 * t) / s.hit, pan: i % 2 ? 0.5 : -0.5 });
    s.tone(80, s.hit - 80, [110, 160, 330], { type: 'sawtooth', vol: 0.12, env: RISE, low: [300, 2200] });
    s.thud(s.hit, 1, 0.5);
    s.whoosh(s.hit - 40, 420, 0.42, 1200);
    s.run(s.hit, 30, s.min * 2, [0, 3, 7, 10, 12, 15, 19, 22, 24], { type: 'square', vol: 0.055, len: 200 });
    for (const n of [0, 3, 7, 10]) s.tone(s.hit, s.f(0.44), semi(s.min, n), { type: 'triangle', vol: 0.1, env: [0.6, 1, 0.8, 0.5, 0], vib: [7, 14], wet: 0.5 });
    for (let i = 0; i < 5; i++) s.zap(s.hit + 60 + i * 105, 75, 0.13, rnd(-0.7, 0.7));
    s.glitter(s.hit + 100, s.f(0.36), 10, s.min, 0.045, [0, 3, 7, 10]);
  },
  // Angel: feathers, the sword rings free, and the light comes down with a whole choir in it
  28: (s) => {
    s.flap(s.f(0.4), 0.45, 500);
    s.noise(s.f(0.27), s.f(0.18), { f: [1400, 3000, 2200], q: 0.7, vol: 0.25, env: SWELL });
    s.noise(s.f(0.28), s.f(0.16), { f: [3200, 6800], q: 6, vol: 0.45, env: RISE });
    s.metal(s.hit - 20, 1760, 900, 0.12, -0.2);
    s.choir(s.hit - 60, s.f(0.52), s.maj, [-12, 0, 4, 7, 12, 16], 0.17, { mouth: ['a', 'a'], env: [0.3, 1, 1, 0.85, 0.5, 0] });
    s.bell(s.hit, s.maj * 2, 1400, 0.26);
    s.thud(s.hit, 0.9, 0.34);
    s.glitter(s.hit + 80, s.f(0.42), 14, s.maj, 0.05);
  },
  // Demon: laughs, reaches out of the card, rakes five claws over the table, and laughs again
  29: (s) => {
    s.fire(60, s.f(0.88), 0.2, [0.3, 0.8, 1, 0.9, 0.6, 0]);
    s.laugh(beats(s, 0.13, 0.4, 4), 104, 100, { vol: 0.6, size: 1.3, rough: 0.7, rate: 34, mouth: ['a', 'o'] });
    s.whoosh(s.hit - 190, 210, 0.55, 480);
    s.voice(s.hit - 70, 330, [82, 124, 96, 60], { vol: 0.52, mouth: ['o', 'a', 'o'], size: 1.4, rough: 0.9, rate: 37, breath: 0.35 });
    s.thud(s.hit, 1.5, 0.66);
    for (let i = 0; i < 5; i++) s.noise(s.hit + 130 + i * 28, 210, { f: [3800, 1700, 700], q: 1.3, vol: 0.42, pan: -0.6 + i * 0.3 });
    s.fire(s.hit + 170, 380, 0.42, FADE);
    s.laugh(beats(s, 0.65, 0.88, 4), 92, 95, { vol: 0.55, size: 1.35, rough: 0.7, rate: 31, mouth: ['a', 'o'] });
  },
  // Titan: the bolt crackles in his fist, he roars, throws it, and the sky answers three times
  30: (s) => {
    for (let t = s.f(0.18); t < s.hit - 70; t += 66) s.zap(t, 58, 0.1 + (0.12 * t) / s.hit, 0.4);
    s.voice(s.f(0.26), s.f(0.5), [108, 152, 162, 140, 118, 80], { vol: 0.5, mouth: ['o', 'a', 'a', 'a', 'o'], size: 1.28, rough: 0.6, rate: 36, breath: 0.25, wet: 0.35 });
    s.whoosh(s.hit - 140, 160, 0.5, 700);
    s.thunder(s.hit, 1.3, 0.7, -0.3);
    s.thud(s.hit, 1.8, 0.7);
    s.zap(s.hit, 200, 0.4, -0.3);
    for (const [d, v, pan] of [[110, 0.42, 0.5], [220, 0.36, -0.6], [330, 0.32, 0.7]] as const) { s.thunder(s.hit + d, 0.7, v, pan); s.thud(s.hit + d, 0.9, v * 0.6); }
  },
  // Sorcerer: stars fall in with a rising shimmer, everything holds its breath, and then the whole night comes out
  wizard: (s) => {
    for (let i = 0; i < 17; i++) s.tone(90 + (s.hit - 150) * (i / 17) ** 0.8, 170, semi(D4, [0, 3, 7, 10, 14][i % 5]! + 12 * Math.floor(i / 5)), { type: 'triangle', vol: 0.06 + i * 0.005, wet: 0.35, pan: Math.sin(i * 1.9) * 0.7 });
    s.noise(80, s.hit - 90, { f: [500, 1300, 4200], q: 1.5, vol: 0.4, env: RISE });
    s.tone(80, s.hit - 85, [73, 110, 220], { type: 'sawtooth', vol: 0.16, env: RISE, low: [200, 1700] });
    s.thud(s.hit, 2.1, 0.8);
    s.thunder(s.hit, 1.5, 0.5);
    s.whoosh(s.hit - 30, 560, 0.42, 1100);
    s.choir(s.hit, s.f(0.5), D4, [-12, 0, 7, 10, 14, 15], 0.17, { mouth: ['o', 'a', 'a', 'o'], env: [0.4, 1, 1, 0.8, 0.5, 0] });
    s.brass(s.hit + 60, 760, D4, [-12, -5, 0, 3], 0.2); // SORCERER!
    s.run(s.hit + 40, 44, D4 * 2, [0, 3, 7, 10, 12, 15, 19, 22, 24, 27], { type: 'square', vol: 0.045, len: 240 });
    for (let i = 0; i < 6; i++) s.zap(s.hit + 120 + i * 100, 80, 0.13, i % 2 ? 0.6 : -0.6);
    s.glitter(s.hit + 160, s.f(0.5), 18, D4, 0.05, [0, 3, 7, 10, 14]);
  },
  // Jester: a slide whistle, three balls going up and round, bells on his hat, HA HA! and a honk
  jester: (s) => {
    s.tone(s.f(0.1), s.hit - s.f(0.1), [420, 620, 1500], { vol: 0.17, env: [0.3, 0.9, 1, 0], vib: [7, 20] });
    // Each throw plays a note: three balls, so in threes, against the four of the bells.
    for (let i = 0; i < 13; i++) s.tone(s.f(0.2 + 0.05 * i), 90, [semi(D4 * 2, [0, 3, 7][i % 3]!), semi(D4 * 2, [0, 3, 7][i % 3]! + 5)], { type: 'triangle', vol: 0.13, env: [1, 0.6, 0], pan: [-0.5, 0, 0.5][i % 3] });
    for (let i = 0; i < 12; i++) { const t = s.f(0.14 + 0.06 * i); s.coin(t, 0.05, i % 2 ? 0.5 : -0.5, i % 2 ? 4180 : 3730); s.noise(t, 45, { kind: 'highpass', f: [7200], vol: 0.09 }); }
    s.tone(s.hit, 190, [233, 240, 228], { type: 'sawtooth', vol: 0.42, env: [0.7, 1, 0.9, 0.5, 0], low: [900, 2400, 1200] }); // honk
    s.tone(s.hit, 190, [294, 302, 288], { type: 'square', vol: 0.2, env: [0.7, 1, 0.9, 0.5, 0], low: [900, 2000, 1200] });
    s.thud(s.hit, 0.7, 0.36);
    s.noise(s.hit, 80, { f: [1800, 900], vol: 0.5 });
    s.laugh(beats(s, 0.45, 0.57, 2), 300, 105, { vol: 0.6, size: 0.9, rough: 0.35, rate: 55, mouth: ['a', 'a'], drop: 1.06 });
    s.laugh(beats(s, 0.63, 0.89, 6), 390, 72, { vol: 0.5, size: 0.86, rough: 0.35, rate: 60, mouth: ['a', 'e'], drop: 0.95 });
    for (let i = 0; i < 5; i++) { const t = s.f(0.18) + (i + 2) * 190; s.tone(t, 60, [380, 1200], { vol: 0.13, pan: rnd(-0.6, 0.6) }); s.noise(t, 110, { from: 'crackle', kind: 'highpass', f: [2500], vol: 0.5 }); }
    s.metal(s.f(0.92), 3300, 420, 0.12); // ta-da
  },
};

/**
 * Balance between the cards, measured as a small speaker plays them (nothing below 220 Hz): from the Gnome up to the
 * Titan 5 dB louder, the Sorcerer loudest.
 */
export const LEVEL: Record<string, number> = { crown: 0.6, 1: 0.66, 2: 0.69, 3: 0.83, 4: 0.72, 5: 0.55, 6: 0.66, 7: 0.59, 8: 0.59, 9: 0.56, 10: 0.46, 11: 0.69, 12: 0.57, 13: 0.48, 14: 0.7, 15: 0.57, 16: 0.57, 17: 0.6, 18: 0.66, 19: 0.5, 20: 0.66, 21: 0.69, 22: 0.52, 23: 0.77, 24: 0.77, 25: 0.66, 26: 1.25, 27: 0.8, 28: 0.92, 29: 0.71, 30: 0.46, wizard: 0.67, jester: 0.77 };

/** Makes the noise, crackle and room ahead of time, so the first card doesn't have to wait for them. */
export function warmUp() {
  const a = audio();
  if (a) stock(a.ctx);
}

/** Writes a card's sound into any audio graph, from `start` seconds of its clock. */
export function scoreCard(ctx: BaseAudioContext, out: AudioNode, card: Card, start: number, pan = 0): Snd | null {
  const score = SCORES[artKey(card)];
  if (!score) return null;
  const s = new Snd(ctx, out, card, start, LEVEL[artKey(card)] ?? 1, pan);
  score(s);
  return s;
}

/**
 * Plays the sound of a card's show, which starts now. `el`: the card, so that it is heard from its side of the table.
 * Returns a function that cuts it short.
 */
export function cardSound(card: Card, el?: Element | null): () => void {
  const a = audio();
  if (!a || a.ctx.state !== 'running' || getSoundSettings().muted) return () => {};
  const r = el && rectOf(el);
  const pan = r?.width ? Math.max(-0.45, Math.min(0.45, ((r.left + r.width / 2) / window.innerWidth - 0.5) * 0.9)) : 0;
  // The speakers are a little behind (wireless ones a lot): send it that much earlier, as far as that is possible.
  const late = Math.min(0.25, a.ctx.outputLatency || a.ctx.baseLatency || 0);
  const s = scoreCard(a.ctx, a.out, card, a.ctx.currentTime + 0.01 - late, pan);
  const special = card.kind !== 'number';
  duckMusic(special ? 0.25 : card.rank > 13 ? 0.38 : 0.5, moveOf(card).ms / 1000);
  return () => s?.stop();
}

/**
 * The Sorcerer's own entrance (summon.tsx): nine cards fly in on a rising scale, the air tightens, and then the sky breaks.
 * `flash`: when it breaks, in ms. `short`: he rises again in the middle of a battle.
 */
export function summonSound(flash: number, short = false): () => void {
  const a = audio();
  if (!a || a.ctx.state !== 'running' || getSoundSettings().muted) return () => {};
  const s = new Snd(a.ctx, a.out, { id: 'summon', kind: 'wizard' }, a.ctx.currentTime + 0.03, 0.62, 0);
  duckMusic(0.12, flash / 1000 + 3);
  // Under everything a low fifth that opens up until the flash.
  s.tone(0, flash - 40, [D4 / 4, D4 / 4, D4 / 2], { type: 'sawtooth', vol: 0.2, env: RISE, low: [160, 1500] });
  s.tone(0, flash - 40, [semi(D4 / 4, 7), semi(D4 / 4, 7), semi(D4 / 2, 7)], { type: 'sawtooth', vol: 0.12, env: RISE, low: [160, 1200] });
  s.noise(flash * 0.3, flash * 0.7 - 60, { f: [300, 900, 4200], q: 1.4, vol: 0.4, env: RISE });
  if (!short) {
    for (let i = 0; i < 9; i++) {
      s.whoosh(350 + i * 130, 260, 0.16, 900 + i * 90);
      s.tone(380 + i * 130, 420, semi(D4, [0, 3, 5, 7, 10, 12, 15, 17, 19][i]!), { type: 'triangle', vol: 0.12, wet: 0.5, pan: Math.sin(i * 2.1) * 0.6 });
    }
    s.choir(flash * 0.45, flash * 0.55, D4, [-12, 0, 3, 7], 0.12, { mouth: ['u', 'o', 'a'], env: RISE });
    for (const at of [0.62, 0.8]) s.thunder(flash * at, 0.7, 0.25);
  }
  s.thud(flash, 2.4, 0.9);
  s.thunder(flash, 2.2, 0.6);
  s.choir(flash + 40, 1500, D4, [-24, -12, 0, 3, 7, 12], 0.16, { mouth: ['a', 'o', 'o'], env: [0.5, 1, 0.8, 0.5, 0] });
  s.brass(flash + 40, 900, D4 / 2, [-12, 0, 3, 7], 0.2);
  return () => s.stop();
}

/**
 * A story boss is chosen (bossentrance.tsx): its card flies in, something in it wants out, it bursts, and the name falls
 * letter by letter. The boss's own sound (cardSound) comes on top. Times in ms; `brass`: gears and steam instead of
 * stone and fire. Softer than the Sorcerer's entrance.
 */
export function entranceSound(o: { arrive: number; burst: number; name: number; letters: number; brass: boolean; short: boolean }): () => void {
  const a = audio();
  if (!a || a.ctx.state !== 'running' || getSoundSettings().muted) return () => {};
  const s = new Snd(a.ctx, a.out, { id: 'summon', kind: 'wizard' }, a.ctx.currentTime + 0.02, 0.56, 0);
  duckMusic(o.short ? 0.45 : 0.2, o.short ? 0.9 : 2.6);
  s.whoosh(0, o.arrive, 0.34, 1000);
  if (o.short) {
    s.thud(o.burst, 1.1, 0.5);
    if (o.brass) s.metal(o.burst, 330, 420, 0.14);
    s.brass(o.burst, 420, D4 / 2, [0, 7, 12], 0.17);
    return () => s.stop();
  }
  // It wants out: a rattle that gets faster under a rising fifth.
  const wait = o.burst - o.arrive;
  s.tone(o.arrive * 0.5, o.burst - o.arrive * 0.5 - 30, [D4 / 2, D4 / 2, D4], { type: 'sawtooth', vol: 0.16, env: RISE, low: [300, 2400] });
  s.tone(o.arrive * 0.5, o.burst - o.arrive * 0.5 - 30, [semi(D4 / 2, 7), semi(D4 / 2, 7), semi(D4, 7)], { type: 'sawtooth', vol: 0.1, env: RISE, low: [300, 2000] });
  s.noise(o.arrive, wait - 30, { f: [500, 1400, 5200], q: 1.2, vol: 0.32, env: RISE });
  for (let i = 0; i < 9; i++) { const at = o.arrive + wait * (1 - (1 - i / 9) ** 1.7); if (o.brass) s.metal(at, 520 + i * 40, 90, 0.07 + i * 0.008, i % 2 ? 0.3 : -0.3); else s.knock(at, 330 + i * 26, 0.2 + i * 0.03, i % 2 ? 0.3 : -0.3); }
  // Out!
  s.thud(o.burst, 2, 0.8);
  if (o.brass) {
    s.metal(o.burst, 220, 1100, 0.24);
    s.noise(o.burst + 20, 900, { kind: 'highpass', f: [2600, 5200, 3000], vol: 0.3, env: [1, 0.7, 0.45, 0.2, 0], wet: 0.2 });
  } else {
    s.debris(o.burst + 40, 700, 0.3);
    s.fire(o.burst, 1000, 0.26);
  }
  s.brass(o.burst + 20, 760, D4 / 2, [-12, 0, 3, 7], 0.2);
  // The name, letter by letter, and the drum under its end
  for (let i = 0; i < Math.min(12, o.letters); i++) s.knock(o.name + i * 34, 240 + (i % 3) * 30, 0.2);
  const end = o.name + Math.min(12, o.letters) * 34 + 130;
  s.thud(end, 1.4, 0.5);
  s.brass(end, 900, D4 / 2, [0, 7, 12, 15], 0.15);
  return () => s.stop();
}

/** You against the boss: two walls slam shut, steel on steel, a roll of drums, and they break apart. */
export function versusSound(o: { shut: number; clash: number; part: number; brass: boolean }): () => void {
  const a = audio();
  if (!a || a.ctx.state !== 'running' || getSoundSettings().muted) return () => {};
  const s = new Snd(a.ctx, a.out, { id: 'summon', kind: 'wizard' }, a.ctx.currentTime + 0.02, 0.56, 0);
  duckMusic(0.22, o.part / 1000 + 0.2);
  s.whoosh(0, o.shut, 0.3, 700, -0.5);
  s.whoosh(0, o.shut, 0.3, 800, 0.5);
  s.thud(o.shut, 1.7, 0.7);
  s.noise(o.shut + 60, o.clash - o.shut - 80, { f: [500, 1500, 4600], q: 1.2, vol: 0.26, env: RISE });
  s.thud(o.clash, 2, 0.8);
  for (const [hz, pan] of [[587, -0.3], [880, 0.3], [1318, 0]] as const) s.metal(o.clash, hz * (o.brass ? 0.5 : 1), 900, 0.13, pan);
  if (o.brass) s.noise(o.clash + 30, 700, { kind: 'highpass', f: [2400, 4800, 2800], vol: 0.24, env: [1, 0.6, 0.3, 0] });
  else s.debris(o.clash + 40, 500, 0.24);
  s.brass(o.clash + 10, 900, D4 / 2, [-12, 0, 7, 12], 0.22);
  // Drums until they part
  const n = 7;
  for (let i = 0; i < n; i++) s.thud(o.clash + 260 + ((o.part - o.clash - 300) * i) / n, 0.7, 0.16 + i * 0.03);
  s.whoosh(o.part - 40, 420, 0.36, 1100);
  s.thud(o.part, 1.2, 0.4);
  return () => s.stop();
}
