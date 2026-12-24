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

function load(): ChatPrefs {
  try {
    const raw = JSON.parse(storage.get(KEY) ?? 'null') as Partial<ChatPrefs> | null;
    if (raw && typeof raw === 'object') {
      const v = raw.voiceVolume;
      return { speak: raw.speak !== false, voiceVolume: typeof v === 'number' && v >= 0 && v <= 1 ? v : VOICE_VOLUME, emoteSounds: raw.emoteSounds !== false, botsAnswer: raw.botsAnswer !== false, muted: Array.isArray(raw.muted) ? raw.muted.filter((id) => typeof id === 'string') : [], deck: deckOf(raw.deck) };
    }
  } catch { /* unreadable: start afresh */ }
  return { speak: true, voiceVolume: VOICE_VOLUME, emoteSounds: true, botsAnswer: true, muted: [], deck: STANDARD_DECK };
}
let prefs = load();
const listeners = new Set<() => void>();

export const chatPrefs = (): ChatPrefs => prefs;
export function setChatPrefs(next: Partial<ChatPrefs>) {
  prefs = { ...prefs, ...next };
  storage.set(KEY, JSON.stringify(prefs));
  listeners.forEach((l) => l());
}
export function setPlayerMuted(id: string, muted: boolean) {
  const others = prefs.muted.filter((m) => m !== id);
  setChatPrefs({ muted: muted ? [...others, id].slice(-KEEP) : others });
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
