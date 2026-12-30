// The card back, the tablecloth and the other things this player has chosen to put on (D-133, D-197). Without a choice the theme's own are shown, and nothing
// is loaded for it; which there are, what earns them and their drawings come later (covers.ts).
import { useSyncExternalStore } from 'react';
import type { TableLook } from '../room.ts';
import { storage } from '../platform.ts';
import type { Grid } from './data.ts';

export const COVER_KEYS = { back: 'jg-back', cloth: 'jg-cloth', coin: 'jg-coin', frame: 'jg-frame', title: 'jg-title' } as const;
/** 48x70 like the pictures of the cards; its own colours come before the PALETTE. */
export type BackArt = { rows: Grid; colours: Record<string, string> };
/** Goes on the table of any theme: rim and room stay. */
export type ClothArt = Pick<TableLook, 'cloth' | 'weave' | 'thread'> & { emblem: Grid };
/** What the coin is made of, from dark to light: five steps in the place of its gold (coin.ts). What is on its sides stays. */
export type Metal = readonly [string, string, string, string, string];
/** Around your own plate, lit from the top left. */
export type FrameArt = { light: string; main: string; dark: string };
export type Covers = { back: BackArt | null; cloth: ClothArt | null; coin: Metal | null; frame: FrameArt | null; title: string | null };

let worn: Covers = { back: null, cloth: null, coin: null, frame: null, title: null };
const listeners = new Set<() => void>();
export function setCovers(next: Partial<Covers>): void {
  worn = { ...worn, ...next };
  if ('frame' in next && typeof document !== 'undefined') {
    const { style, dataset } = document.documentElement;
    if (next.frame) dataset['frame'] = 'own'; else delete dataset['frame'];
    for (const k of ['light', 'main', 'dark'] as const) if (next.frame) style.setProperty(`--frame-${k}`, next.frame[k]); else style.removeProperty(`--frame-${k}`);
  }
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useBack = (): BackArt | null => useSyncExternalStore(subscribe, () => worn.back);
export const useCloth = (): ClothArt | null => useSyncExternalStore(subscribe, () => worn.cloth);

export const useTitle = (): string | null => useSyncExternalStore(subscribe, () => worn.title);
export const wornMetal = (): Metal | null => worn.coin;

/** At the start: last time's choice. If it can't be loaded, the game starts with the theme's own. */
export async function restoreCovers(): Promise<void> {
  if (Object.values(COVER_KEYS).some((k) => storage.get(k))) await import('../covers.ts').then((m) => m.wearSaved(), () => {});
}
