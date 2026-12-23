// Looks (D-084): what the cards, the table and the frame look like. Every player picks their own, also online: the
// server only knows colour and number. A look's cast, moves, effects and sounds are loaded when it is first chosen.
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { CARDS, CODES, FIXED } from './cards.ts';
import type { Part } from './cards.ts';
import type { Grid } from './data.ts';

export type LookId = 'medieval' | 'clockwork';
/** The drawings of a look; card keys are ranks, "wizard" and "jester". */
export type Pack = { /** What stands left and right of the menus, and turns beside it; the card back's emblem. */ skin?: { tower: Grid; towerPalette: Record<string, string>; cog: Grid; emblem: Grid; brass: Record<string, string> }; codes: string; fixed: readonly string[]; cards: Record<string, { name: string; scene: string; parts: readonly Part[] }> };

export const LOOKS: Record<LookId, { name: string; about: string }> = {
  medieval: { name: 'The Old Kingdom', about: 'Gnomes, knights and dragons, in front of the castle.' },
  clockwork: { name: 'The Clockwork Court', about: 'Steam, brass and gears. The cards 14 to 30 are still being built and keep their old pictures.' },
};
const LOAD: Partial<Record<LookId, () => Promise<{ PACK: Pack }>>> = { clockwork: () => import('../themes/clockwork/index.ts') };
export const PACKS: Partial<Record<LookId, Pack>> = { medieval: { codes: CODES, fixed: FIXED, cards: CARDS } };

const KEY = 'jg-look';
const saved = (): LookId => {
  try {
    const v = localStorage.getItem(KEY);
    return v && v in LOOKS ? (v as LookId) : 'medieval';
  } catch {
    return 'medieval';
  }
};
let chosen: LookId = 'medieval';
/**
 * Screens that tell the old kingdom's story (the bosses, the tutorial, the rules) keep its cast while they are open;
 * story mode also its table and castle.
 */
let classic = 0;
let classicFrame = 0;
const listeners = new Set<() => void>();
function changed() {
  document.documentElement.dataset.look = activeFrame();
  for (const l of listeners) l();
}
export const activeLook = (): LookId => (classic ? 'medieval' : chosen);
/** The look of the table, the page and the card backs. */
export const activeFrame = (): LookId => (classicFrame ? 'medieval' : chosen);
export const isClassic = (): boolean => classic > 0;
export const chosenLook = (): LookId => chosen;

/** Loads a look's drawings (and with them its moves, effects and sounds), without wearing it yet. */
export async function loadLook(id: LookId): Promise<void> {
  if (!PACKS[id]) PACKS[id] = (await LOAD[id]!()).PACK;
}
export async function setLook(id: LookId): Promise<void> {
  await loadLook(id);
  chosen = id;
  try {
    localStorage.setItem(KEY, id);
  } catch { /* private window: until the page is closed */ }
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
export const useFrame = (): LookId => useSyncExternalStore(subscribe, activeFrame);
export function useClassicLook(frame = false): void {
  useLayoutEffect(() => {
    classic++;
    if (frame) classicFrame++;
    changed();
    return () => {
      classic--;
      if (frame) classicFrame--;
      changed();
    };
  }, [frame]);
}

/** The two special cards have other names in other looks. */
export const specialName = (kind: 'wizard' | 'jester', look: LookId = activeLook()): string => (PACKS[look] ?? PACKS.medieval!).cards[kind]!.name;
/** A sentence of the rules with the special cards' names of this look ("a Wizard" → "an Inventor"). */
export function say(text: string): string {
  if (activeLook() === 'medieval') return text;
  let out = text;
  for (const [word, kind] of [['Wizard', 'wizard'], ['Jester', 'jester']] as const) {
    const name = specialName(kind);
    out = out.replace(new RegExp(`\\b([Aa]) ${word}\\b(?!'s wheel| Extreme)`, 'g'), (_, a: string) => `${/^[AEIOU]/.test(name) ? `${a}n` : a} ${name}`).replace(new RegExp(`\\b${word}(s?)\\b(?!'s wheel| Extreme)`, 'g'), `${name}$1`);
  }
  return out;
}
