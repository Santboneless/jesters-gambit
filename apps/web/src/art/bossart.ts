// What the old kingdom's bosses look like without a card (D-204), and the pictures of its story book (D-205). Whoever draws a
// boss loads this file (story.ts does), so that the first page of the game needn't bring them; the pictures come still later, when a
// book is opened. The other look brings its own (themes/clockwork/index.ts).
import { FIGURES } from './figures.ts';
import { PACKS } from './theme.ts';

Object.assign(PACKS.medieval!, { figures: FIGURES, places: async () => (await import('./places.ts')).PLACES });
