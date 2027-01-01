// Takes the sounds over from the web version: the recordings, what the cards' characters sound like (there they are played
// live, note by note; here they are written down once), and the layers of the music with where they play (fx/score.ts, D-210). Run it after changing any of them:
//   node native/tools/sounds.mjs              → Game/data/sounds.bin and music.bin
//   node native/tools/sounds.mjs clockwork    → sounds-clockwork.bin and music-clockwork.bin: what that theme's characters sound like
//                                               (D-115), and the music as its first band plays it (D-123); others are in files of their own
//   node native/tools/sounds.mjs clockwork airship    → only music-airship.bin, one band of that theme (D-125)
// They are packed as QOA (qoaformat.org): a fifth of the size, and unpacked with a few lines (Sound.cs), no library.
// The bosses' entrances have a script of their own: entrances.mjs.
import { inWebApp } from './browser.mjs';
import { write } from './qoa.mjs';

/** The music has nothing above 16 kHz (it comes from MP3 files), so 32 000 samples a second are enough for it. */
const RATE = 44100;
const MUSIC = 32000;

const look = process.argv[2] ?? null;
const only = process.argv[3] ?? null;
const { sounds, music } = await inWebApp(async ({ RATE, MUSIC, look, only }) => {
  const load = (p) => import(/* @vite-ignore */ `/src/${p}`);
  const [cards, moves, audio, synth, score, book, tavern] = await Promise.all(['art/cards.ts', 'art/moves.ts', 'fx/audio.ts', 'fx/synth.ts', 'fx/cardsounds.ts', 'fx/booksounds.ts', 'fx/score.ts'].map(load));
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
  const theme = look && (await load('art/theme.ts'));
  if (look) await theme.setLook(look); // from now on the cards sound as they do in it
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
  for (const key of only ? [] : Object.keys(cards.CARDS).filter((k) => !look || moves.MOVES[`${look}:${k}`])) { // (the Crown sounds the same everywhere)
    const card = key === 'wizard' || key === 'jester' ? { id: key, kind: key } : { id: key, kind: 'number', suit: 'hearts', rank: key === 'crown' ? 14 : Number(key) };
    const ms = moves.MOVES[look ? `${look}:${key}` : key].ms;
    const ctx = new OfflineAudioContext(1, Math.round((ms / 1000 + 1.6) * RATE), RATE);
    if (!score.scoreCard(ctx, ctx.destination, card, 0)) throw new Error(`no sound for ${key}`);
    sounds.push(packed(`card/${key}`, mono(await ctx.startRendering()), { duck: [key === 'wizard' || key === 'jester' ? 0.25 : card.rank > 13 ? 0.38 : 0.5, ms / 1000] }));
  }
  for (const name of look ? [] : ['bid-exact', 'heart', 'crack']) {
    const ctx = new OfflineAudioContext(1, RATE, RATE);
    synth.bidNotes({ ctx, out: ctx.destination }, name);
    sounds.push(packed(name, mono(await ctx.startRendering())));
  }
  for (const name of look ? [] : synth.COIN_SOUNDS) {
    const ctx = new OfflineAudioContext(1, 1.2 * RATE, RATE);
    synth.coinNotes({ ctx, out: ctx.destination }, name);
    sounds.push(packed(name, mono(await ctx.startRendering())));
  }
  // The sounds of a blow, those with several sizes or octaves once each (D-209): "blow-0" to "blow-9".
  for (const name of look ? [] : synth.HIT_SOUNDS) for (let tier = 0, most = synth.HIT_TIERS[name]; tier <= (most ?? 0); tier++) {
    const ctx = new OfflineAudioContext(1, 2.6 * RATE, RATE);
    synth.hitNotes({ ctx, out: ctx.destination }, name, 1, tier);
    sounds.push(packed(most === undefined ? name : `${name}-${tier}`, mono(await ctx.startRendering())));
  }
  // The story book (D-205): leather, paper, and one breath of the place that is on its picture.
  for (const name of look ? [] : book.BOOK_SOUNDS) {
    const ctx = new OfflineAudioContext(1, 3.6 * RATE, RATE);
    book.bookNotes({ ctx, out: ctx.destination }, name);
    sounds.push(packed(name, mono(await ctx.startRendering())));
  }
  // The music: the loop between its half seconds of padding, with the dip in the middle that leaves room for the sounds.
  const music = {};
  const bands = look ? (theme.PACKS[look].bands ?? []).filter((b) => !only || b.id === only) : [{ id: null, score: tavern.TAVERN }];
  if (only && !bands.length) throw new Error(`${look} has no band called ${only}`);
  for (const { id, score } of bands) for (const { file, wide, at } of score.layers) {
    const b = await fetched(file, MUSIC);
    const channels = wide ? 2 : 1;
    const samples = Math.round(score.loop * MUSIC);
    const ctx = new OfflineAudioContext(channels, samples + MUSIC, MUSIC);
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
    const pcm = new Int16Array(samples * channels);
    for (let c = 0; c < channels; c++) {
      const d = r.getChannelData(c);
      for (let i = 0; i < samples; i++) pcm[i * channels + c] = Math.round(Math.max(-1, Math.min(1, d[i + MUSIC / 2])) * 32767);
    }
    (music[id ? `music-${id}.bin` : 'music.bin'] ??= []).push({ name: file, rate: MUSIC, channels, samples, gain: 1, beats: Math.round(score.loop / score.beat), in: at, pcm: b64(pcm) });
  }
  return { sounds, music };
}, { RATE, MUSIC, look, only });

if (!only) write(look ? `sounds-${look}.bin` : 'sounds.bin', sounds);
for (const [file, both] of Object.entries(music)) write(file, both);
