// The tutorial (D-078): short scenes at the real table, with fixed cards. The lessons are data: who plays what, what the
// Jester says, and which move he waits for. The web app only plays them (tutorial.tsx); test/tutorial.test.ts plays them
// too, so a lesson can't ask for a move the rules don't allow or promise a score that doesn't come.
import { createConfig } from './config.ts';
import { createDeck } from './deck.ts';
import { applyAction, createGame, determineTrump } from './game.ts';
import type { Card, GameState, PlayerId } from './types.ts';

export type Scenario = {
  players: { id: PlayerId; name: string }[];
  /** Seat index of the dealer. The player after the dealer bids and leads first. */
  dealer: number;
  /** Everyone's cards by id ("H13", "Z1" a Wizard, "N1" a Jester): as many as the number of the round. */
  hands: Record<PlayerId, string[]>;
  /** The card turned up for trump. */
  turnUp: string;
  /** Bids that are already in when the scene starts, in bidding order. */
  bids?: number[];
};

/** A real game of the base rules, in the round these hands are for, with these cards dealt. */
export function createScenario({ players, dealer, hands, turnUp, bids = [] }: Scenario): GameState {
  const round = hands[players[0]!.id]!.length;
  const deck = new Map(createDeck(createConfig({ playerCount: players.length }).deck).map((c) => [c.id, c]));
  const take = (id: string): Card => {
    const card = deck.get(id);
    if (!card) throw new Error(`${id} is dealt twice or not in the deck`);
    deck.delete(id);
    return card;
  };
  const base = createGame({ players, config: createConfig({ playerCount: players.length, firstDealer: dealer }), seed: 1 });
  let s: GameState = { ...base, round, hands: {} };
  for (const p of players) {
    if (hands[p.id]?.length !== round) throw new Error(`${p.id} needs ${round} cards`);
    s.hands[p.id] = hands[p.id]!.map(take);
  }
  s.stock = [take(turnUp), ...deck.values()];
  s.trump = determineTrump(s);
  for (const bid of bids) {
    const r = applyAction(s, { type: 'bid', playerId: s.players[s.turnIndex]!.id, bid });
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  return s;
}

/** What a player does in a lesson. */
export type LessonMove = { bid: number } | { play: string };
export type LessonStep =
  /** The Jester explains; you press the button to go on. `trump`: he points at the trump chip. */
  | { say: string; next: string; trump?: true }
  /** Someone else moves. */
  | { by: PlayerId; move: LessonMove }
  /** Your move. Any other allowed move gets the answer in `instead` and nothing happens. `show`: point at it at once. */
  | { you: LessonMove; say: string; instead?: string; show?: true };

export type Lesson = {
  id: string;
  title: string;
  /** What you learn, for the list. */
  about: string;
  scene: Scenario;
  steps: LessonStep[];
  /** The last lesson: after the steps you play the round your own way against bots. */
  free?: true;
};

const YOU = 'you';
const PLAYERS = [{ id: YOU, name: 'You' }, { id: 'pip', name: 'Pip' }, { id: 'kay', name: 'Sir Kay' }];
const pip = (move: LessonMove): LessonStep => ({ by: 'pip', move });
const kay = (move: LessonMove): LessonStep => ({ by: 'kay', move });

export const LESSONS: readonly Lesson[] = [
  {
    id: 'goal', title: 'Say it, then do it', about: 'Bids, tricks and points',
    scene: { players: PLAYERS, dealer: 2, hands: { you: ['Z1'], pip: ['S9'], kay: ['C12'] }, turnUp: 'D6' },
    steps: [
      { say: 'Welcome to my table! Everyone plays one card, and the best card takes all of them: that is a trick. Before each round you say how many tricks you will win.', next: 'Go on' },
      { you: { bid: 1 }, say: 'Round 1: one card each, so one trick to win. You hold a Wizard, and nothing beats a Wizard. How many tricks will you win?',
        instead: 'With a Wizard in your hand that trick is yours, like it or not. Bid 1.' },
      pip({ bid: 0 }), kay({ bid: 1 }),
      { you: { play: 'Z1' }, say: 'Sir Kay wants that trick too, and only one of you can be right. You begin: play your Wizard.', show: true },
      pip({ play: 'S9' }), kay({ play: 'C12' }),
      { say: 'Exactly right pays 20, plus 10 for each trick: 30 for you. Pip said 0 and won 0, so he gets 20. Sir Kay was one off: −10. Too many tricks costs the same as too few!', next: 'Next lesson' },
    ],
  },
  {
    id: 'follow', title: 'Follow the colour', about: 'Which cards you may play, and who wins',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['H5', 'H12', 'C13'], pip: ['H9', 'C2', 'D3'], kay: ['H4', 'H10', 'D8'] }, turnUp: 'S6', bids: [1, 2, 1] },
    steps: [
      pip({ play: 'H9' }), kay({ play: 'H4' }),
      { you: { play: 'H12' }, say: 'You bid 1. Pip led Crimson, so you must follow with Crimson: your Verdant Dragon has to wait. The highest Crimson wins. Take this trick!',
        instead: "You may play the 5, but Pip's 9 beats it. You want this trick: play the 12." },
      { say: 'Yours! Whoever wins a trick leads the next one.', next: 'Go on' },
      { you: { play: 'H5' }, say: 'You have your one trick. From now on you want to lose! Which card do you lead?',
        instead: 'Nobody can beat a Dragon when you lead it. That would be a second trick, and you said 1. Lead the 5.' },
      pip({ play: 'C2' }), kay({ play: 'H10' }), kay({ play: 'D8' }),
      { you: { play: 'C13' }, say: "Sir Kay led Gold. You have none, so you may play anything. And a card that isn't the colour that was led can't win, not even a Dragon.", show: true },
      pip({ play: 'D3' }),
      { say: 'One trick, as you said: 30 points. Winning early and then ducking is half of this game.', next: 'Next lesson' },
    ],
  },
  {
    id: 'trump', title: 'Trump', about: 'The colour that beats all others',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['S1', 'H2'], pip: ['H13', 'C9'], kay: ['H7', 'S12'] }, turnUp: 'S6', bids: [1, 1, 1] },
    steps: [
      { say: 'After the deal one card is turned up. Its colour is trump for the whole round, and trump beats every other colour. This time it is Azure. You always find it at the top.', next: 'Go on', trump: true },
      pip({ play: 'H13' }), kay({ play: 'H7' }),
      { you: { play: 'S1' }, say: 'A Dragon! You could follow with your Crimson 2. But you may always play trump instead, even if you can follow. You bid 1: how do you beat him?',
        instead: 'Allowed, but the Dragon eats it. Your Azure Gnome is small, yet it is trump. Try that one.' },
      { say: 'The smallest trump beats the biggest Dragon. Only a higher trump or a Wizard could have stopped your Gnome.', next: 'Go on' },
      { you: { play: 'H2' }, say: 'You have your trick, so get rid of the 2.', show: true },
      pip({ play: 'C9' }), kay({ play: 'S12' }),
      { say: 'Sir Kay had a trump as well and took the last one. Exactly right for both of you. Pip trusted his Dragon and got nothing.', next: 'Next lesson' },
    ],
  },
  {
    id: 'specials', title: 'Wizards and Jesters', about: 'The card that always wins, the card that never does',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['Z1', 'N1', 'H11'], pip: ['H13', 'C4', 'C7'], kay: ['D10', 'C9', 'C12'] }, turnUp: 'D6', bids: [0, 2, 1] },
    steps: [
      { say: 'Two cards have no colour. A Wizard (Z) wins the trick; if there are more, the first one wins. A Jester (N), that is me, always loses. You may play both whenever you like.', next: 'Go on' },
      pip({ play: 'H13' }), kay({ play: 'D10' }),
      { you: { play: 'Z1' }, say: 'A Dragon, and Sir Kay played trump on it. You bid 1. What beats them both?',
        instead: 'That loses to the trump. Only the Wizard beats them both.' },
      { you: { play: 'N1' }, say: 'You have your trick, and now you lead. Which card is sure to lose?',
        instead: 'A Queen could well win when you lead her. There is a card that never does.' },
      pip({ play: 'C4' }), kay({ play: 'C9' }),
      { say: "A Jester sets no colour. Pip's Verdant 4 was the first coloured card, so Verdant was the colour to follow.", next: 'Go on' },
      kay({ play: 'C12' }),
      { you: { play: 'H11' }, say: 'And your Queen may go now: wrong colour, no danger.', show: true },
      pip({ play: 'C7' }),
      { say: 'Wizards are for the tricks you need, Jesters for the ones you do not want. Only if everybody plays a Jester does the first one win.', next: 'Next lesson' },
    ],
  },
  {
    id: 'afterwizard', title: 'After a Wizard', about: 'Following, and the art of winning nothing',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['C13', 'C3'], pip: ['Z2', 'C9'], kay: ['C6', 'C10'] }, turnUp: 'D9', bids: [1, 1, 0] },
    steps: [
      pip({ play: 'Z2' }), kay({ play: 'C6' }),
      { you: { play: 'C13' }, say: 'You bid 0 this time. Pip led a Wizard, so the trick is his. The first colour after it still has to be followed: Verdant. Which card do you throw in?',
        instead: 'Safe for now. But then the Dragon stays in your hand, and next time it may win. Throw it away while a Wizard takes the trick.' },
      { say: 'Good riddance! A trick that is already lost is the best place for a dangerous card.', next: 'Go on' },
      pip({ play: 'C9' }), kay({ play: 'C10' }),
      { you: { play: 'C3' }, say: 'And the 3 is no danger to anyone.', show: true },
      { say: 'No tricks, as you said: 20 points. 0 is a bid like any other, and often a clever one.', next: 'Next lesson' },
    ],
  },
  {
    id: 'notrump', title: 'No trump', about: 'When a Wizard or a Jester is turned up',
    scene: { players: PLAYERS, dealer: 2, hands: { you: ['D5', 'C2'], pip: ['H13', 'C7'], kay: ['S12', 'C11'] }, turnUp: 'N2', bids: [1, 0, 1] },
    steps: [
      { say: 'A Jester was turned up, so there is no trump. A Wizard does the same, and in the last round nothing is turned up at all. Then the colour that is led is the one to beat, trick by trick.', next: 'Go on', trump: true },
      { you: { play: 'D5' }, say: 'You lead, so you choose the colour. You bid 1. Try your Gold 5: with luck nobody else has Gold.',
        instead: 'A 2 is easy to beat. Lead the Gold 5 and see what happens.', show: true },
      pip({ play: 'H13' }), kay({ play: 'S12' }),
      { say: 'A Dragon and a King, and your 5 beats them both: neither of them is Gold.', next: 'Go on' },
      { you: { play: 'C2' }, say: 'That was your trick. Now the 2.', show: true },
      pip({ play: 'C7' }), kay({ play: 'C11' }),
      { say: 'That is every rule you need. Time to play a round on your own.', next: 'Last lesson' },
    ],
  },
  {
    id: 'yours', title: 'Your own round', about: 'Five cards, your bid, your plan',
    scene: { players: PLAYERS, dealer: 1, hands: {
      you: ['Z3', 'S12', 'H3', 'C5', 'N3'], pip: ['C12', 'D13', 'H6', 'S8', 'D4'], kay: ['H9', 'H11', 'C10', 'D7', 'S2'] }, turnUp: 'S4' },
    steps: [
      { say: 'Five cards, and Azure is trump. Count what should win: the Wizard for sure, the King of trump very likely. The rest should lose. Then it is up to you.', next: 'Deal me in', trump: true },
    ],
    free: true,
  },
];

