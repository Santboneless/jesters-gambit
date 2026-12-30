// The easter eggs on the pages (D-195): who comes out, after how many taps, and what they say, one after the other. What
// they do on the screen: secrets.tsx. The C# version gets the same words with tools/badges.mjs.
import type { FoundId } from '@wizard/game-engine';

export type Egg = { card: { kind: 'wizard' | 'jester' } | { kind: 'number'; suit: 'hearts' | 'clubs'; rank: number }; /** Taps; 0: a word brings it. */ taps: number; says: readonly string[] };
export const EGGS: Record<FoundId, Egg> = {
  tickled: { card: { kind: 'jester' }, taps: 5, says: ['Hee hee! Stop it, that tickles!', 'Again? I was in the middle of a joke.', 'Hands off the letters! They have just been painted.', 'One more time, and the G falls down.'] },
  knock: { card: { kind: 'number', suit: 'clubs', rank: 2 }, taps: 3, says: ['Who is there? Nobody! Nobody at all!', 'We are closed. We were never open.', 'Please leave the gold in front of the wall.', 'I am only a stone. A talking stone.'] },
  magic: { card: { kind: 'wizard' }, taps: 0, says: ['You know the word! Not so loud, everybody can hear you.', 'It works better with a hat.', 'Say it backwards, and nothing happens. I have tried.'] },
  poke: { card: { kind: 'number', suit: 'hearts', rank: 1 }, taps: 3, says: ['All right, all right! You have found me.', 'Is nothing secret any more?', 'I was hiding so well.'] },
};
