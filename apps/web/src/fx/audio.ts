// Sound manager: Web Audio, one master volume, mute, settings remembered per browser.
// Browsers only allow sound after a user gesture, so the context starts on the first tap/click/key.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { desktop, storage } from '../platform.ts';
import { moodOf, TAVERN } from './score.ts';
import type { Layer, Moment, Mood, Place, Score } from './score.ts';

export type SampleName =
  | 'play' | 'deal' | 'shuffle' | 'sweep' | 'chip' | 'coins' | 'page'
  | 'click' | 'toggle' | 'select' | 'error' | 'turn'
  | 'round-good' | 'round-bad' | 'round-start' | 'game-over' | 'trick-won';

/** Files in /sounds (see public/sounds/CREDITS.md); several files = random variation. */
export const FILES: Record<SampleName, string[]> = {
  play: ['play-1', 'play-2', 'play-3', 'play-4'],
  deal: ['deal-1', 'deal-2', 'deal-3'],
  shuffle: ['shuffle'],
  sweep: ['sweep'],
  chip: ['chip-1', 'chip-2'],
  coins: ['coins'],
  page: ['page'],
  click: ['click'],
  toggle: ['toggle'],
  select: ['select'],
  error: ['error'],
  turn: ['turn'],
  'round-good': ['round-good'],
  'round-bad': ['round-bad'],
  'round-start': ['round-start'],
  'game-over': ['game-over'],
  'trick-won': ['trick-won'],
};

/** Per-sound mix level, so the jingles don't drown the card sounds. */
export const LEVEL: Partial<Record<SampleName, number>> = {
  play: 1, sweep: 0.9, coins: 0.9,
  click: 0.35, toggle: 0.45, select: 0.5, turn: 0.55, chip: 0.7, deal: 0.65, shuffle: 0.7,
  'round-good': 0.65, 'round-bad': 0.65, 'round-start': 0.6, 'game-over': 0.7, 'trick-won': 0.6,
};

/** The recordings of a card being played: when the slap comes (seconds), and a gain that makes them equally loud. */
export const SLAP: Record<string, readonly [at: number, gain: number]> = { 'play-1': [0.17, 0.5], 'play-2': [0.2, 1.05], 'play-3': [0.46, 1], 'play-4': [0.33, 1] };

/**
 * What can be made louder or quieter by itself (D-212), below the one volume for everything: what happens at the table and in a
 * fight (cards, coins, characters, blows, emotes, the book), and the signals: buttons, pages, your turn, the jingles.
 */
export type Group = 'effects' | 'signals';
const SIGNALS: ReadonlySet<SampleName> = new Set(['page', 'click', 'toggle', 'select', 'error', 'turn', 'round-good', 'round-bad', 'round-start', 'game-over', 'trick-won']);
/** `muted`/`volume` are the master controls; `music`/`musicVolume` control the background loop, `effects` and `signals` the two groups of sounds; `band` is who plays it, where a look has several (empty: its first). */
export type SoundSettings = { muted: boolean; volume: number; music: boolean; musicVolume: number; effects: boolean; effectsVolume: number; signals: boolean; signalsVolume: number; band: string };
const DEFAULTS: SoundSettings = { muted: false, volume: 0.7, music: true, musicVolume: 0.6, effects: true, effectsVolume: 1, signals: true, signalsVolume: 1, band: '' };
const clamp01 = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
// v2 (1 Nov 2026): the old settings could be left at 0 % by the first sound menu, which muted
// with the same click that opened it. Starting from fresh defaults once fixes that for everyone.
const KEY = 'wizard.sound.v2';

function loadSettings(): SoundSettings {
  try {
    const raw = JSON.parse(storage.get(KEY) ?? 'null') as Partial<SoundSettings> | null;
    if (raw && typeof raw === 'object')
      return {
        muted: !!raw.muted,
        volume: clamp01(raw.volume, DEFAULTS.volume),
        music: raw.music !== false,
        musicVolume: clamp01(raw.musicVolume, DEFAULTS.musicVolume),
        effects: raw.effects !== false,
        effectsVolume: clamp01(raw.effectsVolume, DEFAULTS.effectsVolume),
        signals: raw.signals !== false,
        signalsVolume: clamp01(raw.signalsVolume, DEFAULTS.signalsVolume),
        band: typeof raw.band === 'string' ? raw.band : DEFAULTS.band,
      };
  } catch {
    /* storage unavailable: use defaults */
  }
  return DEFAULTS;
}

