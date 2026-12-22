// Boss battles (solo): short games against one opponent with a character of its own. The card game itself is
// unchanged; the battle sits on top and only reads the round results. Every point is a blow: points you score hit the
// boss, points you lose hurt you, and the same the other way round. Whoever runs out of life first has lost.
//
// A boss is a bot with a persona (what it wants and how it bids) and usually one house rule of its own. Bosses never
// see more than a player in their seat would. Life totals are tuned with tools/balance/bosses.ts.

import { createConfig } from './config.ts';
import type { ConfigOptions } from './config.ts';
import { createGame } from './game.ts';
import type { BotLevel, Persona } from './bot.ts';
import type { GameState, PlayerId, RoundResult } from './types.ts';

export const BOSS_IDS = ['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon', 'lich', 'jester'] as const;
export type BossId = (typeof BOSS_IDS)[number];

export const YOU_ID = 'you';
export const BOSS_ID = 'boss';

/** What a boss says, and when. One line is picked at random. */
export type BossLines = Record<'greet' | 'hit' | 'miss' | 'youMiss' | 'low' | 'win' | 'lose', readonly string[]>;

export type Boss = {
  id: BossId;
  name: string;
  title: string;
  /** The card whose character it is. */
  card: number | 'wizard' | 'jester';
  /** How it plays, in a sentence: the hint a player gets. */
  strategy: string;
  /** Its house rule, or null for a plain game. */
  twist: { title: string; text: string } | null;
  /** The other seats: helpers of the boss share its life, bystanders only play cards. */
  heads: readonly string[];
  bystanders: readonly string[];
  rounds: number;
  life: { you: number; boss: number };
  options: Partial<ConfigOptions>;
  level: BotLevel;
  bystanderLevel: BotLevel;
  persona: Persona;
  /** From this round on every blow, both ways, counts one and a half times. */
  fierceFrom?: number;
  /** The boss heals what you lose when you miss your bid. */
  drains?: boolean;
  lines: BossLines;
};

