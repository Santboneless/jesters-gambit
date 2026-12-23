// What the Clockwork Court sounds like: ticking, steam, valves and springs, on the clock of its moves (fx/cardsounds.ts).
import { D4, FADE, RISE, SWELL, beats, rnd, semi } from '../../fx/cardsounds.ts';
import type { Snd } from '../../fx/cardsounds.ts';

export const tick = (s: Snd, at: number, vol: number, high = true, pan = 0) => { s.noise(at, 16, { f: [high ? 5200 : 3400], q: 3, vol: vol * 1.6, pan }); s.tone(at, 34, high ? 2350 : 1650, { type: 'triangle', vol: vol * 0.5, pan }); };
/** A ratchet: clicks that come faster (or slower). */
export const ratchet = (s: Snd, from: number, to: number, n: number, vol: number, pow = 0.8, pan = 0) => { for (let i = 0; i < n; i++) tick(s, from + (to - from) * (i / n) ** pow, vol * rnd(0.8, 1.1), i % 2 === 0, pan); };
export const hiss = (s: Snd, at: number, dur: number, vol: number, pan = 0) => { s.noise(at, dur, { kind: 'highpass', f: [2600, 4200, 3200], vol, env: [0.6, 1, 0.6, 0.25, 0], pan }); s.noise(at, dur * 0.8, { f: [1500, 900], q: 0.6, vol: vol * 0.6, env: FADE, pan }); };
export const boing = (s: Snd, at: number, hz: number, dur: number, vol: number, pan = 0) => { s.tone(at, dur, [hz, hz * 1.9, hz * 1.5, hz * 1.7, hz * 1.55], { type: 'triangle', vol, vib: [17, 130], env: [1, 0.8, 0.5, 0.25, 0], pan }); s.tone(at, dur * 0.7, [hz * 2.7, hz * 3.4], { vol: vol * 0.3, vib: [21, 160], pan }); };
/** A steam whistle: three pipes that take a moment to find their note. */
export const whistle = (s: Snd, at: number, dur: number, root: number, vol: number) => { for (const n of [0, 3, 7]) s.tone(at, dur, [semi(root, n - 1.4), semi(root, n), semi(root, n), semi(root, n - 0.6)], { type: 'square', vol: vol * 0.24, env: [0.2, 1, 0.95, 0.8, 0], low: [1800, 3200, 2600], vib: [6, 10], wet: 0.4 }); s.noise(at, dur, { f: [root * 5], q: 2, vol: vol * 0.5, env: SWELL, wet: 0.3 }); };