let settings = loadSettings();
const listeners = new Set<() => void>();

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let groups: Record<Group, GainNode> | null = null;
let musicBus: GainNode | null = null;
let musicGain: GainNode | null = null;

// ---- background music ---------------------------------------------------------------------
// The music is a set of layers that are all the same piece with the same bars (D-210): score.ts says which of them play where.
// They run side by side on one clock, and a change of mood only moves their levels, so the music goes on while it turns from the
// menu into a table, a fight or the story. A look can bring bands of its own (setBands). Each file is a loop with 0.5 s of
// wrap-around padding on each side: seamless whatever start delay the MP3 decoder adds.
//
// Keeping the music out of the way of the sound effects:
// - it has its own path to the speakers, so it never pushes the effects into the limiter;
// - an EQ dip around 2.5 kHz leaves room for card and coin sounds;
// - it ducks (dips briefly) under every card played and under the round jingles.
/** Who plays in a look; `name` is what the sound panel calls them. */
export type Band = { id: string; name: string; score: Score };
const MUSIC_PAD = 0.5;
/** 32 000 samples a second hold all there is in the music, and take a third less memory than the speakers' own rate. */
const MUSIC_RATE = 32000;
/** Seconds after which two thirds of a change are done: what gets louder comes with the next beat, what gets quieter takes its time. */
const [RISE, FALL] = [0.45, 1.1];
/** A layer nobody hears for so long leaves the memory (7 to 27 MB each); its file is kept. */
const FORGET_S = 45;

const HOUSE: readonly Band[] = [{ id: 'tavern', name: 'Tavern band', score: TAVERN }];
let bands = HOUSE;
let score = TAVERN;
let mood: Mood = 'menu';
/** When the first bar was (or would have been) played, by the clock of `ctx`; null: nothing plays yet. */
let since: number | null = null;
type Voice = { src: AudioBufferSourceNode; gain: GainNode; level: number; quiet: ReturnType<typeof setTimeout> | null };
const voices = new Map<Layer, Voice>();
const coming = new Set<Layer>();
const files = new Map<string, Promise<ArrayBuffer | null>>();
let ducked = 1;
let duckTimer: ReturnType<typeof setTimeout> | null = null;

function musicTarget(): number {
  return settings.music ? settings.musicVolume * settings.musicVolume * ducked : 0;
}

function applyMusic(timeConstant = 0.3) {
  if (!ctx || !musicGain) return;
  musicGain.gain.setTargetAtTime(musicTarget(), ctx.currentTime, timeConstant);
}