/** The chapters of "Additional modes" that have a lesson of their own (the ids of the chapters in rules.tsx). */
export type ModeId = 'halfblind' | 'sidebets' | 'sword' | 'chaos' | 'teams' | 'wheel' | 'big' | 'extreme';
export type ModeLesson = Lesson & { mode: ModeId };
/** One short lesson per additional mode: started from its chapter, each on its own. */
export const MODE_LESSONS: readonly ModeLesson[] = [];

/** What the Jester says while you play the last lesson your own way. */
export function freeAdvice(s: GameState): string {
  const bid = s.bids[YOU];
  const won = s.tricksWon[YOU] ?? 0;
  if (s.phase === 'bidding') return bid === null || bid === undefined ? 'How many tricks will you win? I would say 2, but it is your bid.' : `You said ${bid}. Let us see what the others think.`;
  const need = (bid ?? 0) - won;
  if (s.phase !== 'playing') {
    return need === 0 ? `Exactly ${bid}! You are ready for a real game.`
      : `You said ${bid} and won ${won}. That happens to the best of us. Try the round again, or go and play!`;
  }
  const left = s.hands[YOU]!.length;
  if (need < 0) return `Oh. ${won} ${won === 1 ? 'trick' : 'tricks'}, and you said ${bid}. Every further trick costs you 10 more, so lose the rest.`;
  if (need === 0) return won ? 'You have your tricks. Now lose the rest: play low, and throw high cards away when another colour is led.' : 'You said 0, so stay low and let the others win.';
  if (need > left) return `You need ${need} more, with ${left} ${left === 1 ? 'card' : 'cards'} left. Take what you can: every trick you miss costs 10.`;
  const more = `You need ${need} more ${need === 1 ? 'trick' : 'tricks'}.`;
  const hand = s.hands[YOU]!;
  if (hand.some((c) => c.kind === 'wizard')) return `${more} Your Wizard always wins, so save it for a moment when nothing else will.`;
  if (hand.some((c) => c.kind === 'number' && c.suit === s.trump.suit)) return `${more} Your trump is the best chance: it beats every other colour, and you may play it whenever you like.`;
  return `${more} Without Wizard or trump it takes luck: a high card of the colour that is led.`;
}
