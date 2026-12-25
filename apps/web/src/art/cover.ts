// The card back and the tablecloth this player has chosen (D-133). Without a choice the theme's own are shown, and nothing
// is loaded for it; which there are, what earns them and their drawings come later (covers.ts).
import { useSyncExternalStore } from 'react';
import type { TableLook } from '../room.ts';
import { storage } from '../platform.ts';
import type { Grid } from './data.ts';

export const COVER_KEYS = { back: 'jg-back', cloth: 'jg-cloth' } as const;
/** 48x70 like the pictures of the cards; its own colours come before the PALETTE. */
export type BackArt = { rows: Grid; colours: Record<string, string> };
/** Goes on the table of any theme: rim and room stay. */
export type ClothArt = Pick<TableLook, 'cloth' | 'weave' | 'thread'> & { emblem: Grid };
export type Covers = { back: BackArt | null; cloth: ClothArt | null };

let worn: Covers = { back: null, cloth: null };
const listeners = new Set<() => void>();
export function setCovers(next: Partial<Covers>): void {
  worn = { ...worn, ...next };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useBack = (): BackArt | null => useSyncExternalStore(subscribe, () => worn.back);
export const useCloth = (): ClothArt | null => useSyncExternalStore(subscribe, () => worn.cloth);

/** At the start: last time's choice. If it can't be loaded, the game starts with the theme's own. */
export async function restoreCovers(): Promise<void> {
  if (Object.values(COVER_KEYS).some((k) => storage.get(k))) await import('../covers.ts').then((m) => m.wearSaved(), () => {});
}
