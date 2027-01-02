// Chat messages read aloud (C01), with the voices that are installed on this device. Browsers also offer voices that
// send the text to a company's server to be spoken; what friends write to each other stays here, so those are never used.
import { chatPrefs } from '../chatprefs.ts';
import { duckMusic, getSoundSettings } from './audio.ts';

const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis;
const localVoices = (): SpeechSynthesisVoice[] => synth?.getVoices().filter((v) => v.localService) ?? [];
localVoices(); // many browsers only start looking for their voices when first asked

export const canSpeak = (): boolean => localVoices().length > 0;
/** Voices arrive a moment after the page has loaded. */
export function onVoices(changed: () => void): () => void {
  synth?.addEventListener?.('voiceschanged', changed);
  return () => synth?.removeEventListener?.('voiceschanged', changed);
}

/** What is worth saying of a message: no addresses, emoji or signs, and "nooooooo" not for ever. Empty = nothing. */
export function speakable(text: string): string {
  const said = text
    .replace(/(https?:\/\/|www\.)\S+/gi, ' link ')
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]|[<>{}[\]|\\*_~^=#`]/gu, ' ')
    .replace(/(.)\1{3,}/gu, '$1$1$1')
    .replace(/\s+/g, ' ')
    .trim();
  return /[\p{L}\p{N}]/u.test(said) ? said : '';
}

function silent(): boolean {
  const { muted, volume } = getSoundSettings();
  return muted || volume === 0 || chatPrefs().voiceVolume === 0 || !canSpeak();
}

type Line = { text: string; playerId: string; lang: string };
/** At most this many wait; in a lively chat the oldest are left out. */
const WAITING = 3;
let queue: Line[] = [];
let now: { line: Line; utterance: SpeechSynthesisUtterance; timer: ReturnType<typeof setTimeout> } | null = null;

const base = (lang: string) => lang.toLowerCase().split(/[-_]/)[0]!;
/** Each player keeps one voice and pitch, so you learn who is speaking. */
function voiceOf({ playerId, lang }: Line) {
  const all = localVoices();
  const inLang = (l: string) => all.filter((v) => base(v.lang) === base(l));
  const fit = [inLang(lang), inLang(navigator.language), inLang('en'), all].find((v) => v.length)!;
  let n = 0;
  for (const c of playerId) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return { voice: fit[n % fit.length]!, pitch: 0.75 + ((n >>> 5) % 6) * 0.11 };
}

function next() {
  if (now || !synth) return;
  const line = queue.shift();
  if (!line) return;
  if (silent()) return void (queue = []);
  const utterance = new SpeechSynthesisUtterance(line.text);
  const { voice, pitch } = voiceOf(line);
  Object.assign(utterance, { voice, lang: voice.lang, pitch, rate: 1.05, volume: chatPrefs().voiceVolume });
  const done = () => {
    if (now?.utterance !== utterance) return;
    clearTimeout(now.timer);
    now = null;
    next();
  };
  utterance.onend = done;
  utterance.onerror = done;
  // Some browsers now and then forget to say that they have finished.
  const most = 2500 + line.text.length * 130;
  now = { line, utterance, timer: setTimeout(() => { synth.cancel(); done(); }, most) };
  duckMusic(0.45, Math.min(most / 1000, 1 + line.text.length * 0.07), null);
  synth.speak(utterance);
}

/** Reads a message aloud, after those already waiting. False if it can't or there is nothing to say. */
export function speak(text: string, playerId: string, lang = navigator.language): boolean {
  const said = speakable(text);
  if (!said || silent()) return false;
  queue = [...queue, { text: said, playerId, lang }].slice(-WAITING);
  next();
  return true;
}

/** Stops at once: everything, or only what one player said. */
export function hushSpeech(playerId?: string) {
  queue = playerId === undefined ? [] : queue.filter((l) => l.playerId !== playerId);
  if (!now || (playerId !== undefined && now.line.playerId !== playerId)) return;
  clearTimeout(now.timer);
  now = null;
  synth?.cancel();
  next();
}

/** Lets you hear how loud the voice is now, in place of whatever is being read. */
export function sampleVoice() {
  hushSpeech();
  speak('This is how loud I read.', '', 'en');
}
