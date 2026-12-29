// What the Menu says about a game that waits for you. Where the browser saves nothing, it waits only as long as the page is open (#36).
import { storage } from './platform.ts';

export const keptWords = (what: 'game' | 'run' | 'battle'): string =>
  storage.full() ? `Your ${what} is kept as long as this page stays open. This browser doesn't save anything.` : `Your ${what} is kept. Next time it goes on right here.`;
