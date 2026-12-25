// What the emotes sound like (C01): a small score per act, on the act's own clock (art/emoteacts.ts, emoteacts2.ts), made with the
// same tools and voices as the characters' card sounds (cardsounds.ts). Everybody at the table hears them, so they
// are a little softer than a played card, and one emote after another from the same player cuts the first one short.
import type { Emote } from '@wizard/shared-types';
import { actClock } from '../art/emoteacts.ts';
import { chatPrefs } from '../chatprefs.ts';
import { audio, duckMusic, getSoundSettings } from './audio.ts';
import { D4, FADE, RISE, SWELL, Snd, beats, rnd, semi } from './cardsounds.ts';

const SCORES: Record<Emote, (s: Snd) => void> = {
  // Jester: a breath, three fits of laughter, each sillier, and all the bells on his hat
  laugh: (s) => {
    s.noise(s.f(0.03), 200, { f: [900, 2200], q: 0.9, vol: 0.2, env: RISE });
    s.laugh(beats(s, 0.105, 0.325, 5), 330, 105, { vol: 0.5, size: 0.9, rough: 0.35, rate: 55, mouth: ['a', 'a'], drop: 0.97 });
    s.noise(s.f(0.36), 130, { f: [1000, 2500], q: 0.9, vol: 0.15, env: RISE });
    s.laugh(beats(s, 0.405, 0.585, 5), 400, 85, { vol: 0.47, size: 0.86, rough: 0.35, rate: 60, mouth: ['a', 'e'], drop: 0.96 });
    s.noise(s.f(0.62), 130, { f: [1000, 2500], q: 0.9, vol: 0.15, env: RISE });
    s.laugh(beats(s, 0.665, 0.89, 8), 450, 66, { vol: 0.44, size: 0.84, rough: 0.35, rate: 62, mouth: ['i', 'e'], drop: 0.955 });
    for (const [i, t] of beats(s, 0.1, 0.94, 16).entries()) {
      s.coin(t, 0.045, i % 2 ? 0.4 : -0.4, i % 2 ? 4180 : 3730);
      s.noise(t, 40, { kind: 'highpass', f: [7200], vol: 0.06 });
    }
  },
  // Cyclops: looks left, looks right, blinks, and his heart starts to beat
  love: (s) => {
    s.tone(s.f(0.04), 95, [520, 760], { vol: 0.17, env: SWELL, pan: -0.3 });
    s.tone(s.f(0.11), 105, [700, 1050], { vol: 0.17, env: SWELL, pan: 0.3 });
    s.knock(s.f(0.2), 760, 0.22);
    s.run(s.f(0.23), 42, D4 * 2, [0, 4, 7, 11, 12, 16, 19, 23], { vol: 0.13, len: 520 });
    // Lub-dub, as the heart in his eye swells.
    for (let i = 0; i < 9; i++) {
      s.thud(s.f(0.24 + i / 12), 0.5, 0.3);
      s.thud(s.f(0.24 + (i + 0.38) / 12), 0.35, 0.18);
    }
    s.voice(s.f(0.29), 900, [120, 178, 196, 150, 108], { vol: 0.42, mouth: ['o', 'a', 'o', 'u'], size: 1.4, breath: 0.12, vib: [5, 26], env: [0, 0.8, 1, 0.7, 0.35, 0] });
    s.laugh([s.f(0.66), s.f(0.72), s.f(0.78), s.f(0.84)], 128, 110, { vol: 0.42, size: 1.35, rough: 0.2, rate: 30, mouth: ['o', 'u'], drop: 0.97 });
    // A little pop for every heart that rises.
    for (let i = 0; i < 9; i++) {
      const hz = semi(D4 * 4, [0, 4, 7, 12][i % 4]!);
      s.tone(s.f(0.29 + i * 0.075), 110, [hz * 0.7, hz], { vol: 0.07, env: [0.6, 1, 0], pan: i % 2 ? 0.5 : -0.5, wet: 0.4 });
    }
  },
  // Lich: gasps, the jaw falls and springs, the gem hits the floor; whoa; and snap, shut
  wow: (s) => {
    s.noise(s.f(0.08), s.f(0.1), { f: [600, 1500, 3200], q: 1.2, vol: 0.32, env: RISE });
    s.tone(s.f(0.17), s.f(0.07), [1500, 900, 330], { type: 'triangle', vol: 0.26, env: [0.6, 1, 0.8, 0] });
    s.knock(s.f(0.24), 520, 0.5);
    s.knock(s.f(0.24) + 26, 760, 0.3);
    for (const [at, hz, v] of [[0.3, 300, 0.2], [0.35, 250, 0.14], [0.4, 280, 0.1]] as const) s.tone(s.f(at) - 70, 150, [hz, hz * 1.7, hz], { type: 'triangle', vol: v, env: [0.4, 1, 0], vib: [24, 90] });
    for (const [at, v] of [[0.275, 1], [0.325, 0.5], [0.355, 0.3]] as const) s.metal(s.f(at), 1760, 420, 0.13 * v, 0.2);
    s.voice(s.f(0.27), s.f(0.4), [150, 262, 246, 190, 150, 128], { vol: 0.5, mouth: ['u', 'o', 'a', 'a', 'o'], size: 1.15, rough: 0.28, rate: 44, breath: 0.12, env: [0.2, 1, 0.9, 0.7, 0.4, 0], wet: 0.35 });
    // His teeth chatter.
    for (let t = 0.68; t < 0.83; t += 0.021) s.knock(s.f(t), rnd(980, 1250), 0.16);
    s.whoosh(s.f(0.82), s.f(0.06), 0.16, 1200);
    s.knock(s.f(0.87), 420, 0.62);
    s.knock(s.f(0.87) + 14, 900, 0.4);
    s.metal(s.f(0.92), 2350, 260, 0.07);
  },
  // Sorcerer: hmmm … hmm? … hm, while the clock ticks
  think: (s) => {
    for (const [i, t] of beats(s, 0.04, 0.96, 10).entries()) s.knock(t, i % 2 ? 640 : 860, 0.1, i % 2 ? 0.3 : -0.3);
    const hum = { mouth: ['u', 'u'], size: 1.08, breath: 0.03, vib: [5, 12] } as const;
    s.voice(s.f(0.07), s.f(0.24), [138, 130, 122, 120, 126], { ...hum, vol: 0.62, env: [0, 0.9, 1, 0.85, 0.6, 0] });
    s.voice(s.f(0.42), s.f(0.19), [124, 120, 132, 168, 196], { ...hum, vol: 0.62, env: [0, 0.9, 1, 1, 0.7, 0] });
    s.voice(s.f(0.72), s.f(0.1), [142, 126], { ...hum, vol: 0.55 });
    s.voice(s.f(0.84), s.f(0.14), [122, 132, 176], { ...hum, vol: 0.58, env: [0, 0.9, 1, 0.8, 0] });
    // Each question mark asks: two notes that don't settle.
    for (const [at, root, pan] of [[0.18, 0, -0.4], [0.46, 3, 0.4], [0.76, 6, -0.4]] as const) {
      s.tone(s.f(at), 170, semi(D4 * 2, root), { type: 'triangle', vol: 0.2, pan, wet: 0.3 });
      s.tone(s.f(at) + 110, 380, semi(D4 * 2, root + 6), { type: 'triangle', vol: 0.22, pan, wet: 0.4 });
    }
    s.glitter(s.f(0.14), s.f(0.8), 14, D4, 0.02, [0, 3, 7, 10]);
  },
  // Goblin: the coin turns, he misses it, it rolls away … a sniff … and he howls, up to his chin in tears
  cry: (s) => {
    s.coin(s.f(0.05), 0.24, 0.3, 2500);
    for (let i = 1; i < 6; i++) s.tone(s.f(0.05 + 0.03 * i), 60, 1900 + 800 * Math.sin((i / 6) * Math.PI), { type: 'triangle', vol: 0.06, pan: 0.3 });
    for (const [at, v] of [[0.235, 0.24], [0.27, 0.15], [0.295, 0.1], [0.312, 0.07], [0.325, 0.05]] as const) s.coin(s.f(at), v, 0.4, 2250);
    s.noise(s.f(0.335), 90, { f: [1500, 3400], q: 1.1, vol: 0.2, env: RISE });
    for (const [at, len, p, v] of [[0.37, 0.17, 300, 1], [0.575, 0.16, 335, 0.95], [0.775, 0.2, 315, 0.9]] as const) {
      s.voice(s.f(at), s.f(len), [p, p * 1.55, p * 1.46, p * 1.2, p * 0.82], { vol: 0.47 * v, size: 0.82, rough: 0.32, rate: 58, breath: 0.1, mouth: ['u', 'a', 'a', 'e'], vib: [7.5, 65], env: [0.1, 1, 0.9, 0.7, 0.4, 0] });
      s.noise(s.f(at + len) + 10, 70, { f: [1300, 3000], q: 1.1, vol: 0.13, env: RISE });
    }
    // The water rises.
    s.noise(s.f(0.42), s.f(0.56), { f: [900, 1500, 1100, 1700, 1300], q: 0.8, vol: 0.13, env: [0, 0.6, 1, 0.9, 1, 0] });
    s.bubbles(s.f(0.46), s.f(0.5), 20, 0.1);
  },
  // King: a growl, RAAH, three blows on the table that make his crown ring, and a kettle about to burst
  angry: (s) => {
    s.voice(s.f(0.07), s.f(0.17), [82, 92, 112, 150], { vol: 0.46, mouth: ['u', 'u', 'o'], size: 1.15, rough: 0.65, rate: 30, env: [0, 0.5, 0.8, 1, 0] });
    for (const [at, len, p, v] of [[0.245, 0.24, 175, 1], [0.535, 0.12, 190, 0.9], [0.695, 0.22, 184, 1]] as const) {
      s.voice(s.f(at), s.f(len), [p, p * 1.32, p * 1.22, p * 1.05, p * 0.75], { vol: 0.5 * v, mouth: ['o', 'a', 'a', 'o'], size: 1.12, rough: 0.5, rate: 46, breath: 0.15, env: [0.4, 1, 0.95, 0.75, 0.35, 0] });
    }
    for (const [i, at] of [0.4, 0.56, 0.72].entries()) {
      s.thud(s.f(at), 1.1, 0.62);
      s.metal(s.f(at) + 60, 1480 + i * 130, 300, 0.09);
      for (let n = 0; n < 3; n++) s.coin(s.f(at) + 50 + n * 55, 0.05, rnd(-0.4, 0.4));
    }
    for (let at = 0.24; at < 0.88; at += 0.075) s.noise(s.f(at), 210, { kind: 'highpass', f: [2600, 4200, 3000], vol: 0.1, env: [0.2, 1, 0.4, 0], pan: Math.round(at * 13.4) % 2 ? 0.5 : -0.5 });
    s.tone(s.f(0.26), s.f(0.64), [1500, 1900, 2150, 2250, 1700], { vol: 0.045, vib: [13, 45], env: [0, 0.6, 1, 0.9, 0] });
  },
  // Peasant: clink, hey! clink, hey! clink, HEYYY! with the whole tavern
  cheers: (s) => {
    s.whoosh(s.f(0.03), 260, 0.14, 900);
    const hey = (at: number, len: number, v: number) => {
      for (const p of [172, 215, 236, 262]) s.voice(s.f(at) + rnd(0, 18), len, [p, p * 1.22, p * 1.14, p * 0.84], { vol: 0.24 * v, mouth: ['e', 'a', 'i'], rough: 0.25, rate: 50, breath: 0.2, env: [0.3, 1, 0.9, 0.35, 0], pan: (p - 215) / 90 });
    };
    for (const at of [0.2, 0.44, 0.68]) {
      s.metal(s.f(at), 2050, 520, 0.2);
      s.metal(s.f(at) + 9, 2740, 380, 0.12, 0.2);
      s.knock(s.f(at), 640, 0.4);
      s.splash(s.f(at) + 25, 0.35, 0.16);
    }
    hey(0.255, 300, 0.85);
    hey(0.495, 300, 0.9);
    hey(0.735, 720, 1);
    for (const n of [0, 4, 7, 12]) s.tone(s.f(0.735), 760, semi(semi(D4, 3), n), { type: 'square', vol: 0.05, env: [0.4, 1, 0.8, 0.5, 0], low: [900, 2200, 1300], vib: [6, 10], wet: 0.25 });
  },
  // Queen: the fan snaps open, a small fanfare, and the court claps politely
  crown: (s) => {
    for (let i = 0; i < 8; i++) s.knock(s.f(0.13) + i * 14, 900 + i * 130, 0.17 + i * 0.02, -0.3 + i * 0.05);
    s.noise(s.f(0.13) + 112, 90, { f: [2600, 1500], q: 0.8, vol: 0.6, pan: -0.2 });
    const root = semi(D4, 3);
    s.brass(s.f(0.215), 120, root, [0, 4, 7], 0.17);
    s.brass(s.f(0.26), 120, root, [0, 4, 7], 0.17);
    s.brass(s.f(0.305), 720, root, [0, 5, 9, 12], 0.2);
    s.brass(s.f(0.53), 620, root, [-1, 4, 7, 12], 0.16);
    // Applause: many pairs of hands, none in time.
    for (let i = 0; i < 95; i++) {
      const at = rnd(0.24, 0.97);
      const loud = Math.min(1, (at - 0.2) * 6, (1 - at) * 7);
      s.noise(s.f(at), 34, { f: [rnd(900, 2100)], q: 1.3, vol: rnd(0.14, 0.34) * loud, pan: rnd(-0.7, 0.7), wet: 0.2 });
    }
    // The gleams on her crown.
    for (const [i, at] of [0.24, 0.42, 0.55, 0.76, 0.84].entries()) s.tone(s.f(at) + 40, 420, semi(root * 8, [0, 7, 4, 12, 7][i]!), { vol: 0.055, wet: 0.5 });
  },
  // Troll: snores in, whistles out, twice; the bubble at his nose creaks as it swells; pop! Huh?!
  sleep: (s) => {
    for (const [at, len, v] of [[0.18, 0.15, 0.85], [0.49, 0.13, 1]] as const) {
      s.voice(s.f(at), s.f(len), [72, 80, 92, 104], { vol: 0.5 * v, mouth: ['o', 'a'], size: 1.35, rough: 0.8, rate: 27, breath: 0.3, env: [0, 0.6, 0.9, 1, 0] });
      s.noise(s.f(at), s.f(len), { f: [420, 700, 1150], q: 1.6, vol: 0.34 * v, env: RISE });
    }
    for (const [at, len, hz] of [[0.35, 0.12, 1250], [0.65, 0.18, 1400]] as const) {
      s.tone(s.f(at), s.f(len), [hz, hz * 1.12, hz * 0.86, hz * 0.6], { vol: 0.13, vib: [6, 40], env: [0, 0.8, 1, 0.7, 0], wet: 0.3 });
      s.noise(s.f(at), s.f(len), { f: [1700, 900], q: 0.9, vol: 0.12, env: SWELL });
    }
    s.tone(s.f(0.69), s.f(0.15), [210, 300, 520], { type: 'triangle', vol: 0.12, env: RISE, vib: [19, 40] });
    s.knock(s.f(0.845), 1500, 0.6, 0.2);
    s.noise(s.f(0.845), 55, { kind: 'highpass', f: [2600], vol: 0.35, pan: 0.2 });
    s.voice(s.f(0.865), s.f(0.11), [150, 205, 290], { vol: 0.52, mouth: ['a', 'o'], size: 1.25, rough: 0.35, rate: 40, env: [0.4, 1, 0.9, 0] });
  },
  // Basilisk: on tiptoe to one side, on tiptoe to the other; a hiss; heh heh heh heh
  sneaky: (s) => {
    for (const [i, n] of [0, 3, 6, 5].entries()) {
      for (const from of [0.045, 0.325]) {
        const at = s.f(from + i * 0.038);
        s.tone(at, 130, semi(D4 / 2, n - (from > 0.1 ? 1 : 0)), { type: 'triangle', vol: 0.4, env: FADE, pan: from > 0.1 ? 0.35 : -0.35, wet: 0.25 });
        s.tone(at, 90, semi(D4 * 2, n - (from > 0.1 ? 1 : 0)), { type: 'triangle', vol: 0.12, env: FADE, pan: from > 0.1 ? 0.35 : -0.35 });
      }
    }
    s.whoosh(s.f(0.215), 170, 0.1, 700);
    s.whoosh(s.f(0.48), 280, 0.16, 800);
    s.noise(s.f(0.55), s.f(0.07), { kind: 'highpass', f: [3600, 5200, 4200], vol: 0.22, env: [0, 1, 0.7, 0] });
    for (const [i, at] of [0.62, 0.7, 0.78, 0.86].entries()) {
      const p = [150, 142, 134, 122][i]!;
      s.noise(s.f(at) - 12, 60, { f: [1700, 1100], q: 0.8, vol: 0.18 });
      s.voice(s.f(at), i === 3 ? 330 : 190, [p, p * 1.12, p * 0.86], { vol: 0.6, mouth: ['e', 'e'], size: 1.12, rough: 0.55, rate: 34, breath: 0.25, env: [0.4, 1, 0.5, 0], wet: 0.25 });
    }
    s.noise(s.f(0.94), 170, { kind: 'highpass', f: [4600, 3600], vol: 0.09, env: SWELL });
  },
  // Crusader: EEK! up with the shield, down goes the sword, and everything he wears rattles; a white flag
  scared: (s) => {
    s.voice(s.f(0.135), s.f(0.13), [420, 760, 820, 700, 520], { vol: 0.3, mouth: ['i', 'i', 'e'], size: 0.92, rough: 0.2, rate: 60, vib: [11, 60], env: [0.3, 1, 0.95, 0.6, 0] });
    s.metal(s.f(0.215), 900, 340, 0.22);
    s.knock(s.f(0.215), 380, 0.4);
    for (const [at, v] of [[0.285, 1], [0.32, 0.55], [0.345, 0.35], [0.362, 0.22]] as const) s.metal(s.f(at), rnd(1900, 2300), 300 * v + 80, 0.19 * v, -0.35);
    // Shaking: fast behind the shield, slower while he looks.
    const rattle = (from: number, to: number, step: number, v: number) => {
      for (let t = from, i = 0; t < to; t += step, i++) s.knock(s.f(t), rnd(1500, 2300), v * rnd(0.7, 1.1), i % 2 ? 0.25 : -0.25);
    };
    rattle(0.24, 0.48, 0.0125, 0.42);
    rattle(0.5, 0.7, 0.026, 0.28);
    rattle(0.73, 0.98, 0.0125, 0.32);
    s.voice(s.f(0.37), s.f(0.11), [390, 440, 380, 350], { vol: 0.24, mouth: ['u', 'i'], size: 0.92, vib: [12, 110], breath: 0.15, env: SWELL });
    s.tone(s.f(0.53), 130, [700, 940], { type: 'triangle', vol: 0.15, env: SWELL, pan: -0.3 });
    s.tone(s.f(0.61), 130, [780, 1040], { type: 'triangle', vol: 0.15, env: SWELL, pan: 0.3 });
    s.voice(s.f(0.695), s.f(0.045), [520, 780], { vol: 0.4, mouth: ['i', 'i'], size: 0.92, env: [0.5, 1, 0] });
    s.metal(s.f(0.72), 900, 260, 0.15);
    s.whoosh(s.f(0.77), 220, 0.14, 1100, -0.4);
    for (let i = 0; i < 5; i++) s.flap(s.f(0.82 + i * 0.034), 0.2, 700);
    s.voice(s.f(0.84), s.f(0.12), [420, 380, 330, 270], { vol: 0.24, mouth: ['i', 'u'], size: 0.92, vib: [10, 90], env: SWELL });
  },
  // Minotaur: a sorry moo, a sniff, a flower; hm? and a deep bow
  sorry: (s) => {
    s.noise(s.f(0.07), s.f(0.045), { f: [700, 1700], q: 0.9, vol: 0.2, env: RISE });
    s.voice(s.f(0.13), s.f(0.24), [150, 176, 160, 132, 108, 98], { vol: 0.52, mouth: ['u', 'o', 'u'], size: 1.35, rough: 0.12, rate: 26, breath: 0.08, vib: [5, 28], env: [0, 0.8, 1, 0.8, 0.5, 0], wet: 0.25 });
    for (const at of [0.385, 0.42]) s.noise(s.f(at), 85, { f: [1400, 3000], q: 1.2, vol: 0.2, env: RISE });
    s.run(s.f(0.46), 70, D4 * 2, [0, 4, 7, 12], { vol: 0.15, len: 480, wet: 0.4 });
    s.voice(s.f(0.56), s.f(0.13), [128, 122, 150, 188], { vol: 0.5, mouth: ['u', 'u'], size: 1.3, breath: 0.04, env: [0, 0.8, 0.9, 1, 0] });
    s.voice(s.f(0.755), s.f(0.17), [146, 138, 116, 98], { vol: 0.52, mouth: ['u', 'o', 'u'], size: 1.35, breath: 0.08, vib: [5, 20], env: SWELL });
    for (const [i, at] of [0.76, 0.83, 0.93].entries()) s.tone(s.f(at), 620, semi(D4, [9, 7, 12][i]!), { type: 'triangle', vol: 0.14, env: FADE, wet: 0.4 });
    s.metal(s.f(0.79), 2100, 200, 0.05);
  },
  // Hydra: uh-uh (left), uh-uh (right), NO NO NO (middle), each with its stamp; then all three
  nope: (s) => {
    const uh = (at: number, len: number, p: number, vol: number, pan: number) => s.voice(s.f(at), s.f(len), [p, p * 1.1, p * 0.8], { vol, mouth: ['a', 'o'], size: 230 / (p + 60) + 0.25, rough: 0.35, rate: 42, breath: 0.1, env: [0.6, 1, 0.7, 0], pan });
    const buzz = (at: number, hz: number, len: number, pan: number) => s.tone(s.f(at), len, [hz, hz * 0.96], { type: 'square', vol: 0.11, env: [1, 0.9, 0.8, 0], low: [1500, 900], pan });
    uh(0.075, 0.06, 262, 0.46, -0.45);
    uh(0.155, 0.075, 208, 0.46, -0.45);
    uh(0.29, 0.06, 236, 0.46, 0.45);
    uh(0.37, 0.075, 186, 0.46, 0.45);
    for (const [at, pan] of [[0.1, -0.45], [0.31, 0.45]] as const) {
      s.knock(s.f(at + 0.03), 300, 0.45, pan);
      buzz(at + 0.03, 196, 150, pan);
    }
    s.thud(s.f(0.56), 0.9, 0.5);
    buzz(0.56, 131, 300, 0);
    for (const [at, p] of [[0.495, 142], [0.57, 128], [0.64, 112]] as const) uh(at, 0.07, p, 0.58, 0);
    for (const [at, d] of [[0.775, 1], [0.865, 0.84]] as const) {
      for (const [p, pan] of [[246, -0.45], [208, 0.45], [131, 0]] as const) uh(at, d < 1 ? 0.11 : 0.075, p * d, 0.36, pan);
      buzz(at, 147 * d, 210, 0);
    }
  },
  // Sphinx: the glasses fall, clack; a gleam; and he has a tune of his own
  cool: (s) => {
    s.tone(s.f(0.09), s.f(0.145), [1900, 1300, 520], { vol: 0.13, env: [0, 0.6, 1, 0.8] });
    s.knock(s.f(0.24), 620, 0.55);
    s.knock(s.f(0.24) + 22, 1350, 0.35);
    // Bass and fingers, on the beat he nods to.
    const beat = 0.068;
    [0, 0, 10, 12, 0, 7, 10, 5, 3, 0].forEach((n, i) => {
      const at = s.f(0.34 + i * beat);
      const hz = semi(D4 / 4, n);
      s.tone(at, 210, [hz, hz * 0.99], { type: 'sawtooth', vol: 0.4, low: [900, 380], env: [1, 0.85, 0.5, 0] });
      s.tone(at, 180, hz * 2, { type: 'triangle', vol: 0.26, env: FADE });
      if (i % 2) {
        s.noise(at, 42, { f: [2300], q: 1.4, vol: 0.55, pan: 0.25, wet: 0.35 });
        s.knock(at, 1750, 0.24, 0.25);
      } else s.noise(at, 30, { kind: 'highpass', f: [7000], vol: 0.07 });
    });
    for (const at of [0.36, 0.9]) s.run(s.f(at), 34, D4 * 4, [0, 7, 12, 16], { vol: 0.09, len: 420, wet: 0.5 });
    // Down slide the glasses: hm-hmm; and back up.
    s.voice(s.f(0.655), s.f(0.15), [196, 176, 164, 208], { vol: 0.4, mouth: ['u', 'u'], size: 1.02, breath: 0.04, vib: [5, 14], env: [0, 1, 0.8, 1, 0] });
    s.knock(s.f(0.835), 1100, 0.3);
  },
  // Gnome: off with his hat; the bird he keeps there sings twice; mm-hm, he bows; it sings on; hat back on, ting
  thanks: (s) => {
    s.whoosh(s.f(0.1), 330, 0.2, 1000, 0.3);
    s.tone(s.f(0.17), 150, [520, 1250], { type: 'triangle', vol: 0.18, env: SWELL });
    const chirp = (at: number, hz: number, pan: number) => {
      s.tone(s.f(at), 75, [hz, hz * 1.35, hz * 1.1], { vol: 0.17, env: [0.3, 1, 0], pan, wet: 0.35 });
      s.tone(s.f(at) + 85, 95, [hz * 1.15, hz * 1.55, hz * 1.2], { vol: 0.17, env: [0.3, 1, 0], pan, wet: 0.35 });
    };
    [2350, 2640, 2350, 2640, 3140].forEach((hz, i) => chirp([0.32, 0.4, 0.64, 0.7, 0.76][i]!, hz, -0.1));
    s.voice(s.f(0.485), s.f(0.055), [212, 222, 206], { vol: 0.58, mouth: ['u', 'e'], size: 0.9, breath: 0.06, env: [0.2, 1, 0.8, 0] });
    s.voice(s.f(0.55), s.f(0.12), [252, 282, 266, 232], { vol: 0.62, mouth: ['a', 'e', 'i'], size: 0.9, breath: 0.06, vib: [6, 18], env: [0.2, 1, 0.9, 0.5, 0] });
    for (const [i, n] of [0, 4, 7, 12].entries()) s.tone(s.f(0.485 + i * 0.036), 700, semi(D4, n), { type: 'triangle', vol: 0.15, env: FADE, wet: 0.35 });
    s.whoosh(s.f(0.83), 210, 0.15, 800, 0.2);
    s.thud(s.f(0.89), 0.35, 0.3);
    s.bell(s.f(0.945), D4 * 4, 420, 0.12);
  },
  // Dragon: all the air there is, and ROAR; the floor burns; snap, and two puffs
  fire: (s) => {
    s.noise(s.f(0.03), s.f(0.17), { f: [380, 900, 2300], q: 0.9, vol: 0.34, env: RISE });
    s.voice(s.f(0.215), s.f(0.56), [92, 138, 128, 134, 118, 104, 78], { vol: 0.5, mouth: ['o', 'a', 'a', 'a', 'o'], size: 1.5, rough: 0.7, rate: 31, breath: 0.35, env: [0.4, 1, 0.9, 0.95, 0.8, 0.55, 0] });
    s.thud(s.f(0.22), 1.2, 0.55);
    s.fire(s.f(0.23), s.f(0.68), 0.5);
    s.noise(s.f(0.23), s.f(0.57), { f: [600, 1500, 1100, 1300, 700], q: 0.6, vol: 0.3, env: [0.3, 1, 0.8, 0.9, 0.6, 0] });
    s.knock(s.f(0.815), 330, 0.6);
    s.knock(s.f(0.815) + 15, 720, 0.35);
    for (const [i, at] of [0.85, 0.91].entries()) s.noise(s.f(at), 150, { f: [1300, 600], q: 0.8, vol: 0.2, env: SWELL, pan: i ? 0.35 : 0.2 });
  },
};