export const SOUNDS: Record<string, (s: Snd) => void> = {
  // Mouse: the key ratchets round, squeak, and a clockwork scurry that runs down
  1: (s) => {
    ratchet(s, s.f(0.1), s.f(0.4), 17, 0.2, 0.9, 0.3);
    boing(s, s.hit, 330, 260, 0.26);
    for (let i = 0; i < 3; i++) s.tone(s.hit + 30 + i * 85, 70, [1900, 2700, 2100], { vol: 0.13, env: [0.4, 1, 0] });
    for (let i = 0; i < 22; i++) { const t = s.hit + s.f(0.42) * (i / 22) ** 1.25; tick(s, t, 0.15 * (1 - i / 34), i % 2 === 0, Math.sin(i * 0.9) * 0.5); s.knock(t, 900 - i * 14, 0.07, Math.sin(i * 0.9) * 0.5); }
    s.tone(s.f(0.86), 120, [1700, 1200], { vol: 0.09, env: [0.6, 1, 0] });
  },
  // Sweep: the brush scrapes up the flue, foomp, and a whistled bar of a tune
  2: (s) => {
    s.noise(s.f(0.24), s.hit - s.f(0.24), { f: [900, 1500, 3000], q: 0.9, vol: 0.42, env: RISE });
    s.thud(s.hit, 0.8, 0.42);
    s.noise(s.hit, 420, { kind: 'lowpass', f: [900, 420, 200], vol: 0.62, env: [1, 0.6, 0.3, 0.1, 0] });
    s.whoosh(s.f(0.55), 170, 0.26, 900, 0.2);
    s.noise(s.f(0.6), 260, { kind: 'lowpass', f: [800, 260], vol: 0.36 });
    [0, 4, 7, 12, 9].forEach((n, i) => s.tone(s.f(0.56) + i * 88, 82, [semi(s.maj * 4, n) * 0.97, semi(s.maj * 4, n)], { vol: 0.1, vib: [7, 14], wet: 0.4, env: [0.3, 1, 0.8, 0] }));
    s.noise(s.hit + 80, s.f(0.4), { from: 'crackle', f: [2600, 1200], q: 0.7, vol: 0.32 });
  },
  // Stoker: the shovel digs in, heave, and the furnace swallows it with a roar
  3: (s) => {
    s.noise(s.f(0.14), 220, { from: 'crackle', f: [2400, 1500], q: 0.8, vol: 0.9, env: SWELL, pan: 0.3 });
    s.metal(s.f(0.16), 620, 160, 0.12, 0.3);
    s.voice(s.hit - 90, 240, [120, 176, 148, 96], { vol: 0.5, mouth: ['u', 'o', 'a'], rough: 0.4, rate: 42, breath: 0.25, size: 1.1 });
    s.whoosh(s.hit - 110, 200, 0.5, 620, -0.1);
    s.metal(s.hit, 480, 320, 0.2);
    for (let i = 0; i < 8; i++) s.knock(s.hit + 120 + i * 26, rnd(180, 420), 0.18, -0.4);
    s.thud(s.hit + 230, 1.3, 0.55);
    s.fire(s.hit + 190, 760, 0.62);
  },
  // Marksman: a cog clicks into place, silence, a crack that rolls away over the roofs, and the empty shell
  4: (s) => {
    tick(s, s.f(0.18), 0.3, false); tick(s, s.f(0.22), 0.34); s.tone(s.f(0.3), 160, [1400, 2100], { vol: 0.05 });
    s.noise(s.hit, 60, { kind: 'highpass', f: [900], vol: 1.05 });
    s.thud(s.hit, 1, 0.62);
    s.noise(s.hit + 14, 760, { f: [2400, 700, 340], q: 0.5, vol: 0.5, env: [1, 0.35, 0.28, 0.12, 0], wet: 0.6, pan: 0.4 });
    s.tone(s.hit + 6, 420, [3600, 1100], { vol: 0.09, env: [0.8, 0.5, 0.2, 0], pan: 0.7 });
    [0, 110, 190, 250].forEach((d, i) => s.coin(s.hit + 330 + d, 0.09 - i * 0.017, -0.4, 2900 + i * 130));
    s.metal(s.f(0.76), 900, 130, 0.12);
  },
  // Watchmaker: it ticks, faster and faster, stops dead, and strikes
  5: (s) => {
    tick(s, s.f(0.04), 0.26); tick(s, s.f(0.12), 0.26, false); s.metal(s.f(0.2), 1500, 140, 0.13);
    ratchet(s, s.f(0.23), s.hit - 30, 30, 0.17, 0.62);
    s.tone(s.f(0.24), s.hit - s.f(0.24), [180, 260, 520], { type: 'triangle', vol: 0.12, env: RISE });
    s.bell(s.hit, s.maj, 1500, 0.42);
    s.bell(s.hit + 8, s.maj * 3, 700, 0.12);
    s.choir(s.hit, s.f(0.42), s.maj, [0, 7, 14], 0.07, { mouth: ['u', 'u'] });
    tick(s, s.f(0.8), 0.22); tick(s, s.f(0.88), 0.22, false); tick(s, s.f(0.96), 0.2);
  },
  // Chemist: glug, a drop, it holds its breath, and bang; she laughs
  6: (s) => {
    s.bubbles(60, s.hit - 60, 13, 0.13, -0.3);
    for (const [a, hz] of [[0.31, 520], [0.35, 640], [0.39, 800]] as const) s.tone(s.f(a), 70, [hz, hz * 1.8], { vol: 0.2, env: [0.6, 1, 0], pan: -0.2 });
    s.tone(s.f(0.4), s.hit - s.f(0.4), [500, 1800], { type: 'triangle', vol: 0.14, env: RISE });
    s.thud(s.hit, 1.5, 0.66); s.noise(s.hit, 420, { f: [2600, 900, 400], q: 0.5, vol: 0.7, env: FADE, wet: 0.3 });
    for (let i = 0; i < 7; i++) s.tone(s.hit + 60 + i * rnd(24, 44), 150, rnd(2600, 5200), { type: 'triangle', vol: 0.06, pan: rnd(-0.6, 0.6) });
    s.laugh(beats(s, 0.6, 0.86, 5), 420, 74, { vol: 0.5, size: 0.84, mouth: ['e', 'a'], drop: 1.03 });
    s.bubbles(s.hit + 200, 600, 12, 0.13);
  },
  // Cyclist: spokes whirr, the bell, ring ring, and the wheel comes down
  7: (s) => {
    for (let i = 0; i < 26; i++) s.noise(s.f(0.08) + s.f(0.46) * (i / 26) ** 0.7, 20, { f: [2600 + i * 60], q: 2.4, vol: 0.18 + i * 0.006, pan: -0.3 + i * 0.02 });
    s.tone(s.f(0.1), s.f(0.42), [150, 260, 420], { type: 'sawtooth', vol: 0.09, env: RISE, low: [500, 1600] });
    s.whoosh(s.hit - 120, 260, 0.42, 900, 0.2);
    for (const d of [0, 70, 210, 280]) s.metal(s.hit + 30 + d, 2100, 300, 0.12, 0.2);
    s.voice(s.f(0.62), 210, [210, 262, 236], { vol: 0.36, mouth: ['o', 'a'], breath: 0.15 });
    s.thud(s.f(0.75), 0.7, 0.4); s.metal(s.f(0.75), 700, 180, 0.13);
    for (let i = 0; i < 9; i++) tick(s, s.f(0.77) + i * (22 + i * 5), 0.08, i % 2 === 0);
  },
  // Diver: slow breath through the hose, the lamp clunks on, and the harpoon goes
  8: (s) => {
    s.noise(s.f(0.03), s.f(0.2), { f: [500, 1100, 700], q: 2, vol: 0.4, env: SWELL }); s.bubbles(s.f(0.14), 420, 10, 0.15, 0.2);
    s.knock(s.f(0.24), 420, 0.26); s.knock(s.f(0.31), 520, 0.32); s.tone(s.f(0.31), s.f(0.5), [196, 198], { type: 'sawtooth', vol: 0.06, env: [0.3, 1, 0.9, 0.7, 0], low: [700], vib: [9, 8] });
    s.noise(s.hit - 20, 260, { f: [3200, 1400, 600], q: 0.8, vol: 0.62, env: FADE });
    s.thud(s.hit, 0.9, 0.46); s.metal(s.hit + 10, 820, 420, 0.17);
    s.splash(s.hit + 40, 1, 0.38, 0.2);
    s.noise(s.f(0.74), s.f(0.2), { f: [900, 500], q: 2, vol: 0.32, env: SWELL }); s.bubbles(s.f(0.76), 330, 8, 0.12, 0.2);
  },
  // Boiler: the pressure climbs with a rising note, rivets rattle, the valve screams, and the fist falls
  9: (s) => {
    s.tone(s.f(0.1), s.hit - s.f(0.1), [70, 100, 160, 260], { type: 'sawtooth', vol: 0.26, env: RISE, low: [260, 1500], vib: [13, 40] });
    s.tone(s.f(0.3), s.hit - s.f(0.3), [900, 1500, 2600], { type: 'square', vol: 0.07, env: RISE, vib: [11, 30] });
    for (let i = 0; i < 20; i++) s.metal(s.f(0.2) + (s.hit - s.f(0.22)) * (i / 20) ** 0.7, rnd(500, 1100), 60, 0.05 + i * 0.004, rnd(-0.5, 0.5));
    for (const t of beats(s, 0.14, 0.42, 5)) hiss(s, t, 120, 0.2, rnd(-0.5, 0.5));
    s.thud(s.hit, 2, 0.8); s.metal(s.hit, 210, 700, 0.3);
    hiss(s, s.hit + 20, 760, 0.62); s.debris(s.hit + 90, 460, 0.18);
    s.voice(s.hit - 60, 520, [66, 92, 78, 50], { vol: 0.5, mouth: ['o', 'a', 'o'], size: 1.5, rough: 0.9, rate: 31 });
  },
  // Surgeon: joint by joint the arm whirrs out, snip, snip, and a squirt
  10: (s) => {
    for (const [a, hz] of [[0.14, 210], [0.25, 280], [0.36, 370]] as const) { s.tone(s.f(a), s.f(0.09), [hz, hz * 1.5, hz * 1.4], { type: 'sawtooth', vol: 0.15, env: [0.5, 1, 0.8, 0], low: [900, 2400], pan: 0.3 }); s.metal(s.f(a + 0.09), hz * 4, 90, 0.12, 0.3); }
    s.tone(0, s.f(0.9), [s.min / 2, s.min / 2], { type: 'triangle', vol: 0.12, env: SWELL }); s.tone(s.f(0.1), s.f(0.8), [semi(s.min / 2, 6), semi(s.min / 2, 6)], { type: 'triangle', vol: 0.08, env: SWELL });
    s.whoosh(s.hit - 90, 150, 0.5, 1500);
    for (const at of [s.hit, s.f(0.68)]) { s.metal(at, 2300, 240, 0.24, -0.2); s.noise(at, 40, { kind: 'highpass', f: [5200], vol: 0.6, pan: -0.2 }); }
    s.noise(s.hit + 60, 240, { f: [4200, 2600], q: 1.8, vol: 0.34, env: [0.8, 1, 0.4, 0], pan: -0.3 });
    s.voice(s.f(0.72), 330, [92, 104, 84], { vol: 0.34, mouth: ['u', 'e'], rough: 0.6, rate: 44, breath: 0.5 });
  },
  // Baroness: a click, the parasol springs open and begins to hum, and a little run on a glass piano
  11: (s) => {
    tick(s, s.f(0.27), 0.3, false);
    s.noise(s.hit - 60, 170, { f: [700, 2100, 900], q: 0.8, vol: 0.62, env: [0.2, 1, 0.4, 0] }); boing(s, s.hit, 260, 210, 0.13); s.thud(s.hit, 0.4, 0.24);
    s.tone(s.hit, s.f(0.5), [s.maj, s.maj * 1.005, s.maj], { type: 'triangle', vol: 0.12, vib: [15, 34], env: [0.3, 1, 0.9, 0.7, 0] });
    s.run(s.hit + 60, 62, s.maj * 2, [0, 4, 7, 11, 12, 16, 19, 24], { vol: 0.12, len: 360, wet: 0.5 });
    ratchet(s, s.hit + 50, s.f(0.84), 18, 0.055, 1);
    s.voice(s.f(0.62), 240, [420, 520, 470, 390], { vol: 0.24, mouth: ['a', 'o'], size: 0.82, breath: 0.25 });
  },
  // Tycoon: bang goes the cane, coins, and the whistle: all aboard
  12: (s) => {
    s.whoosh(s.hit - 120, 140, 0.42, 700);
    s.thud(s.hit, 1.4, 0.62); s.knock(s.hit, 240, 0.4, 0.2); s.metal(s.hit, 560, 420, 0.16, 0.2);
    whistle(s, s.hit + 50, 430, s.maj, 0.62);
    for (let i = 0; i < 16; i++) s.coin(s.hit + 60 + i * rnd(30, 46), 0.09 * (1 - i / 24), rnd(-0.6, 0.6));
    hiss(s, s.hit + 40, 420, 0.32);
    s.laugh(beats(s, 0.7, 0.88, 3), 132, 105, { vol: 0.55, size: 1.25, rough: 0.35, mouth: ['o', 'a'] });
    s.coin(s.f(0.76), 0.12, 0.2, 3300);
  },
  // Locomotive: chuff, chuff, chuff-chuff-chuff, the whistle screams, and the jaws open
  13: (s) => {
    for (let i = 0; i < 9; i++) { const t = s.f(0.08 + 0.42 * (i / 9) ** 0.6); s.noise(t, 130, { f: [i % 2 ? 900 : 1300, 500], q: 0.7, vol: 0.4 + i * 0.03, env: [0.8, 1, 0.3, 0] }); s.thud(t, 0.5, 0.18 + i * 0.02); s.metal(t + 40, 420, 70, 0.07); }
    s.tone(s.f(0.2), s.hit - s.f(0.2), [55, 74, 98], { type: 'sawtooth', vol: 0.26, env: RISE, low: [220, 900] });
    whistle(s, s.hit - 190, 620, s.min * 1.5, 0.78);
    s.thud(s.hit, 2.2, 0.78); s.metal(s.hit, 160, 900, 0.3); hiss(s, s.hit, 700, 0.5);
    s.voice(s.hit - 20, s.f(0.42), [58, 98, 88, 76, 48], { vol: 0.52, mouth: ['o', 'a', 'a', 'o'], size: 1.7, rough: 0.95, rate: 29, breath: 0.35 });
    s.fire(s.hit, s.f(0.38), 0.5);
    for (let i = 0; i < 10; i++) { const t = s.hit + 70 + i * 62; s.noise(t, 60, { f: [1100, 500], q: 0.8, vol: 0.28, env: [0.8, 1, 0] }); s.knock(t, 190, 0.16, i % 2 ? 0.5 : -0.5); }
  },
  // Triplets: the fuse fizzes, pop goes the first, pop goes the second, a long breath in, and the big one
  17: (s) => {
    s.noise(40, s.hit - 60, { kind: 'highpass', f: [3600, 5200], vol: 0.16, env: [0.7, 1, 0.8, 1, 0] }); s.noise(40, s.hit - 60, { from: 'crackle', kind: 'highpass', f: [2600], vol: 0.3, env: [1, 1, 1, 0] });
    const pop = (at: number, p: number, pan: number) => { s.voice(at - 150, 130, [p * 0.9, p * 1.3], { vol: 0.24, mouth: ['e', 'a'], size: 0.8, rough: 0.3, pan }); s.noise(at, 50, { kind: 'highpass', f: [1100], vol: 0.7, pan }); s.thud(at, 0.8, 0.46); s.metal(at + 10, p * 2.2, 260, 0.13, pan); };
    pop(s.f(0.3), 330, -0.6); pop(s.f(0.44), 390, 0.6);
    s.voice(s.f(0.49), s.hit - s.f(0.5), [90, 120, 190], { vol: 0.34, mouth: ['u', 'u', 'o'], size: 1.3, breath: 0.6, rough: 0.3, env: RISE }); ratchet(s, s.f(0.48), s.hit - 20, 9, 0.1, 0.7);
    s.noise(s.hit, 70, { kind: 'highpass', f: [900], vol: 1 }); s.thud(s.hit, 2.2, 0.85); s.thunder(s.hit, 0.8, 0.4); s.metal(s.hit, 190, 800, 0.28); s.debris(s.hit + 120, 420, 0.16);
    s.metal(s.f(0.78), 520, 240, 0.16); s.thud(s.f(0.78), 0.6, 0.3);
  },
  // Pipe Viper: the valve squeaks round, a hiss that will not stop, the hood clangs open, and it strikes
  18: (s) => {
    for (const [i, t] of beats(s, 0.07, 0.4, 5).entries()) s.tone(t, 100, [900 + i * 90, 1300 + i * 110, 1000 + i * 90], { type: 'triangle', vol: 0.09, env: [0.4, 1, 0], pan: 0.2 });
    s.noise(s.f(0.1), s.hit - s.f(0.1), { kind: 'highpass', f: [2600, 5600], vol: 0.3, env: RISE }); s.tone(s.f(0.14), s.hit - s.f(0.14), [110, 165, 330], { type: 'sawtooth', vol: 0.12, env: RISE, low: [300, 1600], vib: [9, 30] });
    for (let i = 0; i < 14; i++) s.knock(s.f(0.24) + i * 24, 1500 + i * 40, 0.03 + i * 0.005, i % 2 ? 0.4 : -0.4);
    s.metal(s.f(0.46), 460, 420, 0.24); s.thud(s.hit, 1.1, 0.5); s.metal(s.hit, 260, 600, 0.2); hiss(s, s.hit, 820, 0.62);
    s.voice(s.hit - 20, s.f(0.3), [150, 118, 96, 84], { vol: 0.3, mouth: ['e', 'i'], rough: 0.8, rate: 47, breath: 0.9, size: 1.1 });
    for (const n of [0, 6]) s.tone(s.hit, s.f(0.34), [semi(s.min, n), semi(s.min, n)], { type: 'sawtooth', vol: 0.07, env: [1, 0.8, 0.6, 0], low: [500, 2000, 700], vib: [8, 30], wet: 0.3 });
    hiss(s, s.f(0.82), 240, 0.2);
  },
  // Echo: the needle drops, a crackling waltz, and then one long note that comes back
  21: (s) => {
    s.noise(0, s.f(0.94), { from: 'crackle', kind: 'highpass', f: [2200], vol: 0.3, env: [0.4, 1, 1, 0.8, 0] }); s.knock(s.f(0.15), 340, 0.2, 0.3); s.noise(s.f(0.15), 90, { f: [1800, 900], q: 1.4, vol: 0.3 });
    [0, 7, 7, -5, 7, 7].forEach((n, i) => s.tone(s.f(0.18) + i * 88, i % 3 ? 70 : 130, semi(s.min, n + (i % 3 ? 3 : -12)), { type: 'triangle', vol: i % 3 ? 0.09 : 0.18, wet: 0.3 }));
    const note = (at: number, vol: number, pan: number) => { s.voice(at, 620, [s.min * 1.88, s.min * 2, s.min * 2, s.min * 1.98], { vol, mouth: ['u', 'a', 'a', 'o'], size: 0.84, vib: [5.6, 34], breath: 0.12, wet: 0.6, pan, env: [0, 0.8, 1, 0.9, 0.5, 0] }); s.tone(at, 620, [s.min * 3.8, s.min * 4, s.min * 4], { vol: vol * 0.16, vib: [5.6, 34], env: SWELL, wet: 0.6, pan }); };
    note(s.hit - 40, 0.52, 0); note(s.hit + 170, 0.24, -0.6); note(s.hit + 330, 0.13, 0.6);
    s.choir(s.hit, s.f(0.42), s.min, [0, 3, 7, 12], 0.07, { mouth: ['u', 'o'] }); s.thud(s.hit, 0.5, 0.26);
    for (let i = 0; i < 8; i++) s.tone(s.hit + 150 + i * 62, 150, rnd(2800, 5400), { type: 'triangle', vol: 0.05, pan: rnd(-0.7, 0.7) });
    s.tone(s.f(0.9), 170, [s.min * 2, s.min * 1.1], { type: 'triangle', vol: 0.08, env: [0.6, 1, 0] });
  },
  // Timekeeper: tick, tick, faster, and then nothing at all. Bong. Everything you missed comes at once
  25: (s) => {
    ratchet(s, s.f(0.03), s.f(0.375), 26, 0.19, 0.62); s.tone(s.f(0.1), s.f(0.28), [160, 240, 480], { type: 'triangle', vol: 0.13, env: RISE });
    s.metal(s.f(0.38), 1300, 90, 0.2); s.tone(s.f(0.39), s.f(0.2), [2349, 2349], { vol: 0.035, env: SWELL, wet: 0.5 });
    s.bell(s.hit, s.maj / 2, 1300, 0.6); s.bell(s.hit + 6, s.maj, 1000, 0.3); s.thud(s.hit, 1.9, 0.72); s.noise(s.hit, 420, { f: [2400, 800, 350], q: 0.5, vol: 0.5, env: FADE, wet: 0.4 });
    s.choir(s.hit, s.f(0.36), s.maj, [-12, 0, 7, 12], 0.09, { mouth: ['a', 'o'] });
    ratchet(s, s.hit + 40, s.f(0.9), 34, 0.13, 1.35); for (let i = 0; i < 9; i++) s.metal(s.hit + 50 + i * 48, rnd(600, 1900), 120, 0.07, rnd(-0.7, 0.7));
    s.bell(s.f(0.8), s.maj, 600, 0.18); tick(s, s.f(0.93), 0.22); tick(s, s.f(0.98), 0.18, false);
  },
  // Inventor: four arms click into place, the sphere hums higher and higher, and it works
  wizard: (s) => {
    for (const [i, a] of [0.24, 0.27, 0.3, 0.33].entries()) { s.metal(s.f(a), 700 + i * 180, 170, 0.14, i % 2 ? 0.5 : -0.5); hiss(s, s.f(a), 90, 0.16, i % 2 ? 0.5 : -0.5); }
    ratchet(s, s.f(0.08), s.f(0.34), 16, 0.12, 0.7);
    s.tone(60, s.hit - 70, [73, 98, 147, 294], { type: 'sawtooth', vol: 0.2, env: RISE, low: [200, 2200], vib: [12, 20] });
    s.tone(s.f(0.2), s.hit - s.f(0.21), [294, 440, 1175], { type: 'square', vol: 0.06, env: RISE });
    for (let t = s.f(0.26); t < s.hit - 60; t += 92) s.zap(t, 60, 0.13, rnd(-0.6, 0.6));
    s.thud(s.hit, 2.1, 0.8); s.thunder(s.hit, 1.4, 0.55); s.zap(s.hit, 260, 0.5);
    s.choir(s.hit, s.f(0.46), D4, [-12, 0, 4, 7, 12, 16], 0.15, { mouth: ['o', 'a', 'a', 'o'], env: [0.4, 1, 1, 0.8, 0.5, 0] });
    s.brass(s.hit + 70, 760, D4, [-12, -5, 0, 4], 0.22); // EUREKA!
    s.run(s.hit + 50, 46, D4 * 2, [0, 4, 7, 12, 16, 19, 24, 28], { type: 'square', vol: 0.045, len: 240 });
    for (let i = 0; i < 9; i++) s.zap(s.hit + 110 + i * 74, 70, 0.15, i % 2 ? 0.6 : -0.6);
    for (let i = 0; i < 7; i++) s.metal(s.hit + 420 + i * rnd(40, 90), rnd(900, 2200), 140, 0.06, rnd(-0.6, 0.6));
  },
  // Automaton: a tune-box plays, trips over a note, ping, and everything it has goes boing
  jester: (s) => {
    [0, 7, 4, 7, 0, 7, 4].forEach((n, i) => s.tone(s.f(0.03) + i * 92, 210, semi(D4 * 4, n - (i > 5 ? 1.2 : 0)), { type: 'triangle', vol: 0.12, wet: 0.3 }));
    ratchet(s, s.f(0.04), s.f(0.36), 15, 0.07, 1.2);
    s.tone(s.f(0.35), 130, [2900, 3300], { vol: 0.2, env: [1, 0.4, 0] }); // ping
    boing(s, s.hit, 175, 640, 0.44); boing(s, s.hit + 230, 240, 420, 0.24, 0.4); boing(s, s.hit + 420, 310, 340, 0.18, -0.4);
    s.thud(s.hit, 0.7, 0.36);
    for (let i = 0; i < 18; i++) { const t = s.hit + 70 + i * rnd(34, 52); if (i % 3) s.coin(t, 0.06, rnd(-0.7, 0.7), rnd(1500, 3600)); else s.metal(t, rnd(700, 1900), 130, 0.08, rnd(-0.7, 0.7)); }
    s.laugh(beats(s, 0.6, 0.68, 2), 330, 90, { vol: 0.5, size: 0.85, rough: 0.6, rate: 70, mouth: ['e', 'i'], drop: 1.3 });
    s.laugh(beats(s, 0.74, 0.87, 4), 420, 60, { vol: 0.42, size: 0.8, rough: 0.7, rate: 80, mouth: ['e', 'i'], drop: 0.84 });
    s.thud(s.f(0.9), 0.5, 0.36); s.metal(s.f(0.9), 480, 240, 0.16); tick(s, s.f(0.96), 0.2);
  },
};
/** Balanced like the old cast (see LEVEL in cardsounds.ts): from the Mouse up to the Locomotive louder, the Inventor loudest. */
export const LEVELS: Record<string, number> = { 1: 0.75, 2: 0.71, 3: 0.47, 4: 0.48, 5: 0.43, 6: 0.5, 7: 1.01, 8: 0.74, 9: 0.31, 10: 1.38, 11: 0.91, 12: 0.39, 13: 0.26, 17: 0.37, 18: 0.34, 21: 1.46, 25: 0.46, wizard: 0.62, jester: 0.56 };
