// A character's face for a small square (the boss between the life bars): 33 x 30 pixels cut out of its card, without the
// number and the name. Where the face is, by the card's picture (artKey): the left and top edge, in pixels of the card.
// The C# version takes this table over (native/tools/bake.mjs).
export const PORTRAIT = { w: 33, h: 30 } as const;
export const FACES: Record<string, readonly [number, number]> = {
  2: [8, 17], 6: [4, 17], 8: [9, 8], 18: [8, 10], 17: [8, 14], 25: [8, 14], 13: [15, 10], 21: [7, 12], jester: [8, 21], wizard: [7, 26],
  'clockwork:2': [6, 20], 'clockwork:6': [6, 14], 'clockwork:8': [8, 14], 'clockwork:18': [8, 16], 'clockwork:17': [8, 20], 'clockwork:25': [8, 12], 'clockwork:13': [8, 12], 'clockwork:21': [6, 13],
  'clockwork:jester': [8, 12], 'clockwork:wizard': [7, 15],
  // The bosses as they are, without a card (D-204): hats and shoulders are not where the card has them.
  'boss-goblin': [8, 16], 'boss-golem': [8, 15], 'boss-giant': [8, 18], 'boss-queen': [9, 14], 'boss-witch': [4, 16], 'boss-hydra': [8, 14], 'boss-dragon': [15, 10], 'boss-kraken': [13, 17], 'boss-crusader': [9, 8],
  'boss-basilisk': [8, 10], 'boss-sphinx': [8, 14], 'boss-demon': [8, 13], 'boss-king': [8, 15], 'boss-siren': [5, 12], 'boss-lich': [8, 12], 'boss-jester': [8, 21], 'boss-wizard': [8, 24],
  // The bosses as they are (D-204), where the head sits elsewhere than on the card or something new belongs to the face.
  'clockwork:boss-goblin': [6, 19], 'clockwork:boss-golem': [8, 15], 'clockwork:boss-giant': [8, 18], 'clockwork:boss-queen': [6, 13], 'clockwork:boss-hydra': [8, 17], 'clockwork:boss-dragon': [8, 15],
  'clockwork:boss-kraken': [8, 18], 'clockwork:boss-crusader': [7, 13], 'clockwork:boss-demon': [8, 17], 'clockwork:boss-king': [8, 18], 'clockwork:boss-jester': [7, 13],
};
/** Anybody else: the upper middle of the card, where most faces are. */
export const FACE_ELSE = [8, 14] as const;