/** Makes the emotes equally loud, about like the King's card, measured as a small speaker plays them. */
const LEVEL: Record<Emote, number> = { laugh: 0.56, love: 0.54, wow: 0.49, think: 0.5, cry: 0.49, angry: 0.42, cheers: 0.68, crown: 1,
  sleep: 0.72, sneaky: 0.74, scared: 0.51, sorry: 0.55, nope: 0.53, cool: 0.46, thanks: 0.69, fire: 0.45,
};

/** Writes an emote's sound into any audio graph, from `start` seconds of its clock. */
export function scoreEmote(ctx: BaseAudioContext, out: AudioNode, emote: Emote, start: number, pan = 0): Snd {
  const s = new Snd(ctx, out, { id: `emote-${emote}`, kind: 'jester' }, start, LEVEL[emote], pan, actClock(emote));
  SCORES[emote](s);
  return s;
}

/** Plays an emote's sound; its act starts now. `el`: heard from there. Returns a function that cuts it short. */
export function emoteSound(emote: Emote, el?: Element | null): () => void {
  const a = audio();
  if (!a || a.ctx.state !== 'running' || getSoundSettings().muted || !chatPrefs().emoteSounds) return () => {};
  const r = el?.getBoundingClientRect();
  const pan = r?.width ? Math.max(-0.45, Math.min(0.45, ((r.left + r.width / 2) / window.innerWidth - 0.5) * 0.9)) : 0;
  const s = scoreEmote(a.ctx, a.out, emote, a.ctx.currentTime + 0.01, pan);
  duckMusic(0.5, s.ms / 1000);
  return () => s.stop();
}
