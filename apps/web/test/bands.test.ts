// Who plays the music (D-123, D-125): every band's files are there and as long as the others, and C# knows the same bands.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { TUNES, chosenBand, getSoundSettings, setSoundSettings } from '../src/fx/audio.ts';
import { BANDS } from '../src/themes/clockwork/bands.ts';

const at = (path: string) => new URL(`../../../${path}`, import.meta.url);

describe('the bands of the Clockwork Court', () => {
  test('all the music has the same length, so that one can take over from the other', () => {
    // The same number of kilobits for every second: the same size is the same length.
    const long = statSync(at('apps/web/public/sounds/music-loop.mp3')).size;
    for (const tunes of [TUNES, ...BANDS.map((b) => b.tunes)]) for (const { file } of Object.values(tunes)) {
      assert.ok(Math.abs(statSync(at(`apps/web/public/sounds/${file}.mp3`)).size - long) < 1000, file);
    }
  });
  test('the credits name every piece', () => {
    const credits = readFileSync(at('apps/web/public/sounds/CREDITS.md'), 'utf8');
    for (const { tunes } of BANDS) for (const { file } of Object.values(tunes)) assert.ok(credits.includes(`\`${file}.mp3\``), file);
  });
  test('C# has the same bands in the same order, with the same names', () => {
    const sound = readFileSync(at('native/Game/Sound.cs'), 'utf8');
    const there = [...sound.matchAll(/\("clockwork", "(\w+)", "([^"]+)"\)/g)].map(([, id, name]) => ({ id, name }));
    assert.deepEqual(there, BANDS.map(({ id, name }) => ({ id, name })));
    for (const { id } of BANDS) assert.ok(existsSync(at(`native/Game/data/music-${id}.bin`)), id);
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
