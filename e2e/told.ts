// The tale of story mode is told in a book that opens by itself (D-205). For all tests that are about something else it has been told
// already: the worlds of both looks, the letter, and what you find at every place.
import type { BrowserContext } from '@playwright/test';
import { BOSS_IDS } from '@wizard/game-engine';

export const TOLD = { told: ['world:medieval', 'world:clockwork', 'begin', ...BOSS_IDS], due: [] };
export const skipTale = (ctx: BrowserContext): Promise<unknown> => ctx.addInitScript((told) => {
  try { if (!localStorage.getItem('jg-story-tale')) localStorage.setItem('jg-story-tale', told); } catch { /* about:blank */ }
}, JSON.stringify(TOLD));
