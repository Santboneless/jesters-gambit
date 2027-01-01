// What the story book sounds like (D-205): leather, paper, and very softly the place that is on the picture. In D, as the music.
import { audio, getSoundSettings } from './audio.ts';
import { air, snap, tone } from './synth.ts';
import type { A } from './synth.ts';

/**
 * `book-out`: a book is taken from the shelf. `book-open`, `book-shut`: with its cover. `book-leaf`: a page turns. `air-…`: one
 * breath of the place (HEARD in bookplan.ts), when its picture comes up; each is over after three seconds.
 */
export const BOOK_SOUNDS = ['book-out', 'book-open', 'book-leaf', 'book-shut', 'air-wind', 'air-rain', 'air-fire', 'air-steam', 'air-water', 'air-night'] as const;
export type BookSound = (typeof BOOK_SOUNDS)[number];

export function bookSound(name: BookSound, volume = 1) {
  const a = audio();
  if (!a || a.ctx.state !== 'running' || getSoundSettings().muted) return;
  const g = a.ctx.createGain();
  g.gain.value = volume;
  g.connect(a.out);
  bookNotes({ ctx: a.ctx, out: g }, name);
}

/** Paper that slides: two breaths of noise, the second one lighter. */
function rustle(a: A, at: number, long: number, vol: number) {
  air(a, at, 900, 4200, long * 0.6, vol, 0.45, 0.7);
  air(a, at + long * 0.42, 5200, 1700, long * 0.58, vol * 0.8, 0.25, 0.8);
}
/** The same into any audio graph (native/tools/sounds.mjs). */
export function bookNotes(a: A, name: BookSound) {
  switch (name) {
    case 'book-out':
      air(a, 0, 260, 900, 0.32, 0.5, 0.6, 0.7);
      snap(a, 0.3, 240, 0.12, 0.8, 0.7);
      tone(a, { type: 'sine', f0: 130, f1: 70, at: 0.3, dur: 0.16, vol: 0.1 });
      break;
    case 'book-open':
      // The clasp, the cover, the first pages.
      snap(a, 0, 2900, 0.03, 0.6, 2.2);
      tone(a, { type: 'triangle', f0: 880, dur: 0.09, vol: 0.03, attack: 0.002 });
      air(a, 0.08, 180, 620, 0.4, 0.6, 0.6, 0.8);
      rustle(a, 0.34, 0.42, 0.42);
      snap(a, 0.62, 210, 0.16, 0.8, 0.6);
      break;
    case 'book-leaf':
      rustle(a, 0, 0.46, 0.5);
      snap(a, 0.43, 700, 0.05, 0.28, 0.8);
      break;
    case 'book-shut':
      rustle(a, 0, 0.26, 0.36);
      snap(a, 0.24, 190, 0.2, 1.3, 0.6);
      tone(a, { type: 'sine', f0: 120, f1: 52, at: 0.24, dur: 0.22, vol: 0.16, attack: 0.003 });
      snap(a, 0.31, 2600, 0.025, 0.35, 2);
      break;
    case 'air-wind':
      air(a, 0, 240, 520, 1.5, 0.22, 0.6, 1.6);
      air(a, 1.1, 480, 260, 1.7, 0.18, 0.35, 1.6);
      break;
    case 'air-rain':
      for (let i = 0; i < 34; i++) snap(a, 0.08 * i + 0.05 * Math.random(), 2600 + 2400 * Math.random(), 0.03, 0.1 * Math.sin((Math.PI * (i + 1)) / 36), 1.6);
      air(a, 0, 1500, 1900, 2.7, 0.08, 0.5, 0.6);
      break;
    case 'air-fire':
      for (let i = 0; i < 13; i++) snap(a, 0.1 + 2.4 * Math.random(), 1100 + 2600 * Math.random(), 0.02 + 0.03 * Math.random(), 0.2, 1.4);
      air(a, 0, 200, 330, 2.6, 0.2, 0.5, 0.8);
      break;
    case 'air-steam':
      air(a, 0, 3200, 2300, 0.9, 0.1, 0.2, 0.7);
      air(a, 1.4, 2600, 3300, 1.1, 0.08, 0.3, 0.7);
      break;
    case 'air-water':
      for (let i = 0; i < 9; i++) { const f0 = 240 + 260 * Math.random(); tone(a, { type: 'sine', f0, f1: f0 * 1.9, at: 0.1 + i * 0.28 + 0.12 * Math.random(), dur: 0.08, vol: 0.026, attack: 0.012 }); }
      break;
    case 'air-night':
      // One note that has a long way to come, and a second above it.
      [[0, 1174.66], [0.7, 1760], [1.5, 1479.98]].forEach(([at, f0]) => tone(a, { type: 'sine', f0: f0!, at: at!, dur: 1.4, vol: 0.011, attack: 0.2 }));
      break;
  }
}
