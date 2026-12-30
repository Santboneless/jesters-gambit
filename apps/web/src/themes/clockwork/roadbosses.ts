// Who plays the five bosses of the Road (packages/game-engine/src/roadbosses.ts) in the Clockwork Court.
import type { ROAD_BOSS_IDS } from '@wizard/game-engine';
import type { Costume } from '../../art/theme.ts';

export const ROAD_BOSSES: Record<(typeof ROAD_BOSS_IDS)[number], Costume> = {
  queen: {
    name: 'Baroness Bea', title: 'who owns the chair you sit on',
    strategy: 'At her table the colours are followed, so high cards of every colour win more than you are used to. Trumps have to wait their turn.',
    twists: [{ title: 'Good breeding', text: 'If you have the colour that was led, you follow it. No trump instead: only an Inventor or an Automaton may cut in.' }],
    bystanders: ['Tycoon Theo', 'Cyclist Cy'],
    lines: {
      greet: ['One does not lean on the table. One bought it only yesterday.', 'You may keep your hat on. I shall not look at it.'],
      hit: ['But of course.', 'Put it on my account.'],
      miss: ['My monocle was foggy.', 'Somebody shall be dismissed for this.'],
      youMiss: ['How frightfully ordinary.', 'Do pick that up, dear.'],
      low: ['Fetch my salts. And my lawyer.'],
      win: ["Do use the servants' door."],
      lose: ['I was about to leave. I have a zeppelin to catch.'],
    },
  },
  golem: {
    name: 'Big Doug', title: 'the Digger',
    strategy: 'Slow and honest, but small blows do nothing to him. Bid high, keep it, and hit him with everything at once.',
    twists: [{ title: 'Iron plates', text: 'In every round the first 6 of your damage bounce off him. What a missed bid costs him, he feels.' }],
    bystanders: ['Boiler Bruno', 'Mouse No. 9'],
    lines: {
      greet: ['Mind the hole. I only just dug it.', 'Shift starts at six. You are late.'],
      hit: ['One more shovel.', 'That is how you do that.'],
      miss: ['Hit a pipe.', 'Hm. Wrong hole.'],
      youMiss: ['Went a bit deep there, did you?', 'That will need filling in.'],
      low: ['Got a… loose… track.'],
      win: ['Right. Where do you want him buried?'],
      lose: ['That is it. Tea break.'],
    },
  },
  kraken: {
    name: 'Old Bubbles', title: 'the Submarine',
    strategy: 'She has a claw for every trick, and wants them all: she often bids one too many. Count the colours, there are five.',
    twists: [{ title: 'Oil', text: 'There is oil all over the cards: the deck has a fifth colour, Onyx, which is black. It can be trump, like any other.' }],
    bystanders: ['Captain Kelp', 'Stoker Stan'],
    lines: {
      greet: ['Permission to come aboard: denied. Sit down anyway.', 'Ping. There you are.'],
      hit: ['Ping!', 'Torpedo away. Lovely.'],
      miss: ['Is it wet in here? It should not be wet in here.', 'Who opened a window?!'],
      youMiss: ['Glub, glub. That was you.', 'I heard you creak from here.'],
      low: ['All hands to… the pumps…'],
      win: ['Down you go. Send a postcard.'],
      lose: ['Abandon ship! Crabs and cooks first!'],
    },
  },
  giant: {
    name: 'Lofty', title: 'the Strider',
    strategy: 'Where he treads, it hurts. Take the tricks yourself, or let the others have them: anyone but him.',
    twists: [{ title: 'Iron boots', text: 'Every trick he wins costs you 6 life, whatever he bid.' }],
    bystanders: ['Sweep Sid', 'Dragonfly Dee'],
    lines: {
      greet: ['Hello down there! Was that your greenhouse?', 'I can see your house from here. Could. Sorry.'],
      hit: ['Clonk. Clonk. Clonk.', 'Another step in the right direction.'],
      miss: ['I tripped over a church.', 'Left leg says left. Right leg says no.'],
      youMiss: ['Speak up! I am forty feet away!', 'Oh dear. I felt something under my boot.'],
      low: ['My knees need oil… and a ladder…'],
      win: ['I will step over you, for once.'],
      lose: ['Timber! No, wait. Iron!'],
    },
  },
  siren: {
    name: 'Baron Cling', title: 'the Magnet',
    strategy: 'Do not lean on a single keepsake: it may just be stuck to him.',
    twists: [{ title: 'Attraction', text: 'In every round he pulls one of your keepsakes out of your bag, all you have of it. Never what you use yourself, what belongs to the cards, Big Heart, Acorn, Full Basket, Second Candle, Phoenix Feather or Giant\'s Thumb.' }],
    slept: 'was stuck to him in this round',
    inStory: {
      strategy: 'Whatever he picks up, a second one sticks to it. Count twice what has been played: the card you fear may be there again.',
      twists: [{ modifier: true, title: 'Stacked decks', text: 'Two decks cling together, and everybody plays two cards to a trick. Of equal cards the first one counts.' }],
    },
    bystanders: ['Surgeon Silas', 'Marksman Maud'],
    lines: {
      greet: ['I find you very attractive. Your pockets, I mean.', 'Come closer. No? You will.'],
      hit: ['Click.', 'It simply came to me.'],
      miss: ['Which way is north?!', 'How repulsive.'],
      youMiss: ['You seem a little… drawn.', 'Opposites attract. You lose, I win.'],
      low: ['I am losing… my pull…'],
      win: ['Stuck, are we? How sweet.'],
      lose: ['Take your spoons and go.'],
    },
  },
};
