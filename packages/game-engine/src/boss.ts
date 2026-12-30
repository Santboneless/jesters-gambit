// Boss battles (solo): short games against one opponent with a character of its own. The card game itself is
// unchanged; the battle sits on top and only reads the round results. Every point is a blow: points you score hit the
// boss, points you lose hurt you, and the same the other way round. Whoever runs out of life first has lost.
//
// A boss is a bot with a persona (what it wants and how it bids) and usually one house rule of its own. Bosses never
// see more than a player in their seat would. Life totals are tuned with tools/balance/bosses.ts.

import { createConfig } from './config.ts';
import type { ConfigOptions } from './config.ts';
import { applyAction, createGame, withDuel } from './game.ts';
import type { BotLevel, Persona } from './bot.ts';
import type { ActionResult, GameState, Modifiers, PlayerId, RoundResult } from './types.ts';
import { ROAD_BOSSES } from './roadbosses.ts';

/** Along the way of the story (D-196): first those who play plain cards, then one new rule after the other. */
export const BOSS_IDS = ['goblin', 'golem', 'giant', 'queen', 'witch', 'hydra', 'dragon', 'kraken', 'crusader', 'basilisk', 'sphinx', 'demon', 'king', 'siren', 'lich', 'jester', 'wizard'] as const;
/** These five were on the Road first, and are a little different there (roadbosses.ts). */
export const ROAD_BOSS_IDS = ['queen', 'golem', 'kraken', 'giant', 'siren'] as const;
export type BossId = (typeof BOSS_IDS)[number];
export type StoryBossId = BossId;

