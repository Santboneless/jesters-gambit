// Takes the sounds over from the web version: the recordings, what the cards' characters sound like (there they are played
// live, note by note; here they are written down once), and the two pieces of music. Run it after changing any of them:
//   node native/tools/sounds.mjs              → Game/data/sounds.bin and music.bin
//   node native/tools/sounds.mjs clockwork    → sounds-clockwork.bin: only what that theme's characters sound like (D-115)
// They are packed as QOA (qoaformat.org): a fifth of the size, and unpacked with a few lines (Sound.cs), no library.
import { writeFileSync } from 'node:fs';
import { inWebApp } from './browser.mjs';

const out = new URL('../Game/data/', import.meta.url);
/** The music has nothing above 16 kHz (it comes from MP3 files), so 32 000 samples a second are enough for it. */
const RATE = 44100;
const MUSIC = 32000;

const look = process.argv[2] ?? null;
const { sounds, music } = await inWebApp(async ({ RATE, MUSIC, look }) => {
  const load = (p) => import(/* @vite-ignore */ `/src/${p}`);
  const [cards, moves, audio, synth, score] = await Promise.all(['art/cards.ts', 'art/moves.ts', 'fx/audio.ts', 'fx/synth.ts', 'fx/cardsounds.ts'].map(load));
  const b64 = (pcm) => {
    const b = new Uint8Array(pcm.buffer);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  };
  const fetched = async (file, rate) => new OfflineAudioContext(1, 1, rate).decodeAudioData(await (await fetch(`/sounds/${file}.mp3`)).arrayBuffer());
  /** As loud as 16 bits allow, without the silence at its end; `gain` brings it back to where it was. */
  const packed = (name, d, more = {}) => {
    let peak = 0;
    for (const v of d) peak = Math.max(peak, Math.abs(v));
    let end = d.length;
    while (end > 1 && Math.abs(d[end - 1]) < peak * 0.0015) end--;
    const pcm = new Int16Array(end);
    for (let i = 0; i < end; i++) pcm[i] = Math.round((d[i] / peak) * 32000 * Math.min(1, (end - i) / 200));
    return { name, rate: RATE, channels: 1, samples: end, gain: (peak * 32768) / 32000, ...more, pcm: b64(pcm) };
  };
  const mono = (b) => {
    const d = new Float32Array(b.length);
    for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c).forEach((v, i) => { d[i] += v / b.numberOfChannels; });
    return d;
  };
  const sounds = [];
  if (look) await (await load('art/theme.ts')).setLook(look); // from now on the cards sound as they do in it
  for (const [name, files] of Object.entries(look ? {} : audio.FILES)) for (const file of files) {
    const [slap, gain] = audio.SLAP[file] ?? [0, 1];
    const b = await fetched(file, RATE);
    const duck = audio.DUCK[name];
    const one = packed(name, mono(b), { slap });
    sounds.push({ ...one, gain: one.gain * gain * (audio.LEVEL[name] ?? 0.8), ...(duck ? { duck: [duck[0], (duck[1] ?? b.duration) + 0.3] } : {}) });
  }
  for (const gain of look ? [] : [true, false]) {
    const ctx = new OfflineAudioContext(1, RATE, RATE);
    synth.scoreNotes({ ctx, out: ctx.destination }, gain, 0);
    sounds.push(packed(gain ? 'score-up' : 'score-down', mono(await ctx.startRendering())));
  }
  for (const key of Object.keys(cards.CARDS)) {
    const card = key === 'wizard' || key === 'jester' ? { id: key, kind: key } : { id: key, kind: 'number', suit: 'hearts', rank: Number(key) };
    const ms = moves.MOVES[look ? `${look}:${key}` : key].ms;
    const ctx = new OfflineAudioContext(1, Math.round((ms / 1000 + 1.6) * RATE), RATE);
    if (!score.scoreCard(ctx, ctx.destination, card, 0)) throw new Error(`no sound for ${key}`);
    sounds.push(packed(`card/${key}`, mono(await ctx.startRendering()), { duck: [key === 'wizard' || key === 'jester' ? 0.25 : Number(key) > 13 ? 0.38 : 0.5, ms / 1000] }));
  }
  // The music: the loop between its half seconds of padding, with the dip in the middle that leaves room for the sounds.
  const music = [];
  for (const [name, file, gain] of look ? [] : [['menu', 'music-loop', 0.45], ['game', 'music-game', 0.55]]) {
    const b = await fetched(file, MUSIC);
    const ctx = new OfflineAudioContext(2, 91 * MUSIC, MUSIC);
    const src = ctx.createBufferSource();
    src.buffer = b;
    const dip = ctx.createBiquadFilter();
    Object.assign(dip, { type: 'peaking' });
    dip.frequency.value = 2500;
    dip.Q.value = 0.8;
    dip.gain.value = -6;
    src.connect(dip).connect(ctx.destination);
    src.start(0, 0);
    const r = await ctx.startRendering();
    const pcm = new Int16Array(90 * MUSIC * 2);
    for (let c = 0; c < 2; c++) {
      const d = r.getChannelData(Math.min(c, r.numberOfChannels - 1));
      for (let i = 0; i < 90 * MUSIC; i++) pcm[i * 2 + c] = Math.round(Math.max(-1, Math.min(1, d[i + MUSIC / 2])) * 32767);
    }
    music.push({ name, rate: MUSIC, channels: 2, samples: 90 * MUSIC, gain, pcm: b64(pcm) });
  }
  return { sounds, music };
}, { RATE, MUSIC, look });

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

/** The list of what is in it, then one after the other. */
function write(file, all) {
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
if (look) write(`sounds-${look}.bin`, sounds);
else {
  write('sounds.bin', sounds);
  write('music.bin', music);
}