const fileOf = (layer: Layer): Promise<ArrayBuffer | null> => {
  const known = files.get(layer.file);
  if (known) return known;
  const p = fetch(`/sounds/${layer.file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null), () => null);
  files.set(layer.file, p);
  // (A file that didn't come is asked for again at the next change.)
  void p.then((data) => { if (!data && files.get(layer.file) === p) files.delete(layer.file); });
  return p;
};
async function unpacked(layer: Layer): Promise<AudioBuffer | null> {
  const data = await fileOf(layer);
  if (!data || !ctx) return null;
  // (Unpacking takes the data away, so it gets a copy.)
  try { return await new OfflineAudioContext(layer.wide ? 2 : 1, 1, MUSIC_RATE).decodeAudioData(data.slice(0)); }
  catch { return ctx.decodeAudioData(data.slice(0)).catch(() => null); }
}

/** Brings every layer to where the mood wants it, and starts those that don't play yet at the same spot as the others. */
function mix() {
  if (!ctx || !settings.music) return;
  for (const layer of score.layers) {
    const want = layer.at[mood] ?? 0;
    const voice = voices.get(layer);
    if (voice) level(layer, voice, want);
    else if (want && !coming.has(layer)) void join(layer);
  }
}
function level(layer: Layer, voice: Voice, want: number) {
  if (voice.level === want) return;
  const now = ctx!.currentTime;
  const louder = want > voice.level;
  // Only what was still to come is called off: a change that is under way goes on from where it is.
  voice.gain.gain.cancelScheduledValues(now);
  voice.gain.gain.setTargetAtTime(want, louder ? now + score.beat - ((now - since!) % score.beat) : now, louder ? RISE : FALL);
  voice.level = want;
  if (voice.quiet) clearTimeout(voice.quiet);
  voice.quiet = want ? null : setTimeout(() => { end(voice, 0); voices.delete(layer); }, FORGET_S * 1000);
}
async function join(layer: Layer) {
  const of = score;
  coming.add(layer);
  const buffer = await unpacked(layer);
  coming.delete(layer);
  const want = layer.at[mood] ?? 0;
  if (!buffer || !ctx || !musicGain || of !== score || !want || !settings.music || voices.has(layer)) return;
  const src = ctx.createBufferSource();
  Object.assign(src, { buffer, loop: true, loopStart: MUSIC_PAD, loopEnd: Math.min(buffer.duration, MUSIC_PAD + of.loop) });
  const gain = ctx.createGain();
  const at = ctx.currentTime + 0.05;
  since ??= at;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.setTargetAtTime(want, at, RISE);
  src.connect(gain).connect(musicGain);
  src.start(at, MUSIC_PAD + ((at - since) % of.loop));
  voices.set(layer, { src, gain, level: want, quiet: null });
}
function end(voice: Voice, fade: number) {
  if (voice.quiet) clearTimeout(voice.quiet);
  const now = ctx!.currentTime;
  voice.gain.gain.cancelScheduledValues(now);
  voice.gain.gain.setTargetAtTime(0, now, fade / 3);
  voice.src.stop(now + fade * 2);
  setTimeout(() => voice.gain.disconnect(), fade * 2000 + 200);
}

// Where you are: every page or table that has music of its own takes a seat while it is there, and the last one that came is heard
// (the tutorial can be open on top of a running game). Without any it is the menu.
type Seat = { place: Place; moment: Moment; tight: boolean };
const seats: Seat[] = [];
/** How many life bars are nearly empty. */
let low = 0;
let settling: ReturnType<typeof setTimeout> | null = null;
/** What is likely to be heard next is fetched in time. */
const NEXT: Record<Place, readonly Mood[]> = { menu: ['table-calm', 'story'], story: ['boss-play'], road: ['boss-play'], table: ['table-last'], boss: ['boss-low', 'road'] };
let ahead: ReturnType<typeof setTimeout> | null = null;
function moved() {
  // One page goes before the next one comes: only what is left after that counts.
  settling ??= setTimeout(() => {
    settling = null;
    const { place, moment, tight } = seats.at(-1) ?? { place: 'menu', moment: 'play', tight: false };
    const next = moodOf(place, moment, tight || (place === 'boss' && low > 0));
    if (next === mood) return;
    mood = next;
    mix();
    lookAhead(place);
  }, 50);
}
function lookAhead(place: Place) {
  if (ahead) clearTimeout(ahead);
  ahead = setTimeout(() => {
    if (ctx?.state === 'running' && settings.music && !settings.muted) for (const l of score.layers) if (NEXT[place].some((m) => l.at[m])) void fileOf(l);
  }, 4000);
}
/** While this is on the screen, its music plays. */
export function useMusic(place: Place, moment: Moment = 'play', tight = false): void {
  const seat = useRef<Seat | null>(null);
  useLayoutEffect(() => {
    const mine: Seat = { place, moment, tight };
    seats.push(mine);
    seat.current = mine;
    moved();
    return () => { seats.splice(seats.indexOf(mine), 1); moved(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { Object.assign(seat.current!, { place, moment, tight }); moved(); }, [place, moment, tight]);
}
/** Somebody in this fight has little life left, as far as the bars show it. */
export function useLowLife(on: boolean): void {
  useLayoutEffect(() => {
    if (!on) return;
    low++;
    moved();
    return () => { low--; moved(); };
  }, [on]);
}

/** Another theme's bands (D-123, D-125). */
export function setBands(next: readonly Band[] = HOUSE) {
  bands = next;
  strikeUp();
  listeners.forEach((l) => l());
}

/** The one that was chosen, or the first. */
export const chosenBand = (all: readonly Band[], id: string): Band => all.find((b) => b.id === id) ?? all[0]!;

/** Who should be playing now takes over: in the middle of the bar if it is the same piece, else from its beginning. */
function strikeUp() {
  const next = chosenBand(bands, settings.band).score;
  if (next === score) return;
  for (const v of voices.values()) end(v, 1.8);
  voices.clear();
  for (const { file } of score.layers) files.delete(file);
  if (next.loop !== score.loop) since = null;
  score = next;
  mix();
}

/** Dips the music to `level` (0–1) for `seconds`, so a sound effect stands out; not for one that nobody hears. `by`: whose it is; null: neither, a voice that reads aloud. */
export function duckMusic(level: number, seconds: number, by: Group | null = 'effects') {
  if (!ctx || !musicGain || (by && !loudness(by))) return;
  ducked = Math.min(ducked, level);
  applyMusic(0.04);
  if (duckTimer) clearTimeout(duckTimer);
  duckTimer = setTimeout(() => {
    ducked = 1;
    duckTimer = null;
    applyMusic(0.35);
  }, seconds * 1000);
}

/** How much each effect dips the music, and for how long (seconds; null = the sound's length). */
export const DUCK: Partial<Record<SampleName, [number, number | null]>> = {
  play: [0.55, 0.7],
  sweep: [0.6, 0.6],
  'trick-won': [0.45, null],
  coins: [0.45, null],
  shuffle: [0.6, 1.2],
  'round-good': [0.2, null],
  'round-bad': [0.2, null],
  'round-start': [0.2, null],
  'game-over': [0.15, null],
};
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();

const loudness = (g: Group): number => (settings[g] ? settings[`${g}Volume`] ** 2 : 0);
function applyVolume() {
  if (!ctx) return;
  const v = settings.muted ? 0 : settings.volume * settings.volume;
  master?.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
  musicBus?.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
  if (groups) for (const g of ['effects', 'signals'] as const) groups[g].gain.setTargetAtTime(loudness(g), ctx.currentTime, 0.02);
}

export function getSoundSettings(): SoundSettings {
  return settings;
}

export function setSoundSettings(next: Partial<SoundSettings>) {
  settings = { ...settings, ...next };
  storage.set(KEY, JSON.stringify(settings));
  applyVolume();
  strikeUp();
  applyMusic();
  mix();
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useSoundSettings = (): SoundSettings => useSyncExternalStore(subscribe, () => settings);
/** Who can play in the look worn now, and who does. */
export function useBands(): { bands: readonly Band[]; playing: string } {
  const all = useSyncExternalStore(subscribe, () => bands);
  const { band } = useSoundSettings();
  return { bands: all, playing: chosenBand(all, band).id };
}

/** Where the sounds of a group go, or null before the first gesture / when Web Audio is unavailable. */
export function audio(group: Group = 'effects'): { ctx: AudioContext; out: AudioNode } | null {
  if (!ctx || !groups || ctx.state === 'closed') return null;
  return { ctx, out: groups[group] };
}

function fetchBuffer(file: string): Promise<AudioBuffer | null> {
  const known = loading.get(file);
  if (known) return known;
  const p = fetch(`/sounds/${file}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((data) => ctx!.decodeAudioData(data))
    .then((b) => {
      buffers.set(file, b);
      return b;
    })
    .catch(() => null);
  loading.set(file, p);
  return p;
}

function unlock() {
  if (typeof window === 'undefined') return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    // A gentle limiter keeps stacked sounds (a card + its rank voice + particles' sparkle) from clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    const v = settings.muted ? 0 : settings.volume * settings.volume;
    master.gain.value = v;
    const group = (g: Group) => { const node = new GainNode(ctx!, { gain: loudness(g) }); node.connect(master!); return node; };
    groups = { effects: group('effects'), signals: group('signals') };
    // Music: its own bus (follows the master volume and mute), with an EQ dip for the effects.
    musicBus = ctx.createGain();
    musicBus.gain.value = v;
    const dip = ctx.createBiquadFilter();
    dip.type = 'peaking';
    dip.frequency.value = 2500;
    dip.Q.value = 0.8;
    dip.gain.value = -6;
    musicBus.connect(dip).connect(ctx.destination);
    musicGain = ctx.createGain();
    // Bug fix (1 Nov): this used to start at 0 and was only raised when a slider moved, so the
    // music stayed silent until then. Start at the real level right away.
    musicGain.gain.value = musicTarget();
    musicGain.connect(musicBus);
    Object.values(FILES).flat().forEach((f) => void fetchBuffer(f));
    ctx.onstatechange = () => notifyReady();
    mix();
    lookAhead('menu');
  }
  if (ctx.state === 'suspended') void ctx.resume().then(notifyReady, () => {});
  notifyReady();
}

