// Who plays the music (D-123, D-125): every band's files are there and as long as the others, and C# knows the same bands.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chosenBand, getSoundSettings, setSoundSettings } from '../src/fx/audio.ts';
import { MOODS, TAVERN, moodOf } from '../src/fx/score.ts';
import type { Score } from '../src/fx/score.ts';
import { BANDS } from '../src/themes/clockwork/bands.ts';

const at = (path: string) => new URL(`../../../${path}`, import.meta.url);

/** How many seconds an MP3 of ours lasts: every frame says how long it is (MPEG 1, layer III, 44 100 samples a second). */
function seconds(file: string): { long: number; channels: number } {
  const d = readFileSync(at(`apps/web/public/sounds/${file}.mp3`));
  let i = d.toString('latin1', 0, 3) === 'ID3' ? 10 + ((d[6]! << 21) | (d[7]! << 14) | (d[8]! << 7) | d[9]!) : 0;
  const rates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  let frames = 0;
  let channels = 0;
  while (i + 4 < d.length && d[i] === 0xff) {
    channels = d[i + 3]! >> 6 === 3 ? 1 : 2;
    i += Math.floor((144_000 * rates[d[i + 2]! >> 4]!) / 44_100) + ((d[i + 2]! >> 1) & 1);
    frames++;
  }
  return { long: (frames * 1152) / 44_100, channels };
}
const files = (score: Score) => score.layers.map((l) => l.file);

describe('the music in layers (D-210)', () => {
  test('all layers of a band are there and have the same length: its loop, and half a second on each side', () => {
    for (const score of [TAVERN, ...BANDS.map((b) => b.score)]) for (const { file, wide } of score.layers) {
      const { long, channels } = seconds(file);
      assert.ok(long >= score.loop + 1 && long < score.loop + 1.15, `${file}: ${long} s`);
      if (score === TAVERN) assert.equal(channels, wide ? 2 : 1, file);
    }
  });
  test('wherever you are, something plays, and no layer shouts', () => {
    for (const score of [TAVERN, ...BANDS.map((b) => b.score)]) for (const mood of MOODS) {
      const levels = score.layers.map((l) => l.at[mood] ?? 0);
      assert.ok(levels.filter((v) => v > 0).length >= 2 || mood === 'menu' || mood.startsWith('table'), mood);
      assert.ok(Math.max(...levels) > 0.3 && Math.max(...levels) < 1.5, `${mood}: ${levels}`);
    }
  });
  test('from one place to the next some of the layers go on, so the music never stops', () => {
    const plays = (mood: (typeof MOODS)[number]) => new Set(TAVERN.layers.filter((l) => l.at[mood]).map((l) => l.file));
    for (const a of MOODS) for (const b of MOODS) assert.ok([...plays(a)].filter((f) => plays(b).has(f)).length >= 2, `${a} to ${b}`);
  });
  test('the mood follows the place, the moment and how tight it is', () => {
    assert.equal(moodOf('menu'), 'menu');
    assert.equal(moodOf('story', 'rest', true), 'story');
    assert.deepEqual((['calm', 'play', 'rest'] as const).map((m) => moodOf('table', m)), ['table-calm', 'table-play', 'table-rest']);
    assert.deepEqual((['calm', 'play', 'rest'] as const).map((m) => moodOf('table', m, true)), ['table-calm', 'table-last', 'table-rest']);
    assert.deepEqual((['calm', 'play', 'rest'] as const).map((m) => moodOf('boss', m)), ['boss-calm', 'boss-play', 'boss-rest']);
    assert.deepEqual((['calm', 'play', 'rest'] as const).map((m) => moodOf('boss', m, true)), ['boss-low-calm', 'boss-low', 'boss-rest']);
  });
});

describe('the bands of the Clockwork Court', () => {
  test('the credits name every piece', () => {
    const credits = readFileSync(at('apps/web/public/sounds/CREDITS.md'), 'utf8');
    for (const score of [TAVERN, ...BANDS.map((b) => b.score)]) for (const file of files(score)) assert.ok(credits.includes(`\`${file}.mp3\``), file);
  });
  test('C# has the same bands in the same order, with the same names', () => {
    const sound = readFileSync(at('native/Game/Sound.cs'), 'utf8');
    const there = [...sound.matchAll(/\("clockwork", "(\w+)", "([^"]+)"\)/g)].map(([, id, name]) => ({ id, name }));
    assert.deepEqual(there, BANDS.map(({ id, name }) => ({ id, name })));
    for (const { id } of BANDS) assert.ok(existsSync(at(`native/Game/data/music-${id}.bin`)), id);
  });
  test('the music files of C# hold the same layers, and say the same about where they play', () => {
    for (const [file, score] of [['music', TAVERN], ...BANDS.map((b) => [`music-${b.id}`, b.score] as const)] as const) {
      const d = readFileSync(at(`native/Game/data/${file}.bin`));
      const list = JSON.parse(d.toString('utf8', 4, 4 + d.readInt32LE(0))) as { name: string; channels: number; samples: number; rate: number; beats: number; in: unknown }[];
      assert.deepEqual(list.map((l) => ({ file: l.name, wide: l.channels === 2, at: l.in })), score.layers, `${file}.bin: run native/tools/sounds.mjs`);
      for (const l of list) assert.deepEqual([l.samples / l.rate, l.beats], [score.loop, Math.round(score.loop / score.beat)]);
    }
  });
  test('the first plays until another is chosen, also when the chosen one is not there', () => {
    assert.equal(getSoundSettings().band, '');
    assert.equal(chosenBand(BANDS, '').id, 'clockwork');
    assert.equal(chosenBand(BANDS, 'airship').id, 'airship');
    assert.equal(chosenBand(BANDS, 'nobody').id, 'clockwork');
  });
  test('the choice is saved, and the volumes stay as they are', () => {
    const saved = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) } });
    const before = getSoundSettings();
    setSoundSettings({ band: 'airship' });
    assert.deepEqual(JSON.parse(saved.get('wizard.sound.v2')!), { ...before, band: 'airship' });
  });
});
