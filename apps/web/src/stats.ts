// Keeps your statistics on this device (D-110). What counts, and that it counts once, is decided in the engine (stats.ts).
import { useEffect } from 'react';
import { countGame, fromZero, readStats } from '@wizard/game-engine';
import type { PlayedGame, Stats } from '@wizard/game-engine';
import type { Grid } from './art/data.ts';
import { asWritten, withRest } from './newer.ts';
import { storage } from './platform.ts';

/** Three bars, in the colours of the painter's palette. (Here and not with the page: the home page must not load that for an icon, D-107.) */
export const STATS_ICON: Grid = ["................", "...........KKKK.", "...........KddK.", "...........KddK.", "......KKKK.KddK.", "......KbbK.KddK.", "......KbbK.KddK.", ".KKKK.KbbK.KddK.", ".KaaK.KbbK.KddK.", ".KaaK.KbbK.KddK.", ".KaaK.KbbK.KddK.", "KKKKKKKKKKKKKKKK", "KWWWWWWWWWWWWWWK", "KKKKKKKKKKKKKKKK"];

const KEY = 'jg-stats';
const save = (s: Stats): Stats => { storage.set(KEY, JSON.stringify(withRest(asWritten(KEY), s))); return s; };

// Always read again before writing: another tab may have counted in the meantime.
export const loadStats = (): Stats => readStats(storage.get(KEY));
export const clearStats = (): Stats => save(fromZero(loadStats()));

/** For games on this device. (Not the seed: the same cards can be played more than once. No randomUUID: it needs https.) */
export const newGameId = (): string => `${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`;

/** Counts what is new in this game. */
export function countNow(game: PlayedGame): void {
  const before = loadStats();
  const after = countGame(before, game);
  if (after !== before) save(after);
}
/** The table you sit at; null: none, or one that isn't counted. Looks after every round and at the end. */
export function useStats(game: PlayedGame | null): void {
  useEffect(() => {
    if (game) countNow(game);
  }, [game?.id, game?.you, game?.history.length, game?.won]); // eslint-disable-line react-hooks/exhaustive-deps
}