/** For debugging in the browser console: `__jgAudio()` shows the audio state and levels. */
if (typeof window !== 'undefined') {
  (window as unknown as { __jgAudio: () => unknown }).__jgAudio = () => ({
    state: ctx?.state ?? 'not started',
    master: master?.gain.value,
    musicBus: musicBus?.gain.value,
    music: musicGain?.gain.value,
    // (Where they go: a browser doesn't work out the value of a path nothing is played on.)
    effects: loudness('effects'),
    signals: loudness('signals'),
    mood,
    at: since === null ? null : (ctx!.currentTime - since) % score.loop,
    // Every layer that runs: where it is going, and where it is.
    layers: Object.fromEntries([...voices].map(([l, v]) => [l.file, { level: v.level, now: v.gain.gain.value }])),
    settings,
  });
}

// ---- "is sound actually on?" (for the hint on the speaker button) -------------------------
const readyListeners = new Set<() => void>();
function notifyReady() {
  readyListeners.forEach((l) => l());
}
/** True once the browser lets us play sound (after the first tap, click or key). */
export function useAudioReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      readyListeners.add(l);
      return () => readyListeners.delete(l);
    },
    () => ctx?.state === 'running',
  );
}

if (typeof window !== 'undefined') {
  // Every kind of first gesture counts; until the context is running we keep trying to resume it.
  for (const ev of ['pointerdown', 'mousedown', 'click', 'keydown', 'touchstart', 'touchend'] as const) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }
  if (desktop) unlock(); // a program may play at once
  // Phones suspend audio in the background; resume when the tab comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx?.state === 'suspended') void ctx.resume();
  });
}

