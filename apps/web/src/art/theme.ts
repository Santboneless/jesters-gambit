// Looks (D-084): what the cards, the table and the frame look like. Every player picks their own, also online: the
// server only knows colour and number. A look's cast, moves, effects and sounds are loaded when it is first chosen.
import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { Boss, BossId, Tale } from '@wizard/game-engine';
import { CARDS, CODES, FIXED } from './cards.ts';
import type { Part } from './cards.ts';
import type { Places } from './places.ts';
import type { Grid } from './data.ts';
import type { TableLook } from '../room.ts';
import { setBands } from '../fx/audio.ts';
import type { Band } from '../fx/audio.ts';
import { storage } from '../platform.ts';

export type LookId = 'medieval' | 'clockwork';
/** Who plays a story boss in a look. The way it plays, its rules and its life stay; the card shown is the same number. */
export type Costume = Partial<Pick<Boss, 'name' | 'title' | 'strategy' | 'twists' | 'heads' | 'bystanders' | 'mate' | 'lines'>> & { /** Nerine plays otherwise in the story than on the Road, where she sings keepsakes to sleep. */ inStory?: Pick<Boss, 'strategy' | 'twists'>; /** The last boss, when he rises again. */ rise?: string; she?: boolean; /** What the seats that share the boss's life are called. */ headTag?: string; /** What the keepsake did that was out of play in a round. */ slept?: string };
/** The bosses as they are, without a card (D-204), written by tools/pixel-art/export_bosses.py: parts like those of the cards, in colours of their own. */
export type Figures = { codes: string; fixed: readonly string[]; of: Partial<Record<BossId, readonly Part[]>> };
/** The drawings of a look; card keys are ranks, "wizard" and "jester". */
export type Pack = { /** Who plays the tune in this look (tools/music). The first one does until the player chooses another. */ bands?: readonly Band[]; bosses?: Partial<Record<BossId, Costume>>; /** The head of the story page: before and after all but the last one are beaten. */ story?: { before: string; after: string }; /** The story as it goes in this look (D-196). */ tale?: Tale; /** What stands left and right of the menus, and turns beside it; the card back's emblem. */ skin?: { tower: Grid; towerPalette: Record<string, string>; cog: Grid; emblem: Grid; table?: TableLook; brass: Record<string, string> }; codes: string; fixed: readonly string[]; /** Its bosses. The old kingdom's come with the story (bossart.ts). */ figures?: Figures; /** The pictures of its story book. */ places?: () => Promise<Places>; cards: Record<string, { name: string; scene: string; parts: readonly Part[] }> };

export const LOOKS: Record<LookId, { name: string; about: string }> = {
  medieval: { name: 'The Old Kingdom', about: 'Gnomes, knights and dragons, in front of the castle.' },
  clockwork: { name: 'The Clockwork Court', about: 'Steam, brass and gears, and bosses and a story of its own.' },
};
const LOAD: Partial<Record<LookId, () => Promise<{ PACK: Pack }>>> = { clockwork: () => import('../themes/clockwork/index.ts') };
export const PACKS: Partial<Record<LookId, Pack>> = { medieval: { codes: CODES, fixed: FIXED, cards: CARDS } };

const KEY = 'jg-look';
const saved = (): LookId => {
  const v = storage.get(KEY);
  return v && Object.hasOwn(LOOKS, v) ? (v as LookId) : 'medieval';
};
let chosen: LookId = 'medieval';
/** Screens that teach with the old kingdom's cards (the tutorial, the rules) keep its cast while they are open. */
let classic = 0;
const listeners = new Set<() => void>();
function changed() {
  document.documentElement.dataset.look = chosen;
  for (const l of listeners) l();
}
export const activeLook = (): LookId => (classic ? 'medieval' : chosen);
export const isClassic = (): boolean => classic > 0;
export const chosenLook = (): LookId => chosen;

/** Loads a look's drawings (and with them its moves, effects and sounds), without wearing it yet. */
export async function loadLook(id: LookId): Promise<void> {
  if (!PACKS[id]) PACKS[id] = (await LOAD[id]!()).PACK;
}
export async function setLook(id: LookId): Promise<void> {
  await loadLook(id);
  chosen = id;
  storage.set(KEY, id);
  setBands(PACKS[id]!.bands);
  changed();
}
/** At the start: last time's look. If it can't be loaded, the game starts in the old one. */
export async function restoreLook(): Promise<void> {
  const id = saved();
  if (id !== 'medieval') await setLook(id).catch(() => {});
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** The look worn now; whoever draws cards calls it, to be drawn again when it changes. */
export const useLook = (): LookId => useSyncExternalStore(subscribe, activeLook);
/** The look of the table, the page and the card backs: always the player's own. */
export const useFrame = (): LookId => useSyncExternalStore(subscribe, chosenLook);
export function useClassicLook(): void {
  useLayoutEffect(() => {
    classic++;
    changed();
    return () => {
      classic--;
      changed();
    };
  }, []);
}

/** A story boss as this look plays it. */
export function inCostume(boss: Boss, look: LookId = chosen): Boss {
  const { inStory, ...worn } = PACKS[look]?.bosses?.[boss.id] ?? {};
  return { ...boss, ...worn, ...(boss.lulls ? {} : inStory) };
}

/** The two special cards have other names in other looks. */
export const specialName = (kind: 'wizard' | 'jester', look: LookId = activeLook()): string => (PACKS[look] ?? PACKS.medieval!).cards[kind]!.name;
/**
 * A sentence about cards that lie there in this look ("a Dragon" → "a Locomotive"), for the examples: all names of cards, and
 * "the Sorcerer" is the card, too.
 */
export function sayCards(text: string): string {
  const [from, to] = [PACKS.medieval!.cards, PACKS[activeLook()]?.cards];
  if (!to || to === from) return text;
  const other = new Map(Object.keys(from).flatMap((key) => (to[key] ? [[from[key]!.name, to[key].name] as const] : [])));
  return text.replace(new RegExp(`\\b(?:([Aa])n? )?(${[...other.keys()].join('|')})(s?)\\b(?!'s wheel)`, 'g'), (_, a: string | undefined, name: string, many: string) => {
    const now = other.get(name)!;
    return `${a ? `${a}${/^[AEIOU]/.test(now) ? 'n' : ''} ` : ''}${now}${many}`;
  });
}
/** A sentence of the rules with the special cards' names of this look ("a Sorcerer" → "an Inventor"). "The Sorcerer" and "the Jester" are the bosses, and keep their names. */
export function say(text: string): string {
  if (activeLook() === 'medieval') return text;
  let out = text;
  for (const [word, kind] of [['Sorcerer', 'wizard'], ['Jester', 'jester']] as const) {
    const name = specialName(kind);
    out = out.replace(new RegExp(`\\b([Aa]) ${word}\\b(?!'s wheel)`, 'g'), (_, a: string) => `${/^[AEIOU]/.test(name) ? `${a}n` : a} ${name}`).replace(new RegExp(`(?<![Tt]he )\\b${word}(s?)\\b(?!'s wheel)`, 'g'), `${name}$1`);
  }
  return out;
}
