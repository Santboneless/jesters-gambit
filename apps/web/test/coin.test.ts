// The coin (D-161): it always comes down on the side that was decided before, and on the way there it neither jumps nor flickers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { FALLEN, HANGS, LANDS, TOP, clicks, drawCoin, poseAt, sideAt, speedAt, tablePixels } from '../src/coin.ts';
import type { Fall } from '../src/coin.ts';

const all: Fall[] = (['crown', 'cap'] as const).flatMap((result) => [0, 1, 2, 3].flatMap((way) => [0, 2.5, 6].map((from) => ({ result, way, from }))));
const name = (f: Fall) => JSON.stringify(f);
/** How it is turned, without whole turns. */
const up = (spin: number, flip: number) => Math.cos(spin) * Math.cos(flip);

describe('how it falls', () => {
  test('it lies on the side that was decided, upright, on the table, from the moment everybody is told', () => {
    for (const f of all) for (const later of [0, 400, 3000]) {
      const q = poseAt(f, FALLEN + later);
      assert.ok(up(q.spin, q.flip) * (f.result === 'crown' ? 1 : -1) > 0.95, name(f));
      assert.ok(Math.cos(q.flip) > 0.99 && Math.abs(q.high) < 0.01 && q.size < 1.18, name(f));
      assert.equal(sideAt(f, FALLEN + later), f.result);
    }
  });

  test('nobody can tell before: it stands on its edge, and either side has been up last', () => {
    const last = new Set<string>();
    for (const f of all) {
      const q = poseAt(f, HANGS);
      assert.ok(Math.abs(Math.cos(q.spin)) < 0.1, name(f));
      last.add(`${f.result} after ${Math.cos(poseAt(f, HANGS - 200).spin) > 0 ? 'crown' : 'cap'}`);
    }
    assert.equal(last.size, 4);
  });

  test('it never jumps, and never sinks into the table', () => {
    for (const f of all) for (let t = 4; t < FALLEN + 600; t += 4) {
      const [a, b] = [poseAt(f, t - 4), poseAt(f, t)];
      assert.ok(Math.abs(b.high - a.high) < 3 && b.high > -0.01, `${name(f)} at ${t}: high ${a.high} to ${b.high}`);
      const turned = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(y - x), Math.cos(y - x)));
      assert.ok(turned(a.spin, b.spin) < 0.35 && turned(a.flip, b.flip) < 0.15 && Math.abs(b.lean - a.lean) < 0.05, `${name(f)} at ${t}`);
    }
  });

  test('it takes about three seconds, for a draw as for Double or Nothing (D-182); the clicks come slower and slower', () => {
    assert.ok(FALLEN > 2700 && FALLEN < 3200, `${FALLEN}`);
    const at = clicks();
    assert.ok(at[0]! > LANDS && at.at(-1)! < HANGS);
    for (let i = 2; i < at.length; i++) assert.ok(at[i]! - at[i - 1]! > at[i - 1]! - at[i - 2]!);
  });

  test('there is nothing but the coin: no square behind it while it waits, and none when it lies there', () => {
    const [w, h] = [80, 168];
    for (const [f, t] of [[null, 0], [all[0]!, 0], [all[0]!, FALLEN + 3000]] as const) {
      const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as unknown as ImageData;
      drawCoin(img, w / 2, h - 12, f, t);
      for (const [x, y] of [[w / 2 - 24, h - 14], [w / 2 + 24, h - 14], [2, 2], [w - 3, h - 3]] as const) assert.equal(img.data[(y * w + x) * 4 + 3], 0, `${f && name(f)} at ${t}: ${x}, ${y}`);
    }
  });

  test('it does not flicker (D-102): how bright the picture is goes up and down less than three times a second', () => {
    const [w, h, step] = [80, 168, 1000 / 60];
    for (const f of all.filter((x) => x.from === 2.5)) {
      const light: number[] = [];
      for (let t = 0; t < FALLEN + 500; t += step) {
        const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as unknown as ImageData;
        drawCoin(img, w / 2, h - 12, f, t);
        let sum = 0;
        for (let i = 0; i < img.data.length; i += 4) sum += ((0.2126 * (img.data[i]! / 255) ** 2.2 + 0.7152 * (img.data[i + 1]! / 255) ** 2.2 + 0.0722 * (img.data[i + 2]! / 255) ** 2.2) * img.data[i + 3]!) / 255;
        light.push(sum / (55 * 55)); // of the square the coin fills
      }
      // A flash: a tenth brighter, and a tenth darker again.
      const flashes: number[] = [];
      let [low, high, rising] = [light[0]!, light[0]!, true];
      light.forEach((v, i) => {
        if (rising) { high = Math.max(high, v); if (v < high - 0.1) { flashes.push(i * step); rising = false; low = v; } }
        else { low = Math.min(low, v); if (v > low + 0.1) { rising = true; high = v; } }
      });
      for (const at of flashes) assert.ok(flashes.filter((x) => x >= at && x < at + 1000).length <= 3, `${name(f)}: ${flashes.map(Math.round).join(' ')}`);
    }
  });

  test('seen exactly from the front it is round, with nothing around it (as it lies there with less motion)', () => {
    for (const fall of [null, all[0]!]) {
      const [w, h] = [80, 80];
      const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as unknown as ImageData;
      drawCoin(img, w / 2, h - 12, fall, 0);
      let outside = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x + 0.5 - w / 2, y + 0.5 - (h - 12 - 27.5)) > 29 && img.data[(y * w + x) * 4 + 3]) outside++;
      assert.equal(outside, 0);
      assert.equal(img.data[((h - 40) * w + w / 2) * 4 + 3], 255);
    }
  });

  test('it is round, also when it lies still and is seen exactly from the front (less motion)', () => {
    const [w, h] = [80, 168];
    for (const [fall, t] of [[null, 0], [null, 200], ...all.map((f) => [f, FALLEN + 2000] as const)] as const) {
      const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as unknown as ImageData;
      drawCoin(img, w / 2, h - 12, fall, t);
      const solid = (x: number, y: number) => img.data[(y * w + x) * 4 + 3]! > 0;
      assert.ok(solid(w / 2, h - 12 - 27), 'its middle');
      for (const x of [w / 2 - 25, w / 2 + 25]) for (const y of [h - 12 - 3, h - 12 - 52]) assert.ok(!solid(x, y), `nothing in the corners: ${fall ? name(fall) : 'waiting'} at ${t}`);
    }
  });

  test('what it lies on is painted whole', () => {
    const px = tablePixels();
    assert.equal(px.length, TOP.w * TOP.h * 4);
    assert.equal(px[(14 * TOP.w + TOP.w / 2) * 4 + 3], 255);
  });

  test('its speed is told in half turns a second', () => {
    const f: Fall = { result: 'crown', way: 0 };
    assert.ok(speedAt(f, LANDS + 30) > 8);
    assert.ok(speedAt(f, HANGS - 100) < 1);
  });
});