/** `land`: instead of a delay, the moment (ms from now) at which a played card touches the table. */
type PlayOpts = { volume?: number; rate?: number; delay?: number; land?: number };

/** Plays a recorded sound. Silently does nothing when muted, locked or not loaded yet. */
export function play(name: SampleName, opts: PlayOpts = {}) {
  const group = SIGNALS.has(name) ? 'signals' : 'effects';
  const a = audio(group);
  if (!a || settings.muted || !loudness(group)) return;
  const files = FILES[name];
  const file = files[Math.floor(Math.random() * files.length)]!;
  const buf = buffers.get(file);
  if (!buf) {
    // Still downloading (e.g. the very first shuffle right after the first click): play it if it arrives quickly.
    const asked = performance.now();
    void fetchBuffer(file).then((b) => {
      if (b && performance.now() - asked < 600) start(a, name, file, b, opts);
    });
    return;
  }
  start(a, name, file, buf, opts);
}

function start(a: { ctx: AudioContext; out: AudioNode }, name: SampleName, file: string, buf: AudioBuffer, opts: PlayOpts) {
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = opts.rate ?? 1;
  const g = a.ctx.createGain();
  g.gain.value = (LEVEL[name] ?? 0.8) * (opts.volume ?? 1) * (SLAP[file]?.[1] ?? 1);
  src.connect(g).connect(a.out);
  const wait = opts.land === undefined ? (opts.delay ?? 0) / 1000 : opts.land / 1000 - (SLAP[file]?.[0] ?? 0);
  src.start(a.ctx.currentTime + Math.max(0, wait), Math.max(0, -wait));
  const d = DUCK[name];
  if (d) setTimeout(() => duckMusic(d[0], (d[1] ?? buf.duration) + 0.3, SIGNALS.has(name) ? 'signals' : 'effects'), opts.delay ?? 0);
}
