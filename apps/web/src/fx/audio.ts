// Sound manager: Web Audio, one master volume, mute, settings remembered per browser.
// Browsers only allow sound after a user gesture, so the context starts on the first tap/click/key.
import { useSyncExternalStore } from 'react';
import { desktop, storage } from '../platform.ts';

export type SampleName =
  | 'play' | 'deal' | 'shuffle' | 'sweep' | 'chip' | 'coins' | 'page'
  | 'click' | 'toggle' | 'select' | 'error' | 'turn' | 'dice-shake' | 'dice'
  | 'round-good' | 'round-bad' | 'round-start' | 'game-over' | 'trick-won';

/** Files in /sounds (see public/sounds/CREDITS.md); several files = random variation. */
export const FILES: Record<SampleName, string[]> = {
  play: ['play-1', 'play-2', 'play-3', 'play-4'],
  deal: ['deal-1', 'deal-2', 'deal-3'],
  shuffle: ['shuffle'],
  sweep: ['sweep'],
  chip: ['chip-1', 'chip-2'],
  'dice-shake': ['dice-shake'],
  dice: ['dice-1', 'dice-2'],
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

/** `muted`/`volume` are the master controls; `music`/`musicVolume` control the background loop; `band` is who plays it, where a look has several (empty: its first). */
export type SoundSettings = { muted: boolean; volume: number; music: boolean; musicVolume: number; band: string };
const DEFAULTS: SoundSettings = { muted: false, volume: 0.7, music: true, musicVolume: 0.6, band: '' };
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
let musicBus: GainNode | null = null;
let musicGain: GainNode | null = null;

// ---- background music ---------------------------------------------------------------------
// One tune in two arrangements (tools/music, D-063): a lively one for the menus and a calm one for the
// game table, with the same bars and chords at the same time. So a change of scene fades into the other
// arrangement at the same spot, on the beat. A look can bring bands of its own for both (setBands). Each file is a 90 s loop with 0.5 s of wrap-around padding on
// each side; we loop between 0.5 s and 90.5 s: seamless whatever start delay the MP3 decoder adds.
//
// Keeping the music out of the way of the sound effects:
// - it has its own path to the speakers, so it never pushes the effects into the limiter;
// - an EQ dip around 2.5 kHz leaves room for card and coin sounds;
// - it ducks (dips briefly) under every card played and under the round jingles.
export type MusicScene = 'menu' | 'game';
type Track = { file: string; level: number };
export type Tunes = Record<MusicScene, Track>;
/** Who plays the tune in a look; `name` is what the sound panel calls them. */
export type Band = { id: string; name: string; tunes: Tunes };
export const TUNES: Tunes = {
  menu: { file: 'music-loop', level: 0.45 },
  game: { file: 'music-game', level: 0.55 },
};
const MUSIC_PAD = 0.5;
const MUSIC_LOOP = 90;
const FADE = 1.8;

let scene: MusicScene = 'menu';
const HOUSE: readonly Band[] = [{ id: 'tavern', name: 'Tavern band', tunes: TUNES }];
let bands = HOUSE;
let tunes = TUNES;
let playing: { track: Track; src: AudioBufferSourceNode; gain: GainNode; since: number } | null = null;
let starting: Track | null = null;
let ducked = 1;
let duckTimer: ReturnType<typeof setTimeout> | null = null;

function musicTarget(): number {
  return settings.music ? settings.musicVolume * settings.musicVolume * ducked : 0;
}

function applyMusic(timeConstant = 0.3) {
  if (!ctx || !musicGain) return;
  musicGain.gain.setTargetAtTime(musicTarget(), ctx.currentTime, timeConstant);
  if (settings.music && playing?.track !== tunes[scene]) void startScene();
}

/** Starts the current scene's track, cross-fading from whatever was playing. */
async function startScene() {
  const want = tunes[scene];
  if (!ctx || !musicGain || starting === want) return;
  starting = want;
  const buf = await fetchBuffer(want.file);
  if (starting === want) starting = null;
  if (!buf || !ctx || !musicGain || tunes[scene] !== want || !settings.music) return;
  if (playing?.track === want) return;
  const old = playing;
  if (old) {
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 3);
    old.src.stop(ctx.currentTime + FADE * 2);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = MUSIC_PAD;
  src.loopEnd = Math.min(buf.duration, MUSIC_PAD + MUSIC_LOOP);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.setTargetAtTime(want.level, ctx.currentTime, FADE / 3);
  src.connect(gain).connect(musicGain);
  // `since`: when the loop's first bar was (or would have been) played, shared by all arrangements.
  const at = ctx.currentTime + 0.05;
  const since = old ? old.since : at;
  src.start(at, MUSIC_PAD + ((at - since) % MUSIC_LOOP));
  playing = { track: want, src, gain, since };
}

/** Switches between the menu music and the game-table music (cross-fade). */
export function setMusicScene(next: MusicScene) {
  scene = next;
  applyMusic();
}

/** Another theme's bands (D-123, D-125): the one that was chosen plays the same tune. */
export function setBands(next: readonly Band[] = HOUSE) {
  bands = next;
  strikeUp();
  listeners.forEach((l) => l());
}

/** The one that was chosen, or the first. */
export const chosenBand = (all: readonly Band[], id: string): Band => all.find((b) => b.id === id) ?? all[0]!;

/** Who should be playing now takes over in the middle of the bar. */
function strikeUp() {
  const next = chosenBand(bands, settings.band).tunes;
  if (next === tunes) return;
  // 90 seconds of music are 30 MB of memory: the other band's leave it.
  for (const { file } of Object.values(tunes)) for (const known of [buffers, loading]) known.delete(file);
  tunes = next;
  applyMusic();
}

/** Dips the music to `level` (0–1) for `seconds`, so a sound effect stands out. */
export function duckMusic(level: number, seconds: number) {
  if (!ctx || !musicGain) return;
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
  'dice-shake': [0.4, 1.2],
  dice: [0.4, 1.4],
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

function applyVolume() {
  if (!ctx) return;
  const v = settings.muted ? 0 : settings.volume * settings.volume;
  master?.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
  musicBus?.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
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

/** The audio graph, or null before the first gesture / when Web Audio is unavailable. */
export function audio(): { ctx: AudioContext; out: AudioNode } | null {
  if (!ctx || !master || ctx.state === 'closed') return null;
  return { ctx, out: master };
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
    if (settings.music) void startScene();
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
    track: playing ? { file: playing.track.file, level: playing.gain.gain.value } : null,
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
  const a = audio();
  if (!a || settings.muted) return;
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
  if (d) setTimeout(() => duckMusic(d[0], (d[1] ?? buf.duration) + 0.3), opts.delay ?? 0);
}
