// The sounds of the bosses' entrances, taken over from the web version (fx/cardsounds.ts), where they are played live:
//   node native/tools/entrances.mjs              → Game/data/entrances.bin
//   node native/tools/entrances.mjs clockwork    → entrances-clockwork.bin: only what sounds different in that theme (D-121)
// A file of its own beside sounds.bin, so that either can be made without the other. Run it after changing those sounds, a
// time in the entrances (bossentrance.tsx, summon.tsx; the same numbers are in Entrance.cs and Summon.cs) or a boss's name.
import { readFileSync } from 'node:fs';
import { inWebApp } from './browser.mjs';
import { write } from './qoa.mjs';

const RATE = 44100;
const look = process.argv[2] ?? null;
if (look && look !== 'clockwork') throw new Error(`no entrances of its own: ${look}`);
/** Gears and steam instead of stone and fire. */
const brass = look === 'clockwork';
const data = (file) => JSON.parse(readFileSync(new URL(`../Engine/data/${file}`, import.meta.url), 'utf8'));
/** The bosses, and as whom the other themes play them. */
const bosses = [...data('bosses.json'), ...data('road.json').bosses, ...Object.values(data('costumes.json')).flatMap((theme) => Object.values(theme.bosses).filter((b) => b.name))];
// A name falls letter by letter; a sound for every length there is. It is cut off the end of an entrance whose name comes late.
const LATE = 5000;
const boss = { arrive: 400, burst: 860, name: LATE, letters: 0, brass, short: false };
const letters = [...new Set(bosses.map((b) => Math.min(12, b.name.length)))].sort((a, b) => a - b);
/** What is played, which part of it is kept (ms), and how far the music steps aside for how long (as in cardsounds.ts). */
const ALL = [
  { name: 'entrance/boss', play: ['entranceSound', boss], to: LATE, duck: [0.2, 2.6] },
  ...letters.map((n) => ({ name: `entrance/name/${n}`, play: ['entranceSound', { ...boss, letters: n }], from: LATE })),
  { name: 'entrance/short', play: ['entranceSound', { ...boss, arrive: 330, burst: 330, short: true }], duck: [0.45, 0.9] },
  { name: 'entrance/versus', play: ['versusSound', { shut: 270, clash: 660, part: 1660, brass }], duck: [0.22, 1.86] },
  { name: 'entrance/wizard', play: ['summonSound', 3300, false], duck: [0.12, 6.3] },
  { name: 'entrance/rise', play: ['summonSound', 750, true], duck: [0.12, 3.75] },
];
// The names fall alike in every theme, and the Sorcerer comes the same way.
const LIST = look ? ALL.filter((s) => ['entrance/boss', 'entrance/short', 'entrance/versus'].includes(s.name)) : ALL;

const sounds = await inWebApp(async ({ LIST, RATE }) => {
  const [audio, score] = await Promise.all(['fx/audio.ts', 'fx/cardsounds.ts'].map((p) => import(/* @vite-ignore */ `/src/${p}`)));
  // The app plays into a tape instead of a loudspeaker: one after the other, each with room to fade away.
  const SLOT = 10;
  const Tape = class extends OfflineAudioContext {
    constructor() { super(1, LIST.length * SLOT * RATE, RATE); }
    get state() { return 'running'; }
  };
  window.AudioContext = Tape;
  audio.setSoundSettings({ muted: false, music: false });
  window.dispatchEvent(new Event('touchend')); // it waits for a first touch
  const { ctx, out } = audio.audio();
  // Without the volume and the limiter: Sound.cs has its own.
  out.disconnect();
  out.gain.cancelScheduledValues(0);
  out.gain.value = 1;
  out.connect(ctx.destination);
  LIST.forEach(({ play: [what, ...how] }, i) => {
    if (i === 0) return score[what](...how);
    ctx.suspend(i * SLOT).then(() => { score[what](...how); ctx.resume(); });
  });
  const all = (await ctx.startRendering()).getChannelData(0);
  return LIST.map(({ name, duck, from = 0, to = SLOT * 1000 }, i) => {
    // As loud as 16 bits allow, without the silence at its end; `gain` brings it back to where it was.
    const d = all.subarray(i * SLOT * RATE + (from / 1000) * RATE, i * SLOT * RATE + (to / 1000) * RATE);
    const peak = d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
    let end = d.length;
    while (end > 1 && Math.abs(d[end - 1]) < peak * 0.003) end--;
    const pcm = new Int16Array(end);
    for (let k = 0; k < end; k++) pcm[k] = Math.round((d[k] / peak) * 32000 * Math.min(1, (end - k) / 2000));
    const b = new Uint8Array(pcm.buffer);
    let s = '';
    for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192));
    return { name, rate: RATE, channels: 1, samples: end, gain: (peak * 32768) / 32000, ...(duck ? { duck } : {}), pcm: btoa(s) };
  });
}, { LIST, RATE });
for (const s of sounds) console.log(`${s.name}: ${(s.samples / RATE).toFixed(1)} s, gain ${s.gain.toFixed(2)}`);
write(look ? `entrances-${look}.bin` : 'entrances.bin', sounds);
