// Packs sounds for the C# version (sounds.mjs, entrances.mjs) into one file: QOA (qoaformat.org), unpacked by Sound.cs.
import { writeFileSync } from 'node:fs';

const out = new URL('../Game/data/', import.meta.url);

// ---- QOA: 20 samples of a channel in 64 bits, each guessed from the four before it; only what the guess missed is kept --------
const QUANT = [7, 7, 7, 5, 5, 3, 3, 1, 0, 0, 2, 2, 4, 4, 6, 6, 6];
const SCALE = Array.from({ length: 16 }, (_, i) => Math.round((i + 1) ** 2.75));
const STEPS = SCALE.map((s) => [0.75, -0.75, 2.5, -2.5, 4.5, -4.5, 7, -7].map((v) => Math.sign(v) * Math.round(Math.abs(v) * s)));
const FRAME = 256 * 20;
function qoa(pcm, channels, samples, rate) {
  const lms = Array.from({ length: channels }, () => ({ h: [0, 0, 0, 0], w: [0, 0, -(1 << 13), 1 << 14] }));
  const parts = [];
  const before = Array(channels).fill(0);
  for (let at = 0; at < samples; at += FRAME) {
    const len = Math.min(FRAME, samples - at);
    const slices = Math.ceil(len / 20);
    const b = Buffer.alloc(8 + channels * 16 + slices * channels * 8);
    b[0] = channels;
    b.writeUIntBE(rate, 1, 3);
    b.writeUInt16BE(len, 4);
    b.writeUInt16BE(b.length & 0xffff, 6);
    let p = 8;
    for (const { h, w } of lms) for (const v of [...h, ...w]) p = b.writeInt16BE(Math.max(-32768, Math.min(32767, v)), p);
    // What the reader will start from is what was written.
    for (const l of lms) l.w = l.w.map((v) => Math.max(-32768, Math.min(32767, v)));
    for (let s = 0; s < slices; s++) for (let c = 0; c < channels; c++) {
      const from = at + s * 20;
      const n = Math.min(20, at + len - from);
      let best = Infinity;
      let kept;
      for (let k = 0; k < 16; k++) {
        const sf = (k + before[c]) % 16;
        let [h0, h1, h2, h3] = lms[c].h;
        let [w0, w1, w2, w3] = lms[c].w;
        const codes = new Uint8Array(20);
        let rank = 0;
        for (let i = 0; i < n; i++) {
          const v = pcm[(from + i) * channels + c];
          const guess = Math.floor((w0 * h0 + w1 * h1 + w2 * h2 + w3 * h3) / 8192);
          const miss = (v - guess) / SCALE[sf];
          // Rounded away from nothing, as the format's own encoder does.
          let q = Math.sign(miss) * Math.round(Math.abs(miss));
          if (q === 0) q = Math.sign(miss);
          const code = QUANT[Math.max(-8, Math.min(8, q)) + 8];
          const step = STEPS[sf][code];
          const got = Math.max(-32768, Math.min(32767, guess + step));
          const wrong = v - got;
          const heavy = Math.max(0, Math.floor((w0 * w0 + w1 * w1 + w2 * w2 + w3 * w3) / 262144) - 0x8ff);
          rank += wrong * wrong + heavy * heavy;
          if (rank > best) break;
          const d = step >> 4;
          w0 += h0 < 0 ? -d : d; w1 += h1 < 0 ? -d : d; w2 += h2 < 0 ? -d : d; w3 += h3 < 0 ? -d : d;
          h0 = h1; h1 = h2; h2 = h3; h3 = got;
          codes[i] = code;
        }
        if (rank < best) { best = rank; kept = { sf, codes, h: [h0, h1, h2, h3], w: [w0, w1, w2, w3] }; }
      }
      before[c] = kept.sf;
      lms[c] = { h: kept.h, w: kept.w };
      let bits = kept.sf;
      let have = 4;
      for (let i = 0; i < 20; i++) {
        bits = (bits << 3) | kept.codes[i];
        have += 3;
        if (have >= 8) { have -= 8; b[p++] = (bits >> have) & 255; bits &= (1 << have) - 1; }
      }
    }
    parts.push(b);
  }
  return Buffer.concat(parts);
}

/** The list of what is in it, then one after the other. `pcm`: 16 bits, as base64. */
export function write(file, all) {
  let at = 0;
  const parts = [];
  const list = all.map(({ pcm, ...s }) => {
    const raw = Buffer.from(pcm, 'base64');
    const b = qoa(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), s.channels, s.samples, s.rate);
    parts.push(b);
    at += b.length;
    return { ...s, gain: Math.round(s.gain * 1e4) / 1e4, at: at - b.length };
  });
  const head = Buffer.from(JSON.stringify(list));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const whole = Buffer.concat([size, head, ...parts]);
  writeFileSync(new URL(file, out), whole);
  console.log(`${file}: ${all.length} sounds, ${all.reduce((n, s) => n + s.samples / s.rate, 0).toFixed(0)} s, ${(whole.length / 1048576).toFixed(1)} MB`);
}