/** How hard the battles are: chosen before a battle, each with its own stars. */
export const DIFFICULTIES = ['easy', 'medium', 'hard', 'challenge'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const YOU_ID = 'you';
export const BOSS_ID = 'boss';
/** Your partner, against a boss who plays two against two. */
export const MATE_ID = 'mate';

/** What a boss says, and when. One line is picked at random. */
export type BossLines = Record<'greet' | 'hit' | 'miss' | 'youMiss' | 'low' | 'win' | 'lose', readonly string[]>;

export type Life = { you: number; boss: number };

export type Boss = {
  id: BossId;
  name: string;
  title: string;
  /** The card whose character it is. */
  card: number | 'wizard' | 'jester';
  /** How it plays, in a sentence: the hint a player gets. */
  strategy: string;
  /** Its house rules (none: a plain game). `modifier`: a rule every game can have, so the table explains it anyway. */
  twists: readonly { title: string; text: string; modifier?: boolean }[];
  /** The other seats: helpers of the boss share its life, bystanders only play cards. */
  heads: readonly string[];
  bystanders: readonly string[];
  /** Two against two: who plays with you. What the two of you score and lose counts by halves, and so it does for the boss and its head. */
  mate?: string;
  rounds: number;
  /** At medium; `bossAt` gives the boss at another difficulty. */
  life: Life;
  lifeAt: Record<Exclude<Difficulty, 'medium'>, Life>;
  options: Partial<ConfigOptions>;
  level: BotLevel;
  bystanderLevel: BotLevel;
  /** Challenge: the others at the table play for the boss. */
  ganged?: boolean;
  /** Not on the list until every other boss is beaten. */
  secret?: boolean;
  persona: Persona;
  /** From this round on every blow, both ways, counts one and a half times. */
  fierceFrom?: number;
  /** The boss heals what you lose when you miss your bid. */
  drains?: boolean;
  /**
   * The first time its life runs out it rises again with this share of it. From then on every blow, both ways, counts
   * `factor` times, and these modifiers are on in every round (`nextBattleRound`).
   */
  rises?: { life: number; factor: number; modifiers?: Partial<Modifiers> };
  /** So much of your damage bounces off in every round. */
  armour?: number;
  /** What every trick the boss wins costs you. */
  stomps?: number;
  /** What every bystander who misses their bid costs the boss: they are its guests. */
  shame?: number;
  // On the Road only (road.ts):
  /** The life it is measured by there, when its place in the story asks for another (`bossOnRoad`). */
  road?: number;
  /** In every round one of your keepsakes does nothing. */
  lulls?: boolean;
  /** Its points cost you so many times as much life: the further down the road, the harder they hit. */
  might?: number;
  lines: BossLines;
};

const STORY: readonly Boss[] = [
  {
    id: 'goblin', name: 'Grik', title: 'the Coin Thief', card: 2,
    strategy: 'Greedy. He bids one trick too many more often than not, so let him choke on it.',
    twists: [],
    heads: [], bystanders: ['Gnome Gus', 'Peasant Pip'], rounds: 10, life: { you: 270, boss: 150 }, road: 150,
    lifeAt: { easy: { you: 300, boss: 130 }, hard: { you: 200, boss: 160 }, challenge: { you: 190, boss: 155 } },
    options: {}, level: 'medium', bystanderLevel: 'medium', persona: { nerve: 0.8, budget: 30 },
    lines: {
      greet: ['Shiny tricks! All for Grik!', 'You bring coins? Grik takes coins.'],
      hit: ['Mine! Mine! Mine!', 'Into the sack it goes!'],
      miss: ['Grik was robbed!', 'Bah! Too many pockets, too few tricks.'],
      youMiss: ['Hee hee! You dropped something!', 'Clumsy hands, light purse!'],
      low: ['Grik… Grik can share?'],
      win: ['Grik keeps the coins AND your boots.'],
      lose: ["Take it! Take it! Grik didn't want it anyway!"],
    },
  },
  {
    id: 'witch', name: 'Wanda', title: 'of the Bog', card: 6,
    strategy: 'She always bids 0 and ducks every trick she can. Play low and leave her with one she cannot duck: every trick she wins hurts her.',
    twists: [{ title: 'Her brew', text: "The bids may never add up to the number of cards: in every round, someone must miss. If her 0 is forbidden, she bids 1." }],
    heads: [], bystanders: ['Archer Ash', 'Troll Tor'], rounds: 10, life: { you: 190, boss: 170 }, road: 145,
    lifeAt: { easy: { you: 210, boss: 140 }, hard: { you: 140, boss: 180 }, challenge: { you: 140, boss: 195 } },
    options: { forbidBidSumEqualsHandSize: true }, level: 'medium', bystanderLevel: 'medium', persona: { zero: true, budget: 60 },
    lines: {
      greet: ['A pinch of nothing, a spoon of zero…', 'Come closer, dear. The pot is still empty.'],
      hit: ['Nothing! Delicious nothing!', 'It simmers just as I like it.'],
      miss: ['Who put a trick in my soup?!', 'Ugh. It boiled over.'],
      youMiss: ['That one was for you, dearie.', 'Did it taste bitter?'],
      low: ['My poor cauldron has a crack…'],
      win: ['Toad it is, then. Ribbit.'],
      lose: ['I shall be back with a bigger pot!'],
    },
  },
  {
    id: 'crusader', name: 'Sir Cole', title: 'the Crusader', card: 8,
    strategy: 'Bids carefully, then uses the sword to spoil a bid that looks safe. Yours, usually.',
    twists: [{ modifier: true, title: 'Double-edged sword', text: 'From round 3, once the bids are in, each player may push one other bid up or down, and pays for it with their own.' }],
    heads: [], bystanders: ['Queen Maud the Fair', 'Brother Ambrose'], rounds: 10, life: { you: 250, boss: 145 }, road: 115,
    lifeAt: { easy: { you: 280, boss: 135 }, hard: { you: 200, boss: 155 }, challenge: { you: 190, boss: 165 } },
    options: { modifiers: { doubleEdge: true } }, level: 'medium', bystanderLevel: 'medium', persona: { budget: 60, cares: { [YOU_ID]: -0.25 } },
    lines: {
      greet: ['Draw your cards, stranger.', 'My blade cuts both ways. Mostly your way.'],
      hit: ['Steel keeps its word.', 'As sworn.'],
      miss: ['A dent. Nothing more.', 'My own edge…'],
      youMiss: ['Your guard was open.', 'You bid with your chin up.'],
      low: ['I kneel to no one!'],
      win: ['Yield. There is no shame in it.'],
      lose: ['Well fought. The road is yours.'],
    },
  },
  {
    id: 'basilisk', name: 'Vesper', title: 'the Basilisk', card: 18,
    strategy: 'Reads the cards you cannot see. Bid on what you know and look at what the others are missing.',
    twists: [{ modifier: true, title: 'Stone gaze', text: 'While bidding, half your cards (at most 3) are face down for you, but the others see them. Theirs are open to you.' }],
    heads: [], bystanders: ['Archer Ash', 'Sir Kay'], rounds: 10, life: { you: 220, boss: 145 }, road: 125,
    lifeAt: { easy: { you: 240, boss: 105 }, hard: { you: 190, boss: 155 }, challenge: { you: 180, boss: 175 } },
    options: { modifiers: { halfBlind: true } }, level: 'medium', bystanderLevel: 'medium', persona: { sharp: 30 },
    lines: {
      greet: ['Look at me. Go on. Jussst once.', 'I sssee your cardsss. Do you?'],
      hit: ['Asss I sssaw it.', 'The ssstone never liesss.'],
      miss: ['Sssomething in my eye…', 'Hsss!'],
      youMiss: ['You did not sssee it coming.', 'Ssstiff fingers?'],
      low: ['My ssscales… they crack…'],
      win: ['A fine ssstatue for my garden.'],
      lose: ['You… looked away. Clever.'],
    },
  },
  {
    id: 'hydra', name: 'The Hydra', title: 'three heads, one life', card: 17,
    strategy: 'All three opponents are one beast. The heads help each other to their bids and share one life.',
    twists: [{ title: 'Three heads', text: 'Every head counts for a third: a third of what it scores hurts you, and a third of what it loses hurts all three.' }],
    heads: ['Left head', 'Right head'], bystanders: [], rounds: 10, life: { you: 220, boss: 115 }, road: 125,
    lifeAt: { easy: { you: 220, boss: 105 }, hard: { you: 195, boss: 145 }, challenge: { you: 170, boss: 160 } },
    options: {}, level: 'medium', bystanderLevel: 'medium', persona: { budget: 120 },
    lines: {
      greet: ['We are hungry. I am hungry. Quiet, both of you!', 'Which one of us do you want to lose to?'],
      hit: ['We planned that! No, I did!', 'Snap! Snap! Snap!'],
      miss: ['That was HIS trick!', 'Ow! Which one of us was that?'],
      youMiss: ['Mine! No, mine! No, ours!', 'It tastes of wrong bids.'],
      low: ['Two heads are… still better than one…'],
      win: ['Burp. Pardon us.'],
      lose: ['This is YOUR fault. And yours!'],
    },
  },
  {
    id: 'sphinx', name: 'Neferu', title: 'the Sphinx', card: 25,
    strategy: 'She studies the table and bets on what the others will do. Be hard to read.',
    twists: [{ modifier: true, title: 'Riddles', text: "With your bid you may also bet on how many tricks another player wins." }],
    heads: [], bystanders: ['Nell the Necromancer', 'King Ralf'], rounds: 10, life: { you: 250, boss: 145 }, road: 130,
    lifeAt: { easy: { you: 230, boss: 115 }, hard: { you: 200, boss: 170 }, challenge: { you: 180, boss: 175 } },
    options: { modifiers: { sideBets: true } }, level: 'hard', bystanderLevel: 'medium', persona: { sharp: 80 },
    lines: {
      greet: ['Answer me: how many tricks will you win? I already know.', 'Three thousand years, and still they bid too high.'],
      hit: ['As it was written.', 'The answer was obvious.'],
      miss: ['Curious. The stars said otherwise.', 'An unexpected answer.'],
      youMiss: ['Wrong. The answer was one less.', 'You did not listen to the question.'],
      low: ['Impossible. You are… a riddle.'],
      win: ['Another one who never understood the question.'],
      lose: ['At last. A worthy answer.'],
    },
  },
  {
    id: 'dragon', name: 'Ignara', title: 'the Dragon', card: 13,
    strategy: 'She plays to hurt you, even if it costs her. Survive the small rounds and strike when the fire starts.',
    twists: [{ title: 'Dragonfire', text: 'From round 5 on, every blow counts one and a half times, for both of you.' }],
    heads: [], bystanders: ['Griffin Greta', 'Troll Tor'], rounds: 10, life: { you: 260, boss: 125 }, road: 160,
    lifeAt: { easy: { you: 270, boss: 115 }, hard: { you: 220, boss: 155 }, challenge: { you: 220, boss: 180 } },
    options: {}, level: 'hard', bystanderLevel: 'medium', persona: { sharp: 60, cares: { [YOU_ID]: -0.5 } }, fierceFrom: 5,
    lines: {
      greet: ['You smell of courage. And of butter.', 'Kneel, or be toast.'],
      hit: ['BURN.', 'Feel that? That was a small one.'],
      miss: ['You scratched a scale. How dare you.', 'Grrrrh.'],
      youMiss: ['Crispy.', 'Your cards are on fire. So are you.'],
      low: ['Enough games. NOW I am angry.'],
      win: ['Ashes. As usual.'],
      lose: ['The hoard… is yours…'],
    },
  },
  {
    id: 'lich', name: 'Mortimer', title: 'the Lich', card: 21,
    strategy: 'Remembers every card ever played and never makes the same mistake twice. Your mistakes feed him.',
    twists: [{ title: 'Life drain', text: 'Whenever you miss your bid, the Lich heals as much as you lose.' }],
    heads: [], bystanders: ['Nell the Necromancer', 'Sir Kay'], rounds: 11, life: { you: 230, boss: 115 }, road: 115,
    lifeAt: { easy: { you: 250, boss: 105 }, hard: { you: 180, boss: 145 }, challenge: { you: 170, boss: 165 } },
    options: {}, level: 'hard', bystanderLevel: 'hard', persona: { sharp: 120, budget: 700, cares: { [YOU_ID]: -0.35 } }, drains: true,
    lines: {
      greet: ['I have waited nine hundred years for a decent opponent. Pity.', 'Sit. The dead have time.'],
      hit: ['I remember every card.', 'Inevitable.'],
      miss: ['Hm. A bone out of place.', 'I must be getting old.'],
      youMiss: ['Mmm. Fresh despair.', 'Thank you. I feel younger.'],
      low: ['No… not again…'],
      win: ['Join the others. Mind the pile.'],
      lose: ['Finally… some rest.'],
    },
  },
  {
    id: 'jester', name: 'The Jester', title: 'whose gambit this is', card: 'jester',
    strategy: 'No plan at all, or the best one of all. The rules change every round, and only he finds it funny.',
    twists: [{ modifier: true, title: "The Jester's wheel", text: 'Every round has another special rule, drawn when the cards are dealt.' }],
    heads: [], bystanders: ['Demon Dax', 'The Archmage'], rounds: 12, life: { you: 250, boss: 180 }, road: 180,
    lifeAt: { easy: { you: 250, boss: 150 }, hard: { you: 220, boss: 205 }, challenge: { you: 210, boss: 235 } },
    options: { modifiers: { wild: true } }, level: 'hard', bystanderLevel: 'hard', persona: { sharp: 100, budget: 500, cares: { [YOU_ID]: -0.35 } },
    lines: {
      greet: ['Welcome to my gambit! Lose your bids, not your head!', 'Rules? I had some here a moment ago…'],
      hit: ['Ta-daaa!', 'And for my next trick… that was it!'],
      miss: ['I meant to do that!', 'Oops! Wrong pocket!'],
      youMiss: ['HA HA! Do it again!', 'The audience loves you! I am the audience!'],
      low: ['Is it hot in here, or is it the spotlight?'],
      win: ['Applause! Curtain! Good night!'],
      lose: ['You win? YOU win? Ha… ha ha… HA HA HA!'],
    },
  },
  {
    id: 'wizard', name: 'The Sorcerer', title: 'who dealt the first card', card: 'wizard', secret: true,
    strategy: 'He thinks every card through and remembers them all. Expect Sorcerers everywhere, and do not celebrate when he falls: the worst comes after that.',
    twists: [
      { title: 'Eight Sorcerers', text: 'The deck holds eight Sorcerers instead of four. Even your best card may not be safe.' },
      { title: 'Second life', text: 'When his life runs out for the first time he rises again with more than half of it, and brings chaos: from then on every hand passes to the left after the bids, and every blow counts one and a half times, for both of you.' },
    ],
    heads: [], bystanders: ['The Jester', 'Mortimer'], rounds: 12, life: { you: 245, boss: 125 }, road: 125,
    lifeAt: { easy: { you: 275, boss: 120 }, hard: { you: 220, boss: 145 }, challenge: { you: 210, boss: 160 } },
    options: { wizards: 8 }, level: 'hard', bystanderLevel: 'hard', persona: { sharp: 140, budget: 500, cares: { [YOU_ID]: -0.4 } }, rises: { life: 0.6, factor: 1.5, modifiers: { chaos: true } },
    lines: {
      greet: ['So the Jester has finally lost. I was running out of cards to lend him.', 'Every card in your hand was mine once. They still listen to me.'],
      hit: ['I wrote that trick.', 'Precisely as foreseen.'],
      miss: ['Interesting. That was not in the book.', 'You surprise me. Few have.'],
      youMiss: ['You read the cards. I read you.', 'A small lesson. The first of many.'],
      low: ['Enough. Let us play by MY rules.'],
      win: ['Shuffle, apprentice. We begin again.'],
      lose: ['At last… Take the hat. It is yours now.'],
    },
  },
  {
    id: 'demon', name: 'Dax', title: 'the Demon', card: 29,
    strategy: 'He never plays alone, so neither do you. Your partner tries to help: leave them the tricks they have bid.',
    twists: [{ modifier: true, title: 'Teams', text: 'Two against two: you and the partner he has picked for you against him and his imp. Half of what each of the two scores counts, and half of what each loses.' }],
    heads: ['Imp Inky'], bystanders: [], mate: 'Unicorn Una', rounds: 10, life: { you: 220, boss: 175 }, road: 150,
    lifeAt: { easy: { you: 240, boss: 185 }, hard: { you: 200, boss: 180 }, challenge: { you: 180, boss: 215 } },
    options: { modifiers: { teams: true } }, level: 'hard', bystanderLevel: 'medium', persona: { sharp: 60 },
    lines: {
      greet: ['Sign here. And here. The small print? What small print?', 'I have found you a partner. You can thank me later. In writing.'],
      hit: ['It was all in the contract.', 'A pleasure doing business.'],
      miss: ['Inky! We talked about this!', 'I shall take that off somebody\'s wages.'],
      youMiss: ['Read the clause about mistakes. All nine pages.', 'And your partner pays half. How lovely.'],
      low: ['Perhaps we could… renegotiate?'],
      win: ['Paid in full. Next, please.'],
      lose: ['Torn up! My beautiful contract!'],
    },
  },
  {
    id: 'king', name: 'King Ralf', title: 'who has laid a place for you', card: 12,
    strategy: 'A full table: seven players, and tricks are rare. His guests must look good, so spoil their bids, and it is he who pays.',
    twists: [{ title: 'The banquet', text: 'Seven sit at his table, and five of them are his guests. Every guest who misses a bid embarrasses the host, and costs him 4 life.' }],
    heads: [], bystanders: ['Peasant Pip', 'Griffin Greta', 'Brother Ambrose', 'Archer Ash', 'Nell the Necromancer'], rounds: 8, life: { you: 200, boss: 165 }, road: 150,
    lifeAt: { easy: { you: 220, boss: 170 }, hard: { you: 180, boss: 175 }, challenge: { you: 170, boss: 190 } },
    options: {}, level: 'hard', bystanderLevel: 'medium',
    // A guest's kept bid is worth to him about what a missed one costs him.
    persona: { sharp: 80, budget: 150, cares: { guest1: 0.13, guest2: 0.13, guest3: 0.13, guest4: 0.13, guest5: 0.13 } }, shame: 4,
    lines: {
      greet: ['Sit, sit! There is always room for one more. Mostly for one less.', 'You are late. The soup is not.'],
      hit: ['A toast! To me!', 'Seconds, anybody?'],
      miss: ['Who moved my chair?', 'More gravy. Quickly. Nobody look.'],
      youMiss: ['Ha! Your sleeve is in the soup!', 'We do not play with our food here. Or so badly.'],
      low: ['Is it… already time for the bill?'],
      win: ['You wash up. All of it.'],
      lose: ['Take the good spoon. You have earned it.'],
    },
  },
];
/** The others came from the Road (roadbosses.ts). What is different here: their life, and Nerine, whose song has nothing to put to sleep. */
const FROM_THE_ROAD: Record<(typeof ROAD_BOSS_IDS)[number], Partial<Boss>> = {
  golem: { life: { you: 260, boss: 95 }, lifeAt: { easy: { you: 290, boss: 90 }, hard: { you: 200, boss: 95 }, challenge: { you: 190, boss: 110 } } },
  giant: { life: { you: 270, boss: 125 }, lifeAt: { easy: { you: 290, boss: 120 }, hard: { you: 220, boss: 135 }, challenge: { you: 210, boss: 145 } }, level: 'medium' },
  queen: { life: { you: 250, boss: 115 }, lifeAt: { easy: { you: 270, boss: 105 }, hard: { you: 200, boss: 145 }, challenge: { you: 180, boss: 145 } } },
  kraken: { life: { you: 230, boss: 155 }, lifeAt: { easy: { you: 245, boss: 135 }, hard: { you: 200, boss: 170 }, challenge: { you: 185, boss: 165 } } },
  siren: {
    life: { you: 240, boss: 125 }, lifeAt: { easy: { you: 250, boss: 125 }, hard: { you: 195, boss: 130 }, challenge: { you: 180, boss: 140 } }, lulls: false, road: 130,
    strategy: 'Everything she sings comes back. Count twice what has been played: the card you fear may be there a second time.',
    twists: [{ modifier: true, title: 'Stacked decks', text: 'Her song has an echo: two decks in one, and everybody plays two cards to a trick. Of equal cards the first one counts.' }],
    options: { modifiers: { stacked: true } },
    // Two cards to a trick: in the eighth round that is a hand of sixteen.
    rounds: 8,
  },
};
/** All of the story, in its order: the one who comes last is a secret. */
export const BOSSES: readonly Boss[] = BOSS_IDS.map((id) => {
  const own = STORY.find((b) => b.id === id);
  return own ?? { ...ROAD_BOSSES.find((b) => b.id === id)!, ...FROM_THE_ROAD[id as keyof typeof FROM_THE_ROAD] };
});

/** The boss as it plays at this difficulty. Its character and its house rules stay; its wits and the life totals change. */
export function bossAt(boss: Boss, difficulty: Difficulty): Boss {
  if (difficulty === 'medium') return boss;
  const life = boss.lifeAt[difficulty];
  const p = boss.persona;
  if (difficulty === 'easy') return { ...boss, life, level: 'medium', bystanderLevel: 'medium', persona: { ...p, sharp: 0, budget: Math.min(p.budget ?? 60, 25) } };
  const top = difficulty === 'challenge';
  // Greed and a love of zero are bids of their own; everyone else thinks their bid through.
  const ownBids = !!p.nerve || !!p.zero;
  return {
    ...boss, life, level: 'hard', bystanderLevel: top ? 'hard' : boss.bystanderLevel, ganged: top,
    persona: {
      ...p,
      ...(p.nerve ? { nerve: p.nerve * (top ? 0.3 : 0.6) } : {}),
      sharp: ownBids ? 0 : Math.max(p.sharp ?? 0, top ? 150 : 80),
      budget: Math.max(p.budget ?? 0, top ? 500 : 250),
      cares: { ...p.cares, [YOU_ID]: Math.min(p.cares?.[YOU_ID] ?? 0, top ? -0.5 : -0.3) },
    },
  };
}

export { ROAD_BOSSES };
export const bossById = (id: BossId): Boss => BOSSES.find((b) => b.id === id)!;
/** As it plays on the Road. `echo`: Nerine sings there as in the story, with stacked decks (on the two long roads, D-201). */
export function bossOnRoad(id: BossId, echo = false): Boss {
  const own = id === 'siren' && echo ? undefined : ROAD_BOSSES.find((b) => b.id === id);
  if (own) return own;
  const b = bossById(id);
  return { ...b, life: { ...b.life, boss: b.road ?? b.life.boss } };
}

/** Seats around the table for a battle, in turn order: the boss sits opposite you, the others left and right. Two against two: there your partner sits. */
export function battlePlayers(boss: Boss, yourName: string): { id: PlayerId; name: string }[] {
  const others = [
    ...boss.heads.map((name, i) => ({ id: `head${i + 2}`, name })),
    ...boss.bystanders.map((name, i) => ({ id: `guest${i + 1}`, name })),
  ];
  if (boss.mate) return [{ id: YOU_ID, name: yourName }, { id: BOSS_ID, name: boss.name }, { id: MATE_ID, name: boss.mate }, ...others];
  const left = Math.ceil(others.length / 2);
  return [{ id: YOU_ID, name: yourName }, ...others.slice(0, left), { id: BOSS_ID, name: boss.name }, ...others.slice(left)];
}

export const isBossSide = (id: PlayerId) => id === BOSS_ID || id.startsWith('head');

export function createBattle(boss: Boss, yourName: string, seed: number, firstDealer = 0): GameState {
  const players = battlePlayers(boss, yourName);
  const config = createConfig({ playerCount: players.length, rounds: boss.rounds, firstDealer, ...boss.options });
  return createGame({ players, config, seed });
}

/** How a seat other than yours plays in this battle. */
export function battleBot(boss: Boss, id: PlayerId): { level: BotLevel; persona: Persona } {
  // Whatever the difficulty: your partner is on your side. (Your points count for them as much as their own: sim.ts knows the teams.)
  if (id === MATE_ID) return { level: boss.bystanderLevel, persona: { budget: 120, sharp: 40, cares: { [BOSS_ID]: -0.3, head2: -0.3 } } };
  if (!isBossSide(id)) return { level: boss.bystanderLevel, persona: boss.ganged ? { budget: 200, cares: { [YOU_ID]: -0.6, [BOSS_ID]: 0.4 } } : {} };
  // The heads of one beast want each other to succeed.
  const family = boss.heads.length ? Object.fromEntries([BOSS_ID, ...boss.heads.map((_, i) => `head${i + 2}`)].filter((h) => h !== id).map((h) => [h, 0.6])) : {};
  return { level: boss.level, persona: { ...boss.persona, cares: { ...family, ...boss.persona.cares } } };
}

/**
 * What one round did to both sides. What the boss's own rules had to do with it, before any factor: `bounced` off its stone,
 * `stomped` by its feet, `shamed` by its guests, and `slip`: what it lost by its own missed bid.
 */
export type Blows = { round: number; toBoss: number; toYou: number; healed: number; you: number; boss: number; rose?: boolean; bounced?: number; stomped?: number; shamed?: number; slip?: number };
export type Battle = {
  you: number;
  boss: number;
  max: { you: number; boss: number };
  blows: Blows[];
  /** Null while it goes on. */
  winner: 'you' | 'boss' | null;
  /** Neither side is ahead at the end: the coin decides (`battleDuel`). */
  draw: boolean;
  /** It has risen again (`rises`). */
  risen: boolean;
};

/** Did they miss the bid they played for? Under chaos that is the one that came with their cards. (Their points don't say it: a side bet or somebody else's cards count there, too.) */
export const missedBid = (r: RoundResult, id: PlayerId): boolean => (r.bids[r.handFrom?.[id] ?? id] ?? 0) !== (r.tricksWon[id] ?? 0);

/** The state of a battle after these rounds. `coin`: who won the toss after a draw. */
export function battleState(boss: Boss, history: readonly RoundResult[], coin: PlayerId | null = null): Battle {
  const max = { ...boss.life };
  const b: Battle = { you: max.you, boss: max.boss, max, blows: [], winner: null, draw: false, risen: false };
  for (const r of history) {
    if (b.winner || b.draw) break;
    const factor = boss.fierceFrom !== undefined && r.round >= boss.fierceFrom ? 1.5 : b.risen ? boss.rises!.factor : 1;
    const own = boss.mate ? [YOU_ID, MATE_ID] : [YOU_ID];
    const part = (sign: 1 | -1) => own.reduce((a, id) => a + Math.max(0, sign * (r.scoreDelta[id] ?? 0)), 0) / own.length;
    const [won, lost] = [part(1), part(-1)];
    const theirs = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).map(([, d]) => d);
    const share = 1 / Math.max(1, theirs.length);
    const gain = theirs.reduce((a, d) => a + Math.max(0, d), 0) * share;
    const loss = theirs.reduce((a, d) => a + Math.max(0, -d), 0) * share;
    // Stone stops your blows, not what he does to himself.
    const bounced = Math.min(boss.armour ?? 0, won);
    const stomped = (boss.stomps ?? 0) * Object.entries(r.tricksWon).reduce((n, [id, t]) => n + (isBossSide(id) ? t : 0), 0);
    const shamed = (boss.shame ?? 0) * Object.keys(r.bids).filter((id) => id !== YOU_ID && !isBossSide(id) && missedBid(r, id)).length;
    const toBoss = Math.round((won - bounced + loss + shamed) * factor);
    const toYou = Math.round((lost + gain + stomped) * factor);
    b.boss = Math.max(0, b.boss - toBoss);
    b.you = Math.max(0, b.you - toYou);
    // A dead Lich drains nobody.
    const healed = boss.drains && b.boss > 0 ? Math.min(max.boss - b.boss, Math.round(lost * factor)) : 0;
    b.boss += healed;
    const rose = !!boss.rises && !b.risen && b.boss === 0;
    if (rose) {
      b.risen = true;
      b.boss = Math.round(max.boss * boss.rises!.life);
    }
    b.blows.push({ round: r.round, toBoss, toYou, healed, you: b.you, boss: b.boss, ...(rose ? { rose } : {}), ...(bounced ? { bounced } : {}), ...(stomped ? { stomped } : {}), ...(shamed ? { shamed } : {}), ...(loss ? { slip: Math.round(loss) } : {}) });
    if (b.you === 0 && b.boss === 0) b.draw = true;
    else if (b.boss === 0) b.winner = 'you';
    else if (b.you === 0) b.winner = 'boss';
  }
  // Out of rounds: the greater share of life wins.
  if (!b.winner && !b.draw && history.length >= boss.rounds) {
    const lead = b.you * max.boss - b.boss * max.you;
    if (lead) b.winner = lead > 0 ? 'you' : 'boss';
    else b.draw = true;
  }
  if (b.draw && coin) b.winner = coin === YOU_ID ? 'you' : 'boss';
  return b;
}

/** Deals the next round of a battle. A boss that has risen again brings its new rules with it. */
export function nextBattleRound(boss: Boss, state: GameState): ActionResult {
  const extra = boss.rises?.modifiers;
  const on = extra && battleState(boss, state.history).risen;
  return applyAction(on ? { ...state, config: { ...state.config, modifiers: { ...state.config.modifiers!, ...extra } } } : state, { type: 'startNextRound' });
}

/** A draw: you and the boss toss the coin for it (RULES.md §8), and you call. */
export const battleDuel = (state: GameState): GameState => withDuel(state, [YOU_ID, BOSS_ID]);

/** One star for winning, two with a third of your life left, three with two thirds. */
export function battleStars(b: Battle): 0 | 1 | 2 | 3 {
  if (b.winner !== 'you') return 0;
  const left = b.you / b.max.you;
  return left >= 2 / 3 ? 3 : left >= 1 / 3 ? 2 : 1;
}
