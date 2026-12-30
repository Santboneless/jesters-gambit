// The five bosses that were on the Road first (D-162): with the ten of the story from then (boss.ts) they are the fifteen of the Road. They work the
// same way, but some of their rules look at things that only the Road has, like the keepsakes in your bag (road.ts).
// In the story their life is another (boss.ts, D-193); here only the life at medium counts, and the place where they stand makes the rest (`roadBoss`).
// (Only types from boss.ts: it takes these in, so that `bossById` knows everybody.)

import type { Boss } from './boss.ts';

const has = (boss: number): Pick<Boss, 'life' | 'lifeAt' | 'rounds'> => {
  const life = { you: 240, boss };
  return { life, lifeAt: { easy: life, hard: life, challenge: life }, rounds: 10 };
};

export const ROAD_BOSSES: readonly Boss[] = [
  {
    id: 'queen', name: 'Queen Maud', title: 'who is not amused', card: 11,
    strategy: 'At her table the colours are followed, so high cards of every colour win more than you are used to. Trumps have to wait their turn.',
    twists: [{ title: 'Court manners', text: 'If you have the colour that was led, you follow it. No trump instead: only a Sorcerer or a Jester may cut in.' }],
    heads: [], bystanders: ['King Ralf', 'Sir Kay'], ...has(140),
    options: { mayTrumpInsteadOfFollowing: false }, level: 'medium', bystanderLevel: 'medium', persona: { sharp: 20 },
    lines: {
      greet: ['Elbows off the table. We are about to win.', 'You may bid. You may also curtsy.'],
      hit: ['Naturally.', 'We expected nothing less of ourselves.'],
      miss: ['That did not happen. Nobody saw it.', 'Somebody will be blamed for this.'],
      youMiss: ['How very common.', 'We shall pretend not to laugh. Ha.'],
      low: ['Guards! …Guards?'],
      win: ['You may go. Backwards, please.'],
      lose: ['We wished to retire anyway.'],
    },
  },
  {
    id: 'golem', name: 'Old Clod', title: 'the Golem', card: 15,
    strategy: 'Slow and honest, but small blows do nothing to him. Bid high, keep it, and hit him with everything at once.',
    twists: [{ title: 'Stone skin', text: 'In every round the first 6 of your damage bounce off him. What a missed bid costs him, he feels.' }],
    heads: [], bystanders: ['Troll Tor', 'Gnome Gus'], ...has(120),
    options: {}, level: 'medium', bystanderLevel: 'medium', persona: { budget: 60 }, armour: 6,
    lines: {
      greet: ['Hm. Guest.', 'You sit. I… already sit.'],
      hit: ['Heavy.', 'Good. Stone.'],
      miss: ['…Crumb.', 'Something fell off.'],
      youMiss: ['Soft.', 'You broke. Quick.'],
      low: ['Is that… a crack?'],
      win: ['Now you are gravel.'],
      lose: ['Good place… for a garden.'],
    },
  },
  {
    id: 'kraken', name: 'Little Dot', title: 'the Kraken', card: 19,
    strategy: 'Eight arms, and she wants something in every one of them: she often bids one too many. Count the colours, there are five.',
    twists: [{ title: 'Ink', text: 'There is ink all over the cards: the deck has a fifth colour, Onyx, which is black. It can be trump, like any other.' }],
    heads: [], bystanders: ['Siren Sal', 'Goblin Grub'], ...has(130),
    options: { extraSuits: ['black'] }, level: 'medium', bystanderLevel: 'medium', persona: { nerve: 0.4, budget: 80 },
    lines: {
      greet: ['Eight arms, one hand of cards. Guess how I feel.', 'Come in, the water is horrible.'],
      hit: ['Got it! Got it! Got it! Got it!', 'And that one, and that one. Thank you.'],
      miss: ['Which arm was that?!', 'It slipped. Everything down here is wet.'],
      youMiss: ['Only two hands? Oh, you poor thing.', 'A bit of ink in your eye?'],
      low: ['I can still count on… three of them…'],
      win: ['Down you go. Mind the anchor.'],
      lose: ['Pull the plug, then. See if I care.'],
    },
  },
  {
    id: 'giant', name: 'Bertram', title: 'the Giant', card: 22,
    strategy: 'Where he treads, it hurts. Take the tricks yourself, or let the others have them: anyone but him.',
    twists: [{ title: 'Big feet', text: 'Every trick he wins costs you 6 life, whatever he bid.' }],
    heads: [], bystanders: ['Peasant Pip', 'Griffin Greta'], ...has(135),
    options: {}, level: 'hard', bystanderLevel: 'medium', persona: { nerve: 0.5, budget: 120 }, stomps: 6,
    lines: {
      greet: ['Oh! Is somebody down there?', 'Sorry about your roof.'],
      hit: ['Oops. Was that yours?', 'STOMP. Hee.'],
      miss: ['I stood on my own foot.', 'Your cards are so small!'],
      youMiss: ['Did you say something? You are very far away.', 'Crunch. Was that important?'],
      low: ['My knees… are a long way up…'],
      win: ['I will put you on my shelf.'],
      lose: ['Careful, everybody! I am going to faint!'],
    },
  },
  {
    id: 'siren', name: 'Nerine', title: 'the Siren', card: 26,
    strategy: 'Do not lean on a single keepsake: she may just be singing it to sleep.',
    twists: [{ title: 'Lullaby', text: 'In every round one of your keepsakes sleeps, all you have of it. Never what you use yourself, what belongs to the cards, Big Heart, Acorn, Full Basket, Second Candle, Phoenix Feather or Giant\'s Thumb.' }],
    heads: [], bystanders: ['Unicorn Una', 'Archer Ash'], ...has(130),
    options: {}, level: 'hard', bystanderLevel: 'medium', persona: { sharp: 100, cares: { you: -0.3 } }, lulls: true,
    lines: {
      greet: ['Hush now. Put everything down.', 'I know a song about you. It is short.'],
      hit: ['La, la, laaa.', 'In perfect tune.'],
      miss: ['A frog in my throat. He will be sorry.', 'Who is out of tune here?!'],
      youMiss: ['Sleepy, darling?', 'You were humming along. I saw it.'],
      low: ['My voice… it breaks…'],
      win: ['Sleep well. Deep, deep down.'],
      lose: ['No encore, then.'],
    },
  },
];