export const BOSSES: readonly Boss[] = [
  {
    id: 'goblin', name: 'Grik', title: 'the Coin Thief', card: 2,
    strategy: 'Greedy. He bids one trick too many more often than not, so let him choke on it.',
    twist: null,
    heads: [], bystanders: ['Gnome Gus', 'Peasant Pip'], rounds: 10, life: { you: 180, boss: 150 },
    options: {}, level: 'medium', bystanderLevel: 'medium', persona: { nerve: 0.55 },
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
    strategy: 'She wants no tricks at all and hands hers to you. Watch out when you bid low.',
    twist: { title: 'Her brew', text: "The bids may never add up to the number of cards: in every round, someone must miss." },
    heads: [], bystanders: ['Archer Ash', 'Troll Tor'], rounds: 10, life: { you: 185, boss: 145 },
    options: { forbidBidSumEqualsHandSize: true }, level: 'medium', bystanderLevel: 'medium', persona: { zero: 0.16, budget: 120 },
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
    twist: { title: 'Double-edged sword', text: 'From round 3, once the bids are in, each player may push one other bid up or down, and pays for it with their own.' },
    heads: [], bystanders: ['Queen Maud the Fair', 'Brother Ambrose'], rounds: 10, life: { you: 195, boss: 150 },
    options: { modifiers: { doubleEdge: true } }, level: 'medium', bystanderLevel: 'medium', persona: { budget: 160, cares: { [YOU_ID]: -0.4 } },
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
    id: 'basilisk', name: 'Szeth', title: 'the Basilisk', card: 18,
    strategy: 'Reads the cards you cannot see. Bid on what you know and look at what the others are missing.',
    twist: { title: 'Stone gaze', text: 'While bidding, half your cards (at most 3) are face down for you, but the others see them. Theirs are open to you.' },
    heads: [], bystanders: ['Archer Ash', 'Sir Kay'], rounds: 10, life: { you: 180, boss: 160 },
    options: { modifiers: { halfBlind: true } }, level: 'hard', bystanderLevel: 'medium', persona: { sharp: 60 },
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
    twist: { title: 'Three heads', text: 'Every head bites with a third of its points, and every head that misses its bid bleeds for all of them.' },
    heads: ['Left head', 'Right head'], bystanders: [], rounds: 10, life: { you: 190, boss: 165 },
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
    twist: { title: 'Riddles', text: "With your bid you may also bet on how many tricks another player wins." },
    heads: [], bystanders: ['Nell the Necromancer', 'King Ralf'], rounds: 10, life: { you: 190, boss: 170 },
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
    twist: { title: 'Dragonfire', text: 'From round 5 on, every blow counts one and a half times, for both of you.' },
    heads: [], bystanders: ['Griffin Greta', 'Troll Tor'], rounds: 10, life: { you: 215, boss: 215 },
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
    twist: { title: 'Life drain', text: 'Whenever you miss your bid, the Lich heals as much as you lose.' },
    heads: [], bystanders: ['Nell the Necromancer', 'Sir Kay'], rounds: 11, life: { you: 215, boss: 175 },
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
    twist: { title: "The Jester's wheel", text: 'Every round has another special rule, drawn when the cards are dealt.' },
    heads: [], bystanders: ['Demon Dax', 'The Archmage'], rounds: 12, life: { you: 225, boss: 235 },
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
];

export const bossById = (id: BossId): Boss => BOSSES.find((b) => b.id === id)!;

/** Seats around the table for a battle: you, the boss (and its heads) and the bystanders. */
export function battlePlayers(boss: Boss, yourName: string): { id: PlayerId; name: string }[] {
  return [
    { id: YOU_ID, name: yourName },
    { id: BOSS_ID, name: boss.name },
    ...boss.heads.map((name, i) => ({ id: `head${i + 2}`, name })),
    ...boss.bystanders.map((name, i) => ({ id: `guest${i + 1}`, name })),
  ];
}

const isBossSide = (id: PlayerId) => id === BOSS_ID || id.startsWith('head');

/** A battle's game. `seats`: the order around the table (default: you, boss, others). */
export function createBattle(boss: Boss, yourName: string, seed: number, seats?: { id: PlayerId; name: string }[], firstDealer = 0): GameState {
  const players = seats ?? battlePlayers(boss, yourName);
  const config = createConfig({ playerCount: players.length, rounds: boss.rounds, firstDealer, ...boss.options });
  return createGame({ players, config, seed });
}

/** How a seat other than yours plays in this battle. */
export function battleBot(boss: Boss, id: PlayerId): { level: BotLevel; persona: Persona } {
  if (!isBossSide(id)) return { level: boss.bystanderLevel, persona: {} };
  // The heads of one beast want each other to succeed.
  const family = boss.heads.length ? Object.fromEntries([BOSS_ID, ...boss.heads.map((_, i) => `head${i + 2}`)].filter((h) => h !== id).map((h) => [h, 0.6])) : {};
  return { level: boss.level, persona: { ...boss.persona, cares: { ...family, ...boss.persona.cares } } };
}

/** What one round did to both sides. */
export type Blows = { round: number; toBoss: number; toYou: number; healed: number; you: number; boss: number };
export type Battle = {
  you: number;
  boss: number;
  max: { you: number; boss: number };
  blows: Blows[];
  /** Null while it goes on. */
  winner: 'you' | 'boss' | null;
};

/** The state of a battle after these rounds. */
export function battleState(boss: Boss, history: readonly RoundResult[]): Battle {
  const max = { ...boss.life };
  const b: Battle = { you: max.you, boss: max.boss, max, blows: [], winner: null };
  for (const r of history) {
    if (b.winner) break;
    const factor = boss.fierceFrom !== undefined && r.round >= boss.fierceFrom ? 1.5 : 1;
    const yours = r.scoreDelta[YOU_ID] ?? 0;
    const theirs = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).map(([, d]) => d);
    const share = 1 / Math.max(1, theirs.length);
    const gain = theirs.reduce((a, d) => a + Math.max(0, d), 0) * share;
    const loss = theirs.reduce((a, d) => a + Math.max(0, -d), 0) * share;
    const toBoss = Math.round((Math.max(0, yours) + loss) * factor);
    const toYou = Math.round((Math.max(0, -yours) + gain) * factor);
    const before = { you: b.you / max.you, boss: b.boss / max.boss };
    b.boss = Math.max(0, b.boss - toBoss);
    b.you = Math.max(0, b.you - toYou);
    // A dead Lich drains nobody.
    const healed = boss.drains && b.boss > 0 ? Math.min(max.boss - b.boss, Math.round(Math.max(0, -yours) * factor)) : 0;
    b.boss += healed;
    b.blows.push({ round: r.round, toBoss, toYou, healed, you: b.you, boss: b.boss });
    if (b.you === 0 && b.boss === 0) {
      // Both fall: whoever had the greater share of life left going in.
      b.winner = before.you >= before.boss ? 'you' : 'boss';
    } else if (b.boss === 0) b.winner = 'you';
    else if (b.you === 0) b.winner = 'boss';
  }
  // Out of rounds: the greater share of life wins.
  if (!b.winner && history.length >= boss.rounds) b.winner = b.you / max.you >= b.boss / max.boss ? 'you' : 'boss';
  return b;
}

/** One star for winning, two with a third of your life left, three with two thirds. */
export function battleStars(b: Battle): 0 | 1 | 2 | 3 {
  if (b.winner !== 'you') return 0;
  const left = b.you / b.max.you;
  return left >= 2 / 3 ? 3 : left >= 1 / 3 ? 2 : 1;
}
