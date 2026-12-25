// What you want to hear and read of the chat (C01). It is only about you: it stays on this device, and nobody is told.
import { useSyncExternalStore } from 'react';
import { EMOTES } from '@wizard/shared-types';
import type { Emote } from '@wizard/shared-types';
import { storage } from './platform.ts';

export type ChatPrefs = {
  /** Messages are read aloud. */
  speak: boolean;
  /** How loud they are read, 0 to 1. On its own, apart from the game's volume; only Sound off silences it too. */
  voiceVolume: number;
  /** Emotes have sound. */
  emoteSounds: boolean;
  /** In the games against bots: they answer your emotes. */
  botsAnswer: boolean;
  /** Ids of the players you don't want to hear or read. */
  muted: readonly string[];
  /** The same players by room and name: whoever leaves the lobby and comes back has a new id. */
  mutedNames: readonly string[];
  /** The emotes on your buttons, in order: always DECK_SIZE different ones. */
  deck: readonly Emote[];
};
export const DECK_SIZE = 8;
export const STANDARD_DECK: readonly Emote[] = EMOTES.slice(0, DECK_SIZE);
const KEY = 'jg-chat';
const VOICE_VOLUME = 0.8;
/** Player ids are random and new in every room, so old ones can go. */
const KEEP = 50;

/** A saved deck, if it is whole; one with doubles, gaps or emotes this version doesn't know becomes the standard one. */
function deckOf(raw: unknown): readonly Emote[] {
  const whole = Array.isArray(raw) && raw.length === DECK_SIZE && new Set(raw).size === DECK_SIZE && raw.every((e) => EMOTES.includes(e as Emote));
  return whole ? (raw as Emote[]) : STANDARD_DECK;
}

const texts = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []);
function load(): ChatPrefs {
  try {
    const raw = JSON.parse(storage.get(KEY) ?? 'null') as Partial<ChatPrefs> | null;
    if (raw && typeof raw === 'object') {
      const v = raw.voiceVolume;
      return { speak: raw.speak !== false, voiceVolume: typeof v === 'number' && v >= 0 && v <= 1 ? v : VOICE_VOLUME, emoteSounds: raw.emoteSounds !== false, botsAnswer: raw.botsAnswer !== false, muted: texts(raw.muted), mutedNames: texts(raw.mutedNames), deck: deckOf(raw.deck) };
    }
  } catch { /* unreadable: start afresh */ }
  return { speak: true, voiceVolume: VOICE_VOLUME, emoteSounds: true, botsAnswer: true, muted: [], mutedNames: [], deck: STANDARD_DECK };
}
let prefs = load();
const listeners = new Set<() => void>();
/** Read again before a change: another window may have changed something else in the meantime. (Where nothing can be saved: as it is.) */
const latest = (): ChatPrefs => (storage.get(KEY) === null ? prefs : load());

export const chatPrefs = (): ChatPrefs => prefs;
export function setChatPrefs(next: Partial<ChatPrefs>) {
  prefs = { ...latest(), ...next };
  storage.set(KEY, JSON.stringify(prefs));
  listeners.forEach((l) => l());
}
type Muted = { id: string; name: string };
/** `mutedNames`: the room, the id they had, and the name. Ids and room codes have no spaces. */
const noted = (code: string, { id, name }: Muted) => `${code} ${id} ${name.toLowerCase()}`;
const inRoom = (code: string): Muted[] => prefs.mutedNames.filter((m) => m.startsWith(`${code} `)).map((m) => {
  const [, id, ...name] = m.split(' ');
  return { id: id!, name: name.join(' ') };
});
export const isMuted = (id: string, name: string, code: string): boolean => prefs.muted.includes(id) || inRoom(code).some((m) => m.name === name.toLowerCase());
export function setPlayerMuted(player: Muted, code: string, muted: boolean) {
  prefs = latest();
  // Everything they were called, and every id they had, belongs together.
  const names = [player.name.toLowerCase(), ...inRoom(code).filter((m) => m.id === player.id).map((m) => m.name)];
  const same = inRoom(code).filter((m) => names.includes(m.name));
  const ids = [player.id, ...same.map((m) => m.id)];
  const rest = { muted: prefs.muted.filter((m) => !ids.includes(m)), mutedNames: prefs.mutedNames.filter((m) => !same.some((x) => m === noted(code, x))) };
  setChatPrefs(muted ? { muted: [...rest.muted, player.id].slice(-KEEP), mutedNames: [...rest.mutedNames, noted(code, player)].slice(-KEEP) } : rest);
}
/** Who is muted stays muted: under a new name, and with a new id after leaving the lobby and coming back. */
export function followMuted(code: string, players: readonly (Muted & { bot: unknown })[]) {
  const those = players.filter((p) => !p.bot && isMuted(p.id, p.name, code));
  const ids = those.map((p) => p.id).filter((id) => !prefs.muted.includes(id));
  const names = those.map((p) => noted(code, p)).filter((n) => !prefs.mutedNames.includes(n));
  if (ids.length || names.length) setChatPrefs({ muted: [...prefs.muted, ...ids].slice(-KEEP), mutedNames: [...prefs.mutedNames, ...names].slice(-KEEP) });
}
// What you change in one window counts in the others too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    prefs = load();
    listeners.forEach((l) => l());
  });
}
/** Puts an emote in a place of the deck. If it was in another place already, the two change places. */
export function putInDeck(place: number, emote: Emote) {
  const deck = [...prefs.deck];
  const was = deck.indexOf(emote);
  if (was >= 0) deck[was] = deck[place]!;
  deck[place] = emote;
  setChatPrefs({ deck });
}
export function useChatPrefs(): ChatPrefs {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, chatPrefs);
}
