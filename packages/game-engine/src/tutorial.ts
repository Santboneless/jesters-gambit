// The tutorial (D-078): short scenes at the real table, with fixed cards. The lessons are data: who plays what, what the
// Jester says, and which move he waits for. The web app only plays them (tutorial.tsx); test/tutorial.test.ts plays them
// too, so a lesson can't ask for a move the rules don't allow or promise a score that doesn't come.
import { cardsPerTrick, createConfig } from './config.ts';
import type { ConfigOptions } from './config.ts';
import { createDeck } from './deck.ts';
import { applyExtremeAction, createExtremeConfig, createExtremeGame, extremeCurrentPlayer } from './extreme.ts';
import type { ExtremeAction, ExtremeBotMove, ExtremeState } from './extreme.ts';
import { HALF_BLIND_MAX, applyAction, createGame, currentPlayerId, determineTrump } from './game.ts';
import type { BossId } from './boss.ts';
import type { Action, Card, EngineError, GameState, Modifiers, PlayerId, SideBet, WildRule } from './types.ts';

type Table = {
  players: { id: PlayerId; name: string }[];
  /** Seat index of the dealer. The player after the dealer bids and leads first. */
  dealer: number;
  /** Everyone's cards by id ("H13", "Z1" a Sorcerer, "N1" a Jester). */
  hands: Record<PlayerId, string[]>;
};
/** A round of the classic game: everyone has as many cards as the number of the round, unless `rules.hands` says how many come when. */
export type Scenario = Table & {
  /** The card turned up for trump. */
  turnUp: string;
  /** Additional modes that are on, and a deck other than the usual one. */
  rules?: Pick<ConfigOptions, 'modifiers' | 'extraSuits' | 'cardsPerColour' | 'forbidBidSumEqualsHandSize' | 'hands'>;
  /** Half-blind: the cards their owners can't see before the last bid, as many as the rules hide in this round. */
  hidden?: Record<PlayerId, string[]>;
  /** The Jester's wheel: the rule of this round. */
  wild?: WildRule;
  /** Bids that are already in when the scene starts, in bidding order. */
  bids?: number[];
  /** Cards that already lie on the table when the scene starts, in turn order. */
  plays?: string[];
};
/** A round of Sealed Fate. Everything is as in the real game, only with fewer cards than 15 each. */
export type ExtremeScenario = Table & { game: 'extreme' };

/** The cards of a deck by id, each to be dealt once. */
function dealing(cards: Card[]) {
  const deck = new Map(cards.map((c) => [c.id, c]));
  const take = (id: string): Card => {
    const card = deck.get(id);
    if (!card) throw new Error(`${id} is dealt twice or not in the deck`);
    deck.delete(id);
    return card;
  };
  const hands = ({ players, hands }: Table) => Object.fromEntries(players.map((p) => {
    if (hands[p.id]?.length !== hands[players[0]!.id]!.length) throw new Error(`${p.id} needs as many cards as the others`);
    return [p.id, hands[p.id]!.map(take)];
  }));
  return { take, hands, rest: () => [...deck.values()] };
}

/** A real game in the round these hands are for, with these cards dealt. */
export function createScenario(scene: Scenario): GameState {
  const { players, hidden = {}, wild, bids = [], plays = [] } = scene;
  const cards = scene.hands[players[0]!.id]!.length;
  const tricks = cards / cardsPerTrick({ modifiers: scene.rules?.modifiers as Modifiers });
  const round = scene.rules?.hands ? scene.rules.hands.indexOf(tricks) + 1 : tricks;
  const config = createConfig({ playerCount: players.length, firstDealer: scene.dealer, ...scene.rules });
  const deal = dealing(createDeck(config.deck));
  const base = createGame({ players, config, seed: 1 });
  let s: GameState = { ...base, round, hands: deal.hands(scene), hidden, wild: wild ?? null };
  // What the game draws by itself has to be something it could have drawn.
  if (!!wild !== (!!config.modifiers?.wild && round > 1)) throw new Error('the wheel turns from round 2, and only then');
  const blind = config.modifiers?.halfBlind || wild === 'halfBlind' ? Math.min(HALF_BLIND_MAX, Math.floor(cards / 2)) : 0;
  for (const p of players) if ((hidden[p.id]?.length ?? 0) !== blind || hidden[p.id]?.some((id) => !scene.hands[p.id]!.includes(id))) throw new Error(`${p.id} has ${blind} hidden cards`);
  s.stock = [deal.take(scene.turnUp), ...deal.rest()];
  s.trump = determineTrump(s);
  for (const move of [...bids.map((bid) => ({ bid })), ...plays.map((play) => ({ play }))]) {
    const r = lessonMove(s, lessonTurn(s)!, move);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  return s;
}

export function createExtremeScenario(scene: ExtremeScenario): ExtremeState {
  const { players } = scene;
  const config = createExtremeConfig(players.length);
  const first = (scene.dealer + 1) % players.length;
  const cards = createDeck({ maxRank: config.maxRank, wizards: 0, jesters: 0, extraSuits: ['black'] });
  return { ...createExtremeGame({ players, config, seed: 1 }), hands: dealing(cards).hands(scene), dealerIndex: scene.dealer, leaderIndex: first, turnIndex: first };
}

/** What a player does in a lesson. */
export type LessonMove =
  | { bid: number; /** Side bets: with the bid. */ bet?: SideBet }
  | { play: string }
  /** The double-edged sword. */
  | { push: PlayerId; by: number } | { decline: true }
  /** Sealed Fate: a prediction, the doomsayer, the seal to give back. */
  | { seals: Record<string, number> } | { magician: true } | { giveBack: string };

/** What the Jester points at while he explains something: a place at the table (`bids`: how many tricks are wanted; `lives`: both sides' life in a battle), or the plates of these players. */
export type Look = 'trump' | 'mode' | 'teams' | 'pool' | 'face-down' | 'bet' | 'lives' | 'bids' | PlayerId[];

export type LessonStep =
  /** The Jester explains; you press the button to go on. */
  | { say: string; next: string; at?: Look }
  /** Someone else moves. */
  | { by: PlayerId; move: LessonMove }
  /**
   * Your move. Any other allowed move gets the answer in `instead` and nothing happens, except those in `also`: they are
   * just as good, and the lesson goes on with them. `show`: point at it at once.
   */
  | { you: LessonMove; say: string; also?: LessonMove[]; instead?: string | ((move: LessonMove) => string); show?: true };

export type Lesson = {
  id: string;
  title: string;
  /** What you learn, for the list. */
  about: string;
  scene: Scenario;
  steps: LessonStep[];
  /** The last lesson: after the steps you play the round your own way against bots. */
  free?: true;
  /** At this boss's table, as in story mode. */
  boss?: BossId;
};
export type ExtremeLesson = Omit<Lesson, 'scene' | 'free'> & { scene: ExtremeScenario };

// ---- playing a lesson: the same for both games -------------------------------------------------

export type LessonGame = GameState | ExtremeState;
export const isExtreme = (g: LessonGame): g is ExtremeState => 'kind' in g;

export function startLesson({ scene }: { scene: Scenario | ExtremeScenario }): LessonGame {
  return 'game' in scene ? createExtremeScenario(scene) : createScenario(scene);
}
export function lessonTurn(g: LessonGame): PlayerId | null {
  return isExtreme(g) ? extremeCurrentPlayer(g) : currentPlayerId(g);
}
/** A move as an action of the game. */
function actionOf(playerId: PlayerId, m: LessonMove): Action | ExtremeAction {
  if ('bid' in m) return { type: 'bid', playerId, bid: m.bid, sideBet: m.bet ?? null };
  if ('play' in m) return { type: 'play', playerId, cardId: m.play };
  if ('push' in m) return { type: 'adjustBid', playerId, target: m.push, delta: m.by };
  if ('decline' in m) return { type: 'skipAdjust', playerId };
  if ('seals' in m) return { type: 'predict', playerId, seals: m.seals };
  return 'magician' in m ? { type: 'takeMagician', playerId } : { type: 'returnSeal', playerId, seal: m.giveBack };
}
export function lessonMove<G extends LessonGame>(g: G, playerId: PlayerId, m: LessonMove): { ok: true; state: G } | { ok: false; error: EngineError } {
  const a = actionOf(playerId, m);
  return (isExtreme(g) ? applyExtremeAction(g, a as ExtremeAction) : applyAction(g, a as Action)) as ReturnType<typeof lessonMove<G>>;
}
type Without<T> = T extends unknown ? Omit<T, 'playerId'> : never;
/** What the learner did at the table, as a lesson has it. */
export function moveOf(a: Without<Exclude<Action, { type: 'startNextRound' | 'chooseTrump' | 'callCoin' }>> | ExtremeBotMove): LessonMove {
  switch (a.type) {
    case 'bid': return { bid: a.bid, ...(a.sideBet ? { bet: a.sideBet } : {}) };
    case 'play': return { play: a.cardId };
    case 'adjustBid': return { push: a.target, by: a.delta };
    case 'skipAdjust': return { decline: true };
    case 'predict': return { seals: a.seals };
    case 'takeMagician': return { magician: true };
    case 'returnSeal': return { giveBack: a.seal };
  }
}
export function sameMove(a: LessonMove, b: LessonMove): boolean {
  const key = (m: LessonMove): string => ('bid' in m ? `bid ${m.bid} ${m.bet?.target} ${m.bet?.tricks}`
    : 'seals' in m ? `seals ${Object.entries(m.seals).filter(([, n]) => n).map((e) => e.join('')).sort().join(' ')}`
    : Object.entries(m).map((e) => e.join(' ')).join(' '));
  return key(a) === key(b);
}
/** The moves a step accepts, as far as they are still possible (a card may be gone when there were several good ones). */
export function goodMoves(g: LessonGame, step: Extract<LessonStep, { you: LessonMove }>): LessonMove[] {
  return [step.you, ...(step.also ?? [])].filter((m) => !('play' in m) || g.hands[YOU]!.some((c) => c.id === m.play));
}
/** What the Jester says to a move he doesn't accept. */
export function answerTo(step: Extract<LessonStep, { you: LessonMove }>, m: LessonMove): string {
  return typeof step.instead === 'function' ? step.instead(m) : (step.instead ?? 'Not that one.');
}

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
      { you: { bid: 1 }, say: 'Round 1: one card each, so one trick to win. You hold a Sorcerer, and nothing beats a Sorcerer. How many tricks will you win?',
        instead: 'With a Sorcerer in your hand that trick is yours, like it or not. Bid 1.' },
      pip({ bid: 0 }), kay({ bid: 1 }),
      { you: { play: 'Z1' }, say: 'Sir Kay wants that trick too, and only one of you can be right. You begin: play your Sorcerer.', show: true },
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
        instead: 'Nobody here can beat your Dragon now. That would be a second trick, and you said 1. Lead the 5.' },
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
      { say: 'After the deal one card is turned up. Its colour is trump for the whole round, and trump beats every other colour. This time it is Azure. You always find it at the top.', next: 'Go on', at: 'trump' },
      pip({ play: 'H13' }), kay({ play: 'H7' }),
      { you: { play: 'S1' }, say: 'A Dragon! You could follow with your Crimson 2. But you may always play trump instead, even if you can follow. You bid 1: how do you beat him?',
        instead: 'Allowed, but the Dragon eats it. Your Azure Gnome is small, yet it is trump. Try that one.' },
      { say: 'The smallest trump beats the biggest Dragon. Only a higher trump or a Sorcerer could have stopped your Gnome.', next: 'Go on' },
      { you: { play: 'H2' }, say: 'You have your trick, so get rid of the 2.', show: true },
      pip({ play: 'C9' }), kay({ play: 'S12' }),
      { say: 'Sir Kay had a trump as well and took the last one. Exactly right for both of you. Pip trusted his Dragon and got nothing.', next: 'Next lesson' },
    ],
  },
  {
    id: 'specials', title: 'Sorcerers and Jesters', about: 'The card that always wins, the card that never does',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['Z1', 'N1', 'H11'], pip: ['H13', 'C4', 'C7'], kay: ['D10', 'C9', 'C12'] }, turnUp: 'D6', bids: [0, 2, 1] },
    steps: [
      { say: 'Two cards have no colour. A Sorcerer (Z) wins the trick; if there are more, the first one wins. A Jester (N), that is me, always loses. You may play both whenever you like.', next: 'Go on' },
      pip({ play: 'H13' }), kay({ play: 'D10' }),
      { you: { play: 'Z1' }, say: 'A Dragon, and Sir Kay played trump on it. You bid 1. What beats them both?',
        instead: 'That loses to the trump. Only the Sorcerer beats them both.' },
      { you: { play: 'N1' }, say: 'You have your trick, and now you lead. Which card is sure to lose?',
        instead: 'A Queen could well win when you lead her. There is a card that never does.' },
      pip({ play: 'C4' }), kay({ play: 'C9' }),
      { say: "A Jester sets no colour. Pip's Verdant 4 was the first coloured card, so Verdant was the colour to follow.", next: 'Go on' },
      kay({ play: 'C12' }),
      { you: { play: 'H11' }, say: 'And your Queen may go now: wrong colour, no danger.', show: true },
      pip({ play: 'C7' }),
      { say: 'Sorcerers are for the tricks you need, Jesters for the ones you do not want. Only if everybody plays a Jester does the first one win.', next: 'Next lesson' },
    ],
  },
  {
    id: 'afterwizard', title: 'After a Sorcerer', about: 'Following, and the art of winning nothing',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['C13', 'C3'], pip: ['Z2', 'C9'], kay: ['C6', 'C10'] }, turnUp: 'D9', bids: [1, 1, 0] },
    steps: [
      pip({ play: 'Z2' }), kay({ play: 'C6' }),
      { you: { play: 'C13' }, say: 'You bid 0 this time. Pip led a Sorcerer, so the trick is his. The first colour after it still has to be followed: Verdant. Which card do you throw in?',
        instead: 'Safe for now. But then the Dragon stays in your hand, and next time it may win. Throw it away while a Sorcerer takes the trick.' },
      { say: 'Good riddance! A trick that is already lost is the best place for a dangerous card.', next: 'Go on' },
      pip({ play: 'C9' }), kay({ play: 'C10' }),
      { you: { play: 'C3' }, say: 'And the 3 is no danger to anyone.', show: true },
      { say: 'No tricks, as you said: 20 points. 0 is a bid like any other, and often a clever one.', next: 'Next lesson' },
    ],
  },
  {
    id: 'notrump', title: 'No trump', about: 'When a Sorcerer or a Jester is turned up',
    scene: { players: PLAYERS, dealer: 2, hands: { you: ['D5', 'C2'], pip: ['H13', 'C7'], kay: ['S12', 'C11'] }, turnUp: 'N2', bids: [1, 0, 1] },
    steps: [
      { say: 'A Jester was turned up, so there is no trump. A Sorcerer does the same, and in the last round no card is turned up. Then the colour that is led is the one to beat, trick by trick.', next: 'Go on', at: 'trump' },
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
      { say: 'Five cards, and Azure is trump. Count what should win: the Sorcerer for sure, the King of trump very likely. The rest should lose. Then it is up to you.', next: 'Deal me in', at: 'trump' },
    ],
    free: true,
  },
];

/**
 * Tricks of the trade (D-158): for somebody who knows the rules and wants to win. Each on its own, in any order. (Not in the
 * C# version yet: share.mjs leaves them out.)
 */
export const TRICK_LESSONS: readonly Lesson[] = [
  {
    id: 'bids', title: 'Count the bids', about: 'What the number at the top tells you',
    scene: { players: PLAYERS, dealer: 0, hands: { you: ['H12', 'D8', 'C4'], pip: ['H3', 'D5', 'C6'], kay: ['H7', 'D2', 'C2'] }, turnUp: 'S6' },
    steps: [
      { say: 'Three cards each, and this time you bid last. That is the best place at the table: you know what the others want.', next: 'Go on' },
      pip({ bid: 0 }), kay({ bid: 0 }),
      { say: 'Look up there: 3 cards, and nobody wants a trick so far. When everybody tries to lose, the cards in the middle win.', next: 'Interesting', at: 'bids' },
      { you: { bid: 2 }, say: 'Your King wins, and your 8 has a good chance if they only play low. The 4 is small enough to lose. What do you say?',
        instead: 'They both want nothing, so tricks are cheap today. The King and the 8 should win: bid 2.' },
      pip({ play: 'H3' }), kay({ play: 'H7' }),
      { you: { play: 'H12' }, say: 'Pip leads a 3. He means it! Your King takes the trick.', show: true },
      { you: { play: 'D8' }, say: 'That is one. Now you lead, and they still want to lose. Which card should win?',
        instead: 'That one is for losing. The 8 is the stronger of the two: lead it now.' },
      pip({ play: 'D5' }), kay({ play: 'D2' }),
      { you: { play: 'C4' }, say: 'Two! From now on you want to lose as well. Goodbye, 4.', show: true },
      pip({ play: 'C6' }), kay({ play: 'C2' }),
      { say: '40 points with an 8! And Pip had to take a trick. So: few bids, and the middle wins. Many bids, and even a Queen can lose. Look up there before you bid.', next: 'Got it' },
    ],
  },
  {
    id: 'trumps', title: 'Trumps first', about: 'How to bring a Dragon home',
    scene: { players: PLAYERS, dealer: 2, hands: { you: ['S13', 'S12', 'H13'], pip: ['S5', 'H4', 'C9'], kay: ['S9', 'H2', 'D11'] }, turnUp: 'S6' },
    steps: [
      { say: 'What a hand! Dragon and King of trump, and the Crimson Dragon as well. If you play it right, all three tricks are yours.', next: 'Tell me how' },
      { you: { bid: 3 }, say: 'So be brave. What do you say?', instead: 'Only a Sorcerer could beat your trumps. And your Crimson Dragon wins too, if you play him last. Say 3!' },
      pip({ bid: 0 }), kay({ bid: 0 }),
      { you: { play: 'S13' }, also: [{ play: 'S12' }], say: 'You lead. Anybody may trump your Crimson Dragon, even with the smallest trump. So which card comes first?',
        instead: 'Then one of them trumps him, and your third trick is gone. First take their trumps away: lead one of yours.' },
      pip({ play: 'S5' }), kay({ play: 'S9' }),
      { say: 'Trump was led, so they had to follow with trump. Two small ones less that could hurt your Dragon!', next: 'Clever' },
      { you: { play: 'S12' }, also: [{ play: 'S13' }], say: 'Is there another one somewhere? Better make sure.', instead: 'Perhaps he is safe already, perhaps not. Your other trump costs nothing: play it first.' },
      pip({ play: 'H4' }), kay({ play: 'H2' }),
      { you: { play: 'H13' }, say: 'No trump any more. Now the Dragon has nobody to fear.', show: true },
      pip({ play: 'C9' }), kay({ play: 'D11' }),
      { say: '3 of 3 are 50 points. Do you need every trick? Then lead your high trumps first, and the others after them. Only Sorcerers can spoil that.', next: 'Got it' },
    ],
  },
  {
    id: 'lowlead', title: 'Somebody has to take it', about: 'You have your tricks: give the rest away',
    scene: { players: PLAYERS, dealer: 1, hands: { you: ['H5', 'C11', 'D2', 'D10'], pip: ['H2', 'C3', 'D6', 'C7'], kay: ['H13', 'C4', 'D8', 'S9'] }, turnUp: 'S6', bids: [1, 1, 0], plays: ['H13'] },
    steps: [
      { you: { play: 'H5' }, say: 'Sir Kay and you both said 1. He begins with a Dragon, so this trick is his.', show: true },
      pip({ play: 'H2' }), kay({ play: 'C4' }),
      { you: { play: 'C11' }, say: 'He has his trick, so he leads low. Your Queen takes this one: that is your 1.', show: true },
      pip({ play: 'C3' }),
      { say: 'Now look: 4 cards, but the bids only make 2. Two tricks are left over, and nobody wants them. Make sure that they don\'t come to you!', next: 'How?', at: 'bids' },
      { you: { play: 'D2' }, say: 'You lead, with a Gold 2 and a Gold 10. Which one do you play?',
        instead: 'If nobody has a higher Gold, that is a trick too many. Lead the 2: somebody else has to beat it.' },
      pip({ play: 'D6' }), kay({ play: 'D8' }), kay({ play: 'S9' }),
      { you: { play: 'D10' }, say: 'Poor Sir Kay, he had to take it. Now he leads another colour, and your 10 can go without danger.', show: true },
      pip({ play: 'C7' }),
      { say: '30 points for you. Sir Kay won 3 instead of 1, and loses 20! So when you are done, lead low. High cards go when somebody else leads.', next: 'Got it' },
    ],
  },
];
/** The first battle of story mode, at Grik's table (D-158). */
export const BATTLE_LESSON: Lesson = {
  id: 'battle', title: 'Your first boss', about: 'Points are blows, and every boss has a weak spot', boss: 'goblin',
  scene: { players: [{ id: YOU, name: 'You' }, { id: 'guest1', name: 'Gus' }, { id: 'boss', name: 'Grik' }, { id: 'guest2', name: 'Pip' }], dealer: 0, turnUp: 'S6', rules: { hands: [2, 3, 4] },
    hands: { you: ['Z1', 'H3'], guest1: ['D4', 'H5'], boss: ['H13', 'D12'], guest2: ['C2', 'C7'] } },
  steps: [
    { say: 'A boss battle! You know the game. But points you score hurt him, and points you lose hurt you, until one of you has no life left.', next: 'Go on', at: 'lives' },
    { by: 'guest1', move: { bid: 0 } }, { by: 'boss', move: { bid: 2 } }, { by: 'guest2', move: { bid: 0 } },
    { say: 'Two tricks, and Grik wants them both. He often wants one too many: that is his weak spot. Every boss has one.', next: 'Good to know', at: ['boss'] },
    { you: { bid: 1 }, say: 'You hold a Sorcerer and a Crimson 3. How many tricks will you win?', instead: 'The Sorcerer wins one, and the 3 is there to lose. Bid 1.' },
    { by: 'guest1', move: { play: 'H5' } }, { by: 'boss', move: { play: 'H13' } }, { by: 'guest2', move: { play: 'C2' } },
    { you: { play: 'H3' }, say: 'Two ways to spoil his bid: your Sorcerer now, or in the next trick. Which is better for you?',
      instead: 'Then you have to lead the 3 next, and nobody has Crimson left: it would win, and you have one too many. Let him have this one.' },
    { by: 'boss', move: { play: 'D12' } }, { by: 'guest2', move: { play: 'C7' } },
    { you: { play: 'Z1' }, say: 'And here is the trick he needs. Take it away from him!', show: true },
    { by: 'guest1', move: { play: 'D4' } },
    { say: '30 points for you: he loses 30. He missed by one, and that costs him 10 more. A few rounds like this, and he is beaten!', next: 'Got it' },
  ],
};

/** The chapters of "Additional modes" that have a lesson of their own (the ids of the tiles in howto.tsx). */
export type ModeId = 'halfblind' | 'sidebets' | 'sword' | 'chaos' | 'teams' | 'wheel' | 'stacked' | 'big' | 'extreme';
export type ModeLesson = (Lesson | ExtremeLesson) & { mode: ModeId };

const by = (id: PlayerId, move: LessonMove): LessonStep => ({ by: id, move });
const ADA = { id: 'ada', name: 'Ada' };

/**
 * One short lesson per additional mode, started from its chapter, each on its own. Two in a row with the same mode belong
 * together: the second follows the first.
 */
export const MODE_LESSONS: readonly ModeLesson[] = [
  {
    id: 'halfblind', mode: 'halfblind', title: 'Half-blind bidding', about: 'Bid without seeing all your cards, but with a look at theirs',
    scene: { players: PLAYERS, dealer: 0, rules: { modifiers: { halfBlind: true } }, turnUp: 'S6',
      hands: { you: ['S13', 'C1'], pip: ['H4', 'D2'], kay: ['H9', 'Z1'] }, hidden: { you: ['C1'], pip: ['D2'], kay: ['Z1'] } },
    steps: [
      { say: "Half-blind! One of your cards stays face down until everybody has bid. The others can see it, only you can't. In longer rounds it is two cards, or even three.", next: 'How unfair!', at: 'face-down' },
      { say: "But you can see theirs! Look below their names: Pip doesn't know about his Gold 2. And Sir Kay has a Sorcerer, and no idea of it!", next: 'I see', at: ['pip', 'kay'] },
      pip({ bid: 0 }), kay({ bid: 0 }),
      { you: { bid: 1 }, say: "Your turn! There are two tricks this round. You have the Dragon of trump, and one card you don't know. How many tricks will you win?",
        instead: "Remember Sir Kay's Sorcerer! It beats everything, so one trick is his. That leaves one for your Dragon: bid 1." },
      { say: 'All bids are in, so every card turns over. Yours was only a Gnome. And Sir Kay has just found his Sorcerer, after bidding 0. Oh dear!', next: 'Poor Sir Kay' },
      pip({ play: 'H4' }), kay({ play: 'H9' }),
      { you: { play: 'S13' }, say: 'Sir Kay kept his Sorcerer, so it comes in the next trick. You need one trick: take this one, or wait?',
        instead: 'Then the Sorcerer meets your Dragon in the next trick, and eats it. Take this trick now!' },
      { you: { play: 'C1' }, say: 'That is your 1. The Gnome may lose.', show: true },
      pip({ play: 'D2' }), kay({ play: 'Z1' }),
      { say: "30 for you, and −10 for Sir Kay, who won a trick by surprise. Remember: before you bid, look below their names. What they can't see is your best clue.", next: 'Got it' },
    ],
  },
  {
    id: 'sidebets', mode: 'sidebets', title: 'Side bets', about: "Win 10 points with somebody else's tricks",
    scene: { players: PLAYERS, dealer: 0, rules: { modifiers: { sideBets: true } }, turnUp: 'S6', hands: { you: ['Z1'], pip: ['D4'], kay: ['H13'] } },
    steps: [
      { say: 'Side bets! Together with your bid you may bet on how many tricks ONE other player wins. Right: 10 points more. Wrong: 10 less. All bets stay secret until the end.', next: 'Go on' },
      pip({ bid: 0, bet: { target: 'kay', tricks: 1 } }), kay({ bid: 1 }),
      { you: { bid: 1, bet: { target: 'kay', tricks: 0 } }, also: [{ bid: 1, bet: { target: 'pip', tricks: 0 } }],
        say: 'One card each, so one trick. Sir Kay says it is his. But the Sorcerer is in YOUR hand! How many will Sir Kay win? Bet on it, then make your own bid.',
        instead: (m) => ('bid' in m && m.bid !== 1 ? 'Your Sorcerer wins the only trick, so your own bid is 1. And Sir Kay wins 0: that is your bet.'
          : 'bid' in m && m.bet ? 'Your Sorcerer beats everything, so this bet would be lost. Change it to 0, then bid 1.'
          : 'Your bid is right, but you are giving 10 points away! Bet that Sir Kay wins 0, then bid 1.') },
      { say: 'There is your bet, and only you can see it. The others may have made one too: they will not tell you.', next: 'Go on', at: 'bet' },
      pip({ play: 'D4' }), kay({ play: 'H13' }),
      { you: { play: 'Z1' }, say: 'A Dragon! Sir Kay is very pleased with himself. Go on, spoil it.', show: true },
      { say: '30 for your bid and 10 for your bet: 40! Pip had bet that Sir Kay wins 1, and lost 10. So bet when you know something. If you don\'t, choose "No bet".', next: 'Got it' },
    ],
  },
  {
    id: 'sword', mode: 'sword', title: 'Double-edged sword', about: "Cut into somebody else's bid, and pay for it with your own",
    scene: { players: PLAYERS, dealer: 2, rules: { modifiers: { doubleEdge: true } }, turnUp: 'S6',
      hands: { you: ['Z1', 'S13', 'S12'], pip: ['H2', 'H7', 'C3'], kay: ['D4', 'D9', 'D11'] }, bids: [2, 0, 2] },
    steps: [
      { say: 'The sword! From round 3, once all bids are in, you may change ONE other bid. But it cuts both ways: your own bid moves twice as far, in the same direction.', next: 'Go on' },
      kay({ push: 'you', by: -1 }),
      { say: 'Ouch! Sir Kay cuts 1 off your bid: 2 is now 1. He pays with 2 off his own: 2 is now 0. And 0 is what he wanted all along.', next: 'The cheek!', at: ['you', 'kay'] },
      pip({ decline: true }),
      { you: { push: 'kay', by: 1 }, say: 'Pip declines, as anyone may. Your turn! Your bid is 1, but a Sorcerer, a Dragon and a King of trump win all 3. Which cut brings you to 3?',
        instead: (m) => ('decline' in m ? 'You may. But then you have to win just 1 trick with these cards, and that is hard. Give Sir Kay +1!' : 'That brings you to 3 as well. But poor Pip did nothing! Give it to the one who started.') },
      { you: { play: 'Z1' }, also: [{ play: 'S13' }, { play: 'S12' }], say: '+1 for him, +2 for you: you are at 3, and Sir Kay has to win a trick he never wanted. So take them all, in any order.' },
      pip({ play: 'C3' }), kay({ play: 'D4' }),
      { you: { play: 'S13' }, also: [{ play: 'Z1' }, { play: 'S12' }], say: 'That is one. Go on!' },
      pip({ play: 'H2' }), kay({ play: 'D9' }),
      { you: { play: 'S12' }, also: [{ play: 'Z1' }, { play: 'S13' }], say: 'Two! And the last one.' },
      pip({ play: 'H7' }), kay({ play: 'D11' }),
      { say: '3 of 3: 50 points! Sir Kay ended at 1 and won nothing: −10. Swing when the cut also puts your own bid where you want it. If no cut does, decline.', next: 'Got it' },
    ],
  },
  {
    id: 'chaos', mode: 'chaos', title: 'Absolute chaos', about: 'You bid, and somebody else has to play your cards',
    scene: { players: PLAYERS, dealer: 2, rules: { modifiers: { chaos: true } }, turnUp: 'S6',
      hands: { you: ['Z1', 'C2'], pip: ['H4', 'C9'], kay: ['D8', 'C3'] } },
    steps: [
      { say: 'Absolute chaos! You look at your cards and bid, as always. But then every hand moves one seat to the left, and its bid goes with it. Somebody else plays your cards!', next: 'Oh no' },
      { you: { bid: 1 }, say: 'Here are your two cards. Pip, on your left, will have to play them. How many tricks can he win with them?',
        instead: 'The Sorcerer wins one for sure, the little 2 wins nothing. Say 1: Pip can manage that.' },
      pip({ bid: 0 }), kay({ bid: 0 }),
      { say: "Swapped! You have Sir Kay's cards now, and his bid of 0 came with them. Pip has your Sorcerer, and your bid of 1.", next: 'Go on', at: ['pip', 'you'] },
      { you: { play: 'C3' }, say: "So now you must win 0 tricks, because Sir Kay said 0. If you manage it, BOTH of you get 20. You lead: which card?",
        instead: 'The 8 could win. A trick too many costs 10, and YOU would pay for it, not Sir Kay. Lead the 3.' },
      pip({ play: 'C2' }), kay({ play: 'C9' }), kay({ play: 'H4' }),
      { you: { play: 'D8' }, say: "Crimson was led, so your Gold 8 can't win. Out with it! And look what Pip still has to play for you.", show: true },
      pip({ play: 'Z1' }),
      { say: '50 points! 30 because Pip won the 1 that YOU had bid, and 20 because you won the 0 that SIR KAY had bid. In chaos everybody scores twice.', next: 'And if it goes wrong?' },
      { say: "Sir Kay won 1 with Pip's cards, but Pip had said 0. Too many: whoever PLAYS the cards loses 10. Too few: whoever BID loses 10. So bid what your left neighbour can win!", next: 'Got it' },
    ],
  },
  {
    id: 'teams', mode: 'teams', title: 'Teams', about: 'Two against two: look after your partner',
    scene: { players: [PLAYERS[0]!, PLAYERS[1]!, ADA, PLAYERS[2]!], dealer: 0, rules: { modifiers: { teams: true } }, turnUp: 'S6',
      hands: { you: ['Z1', 'C4'], pip: ['H7', 'D2'], ada: ['H12', 'D5'], kay: ['H3', 'D11'] }, bids: [0, 1, 1] },
    steps: [
      { say: 'Teams! Your partner always sits opposite you: that is Ada. Everybody bids and plays alone, but in the end your points and hers are added up.', next: 'Hello, Ada', at: ['ada'] },
      { you: { bid: 1 }, say: 'You can\'t show her your cards, but you can listen: Ada says 1. And what do you say, with a Sorcerer and a small Verdant?', instead: 'One Sorcerer, one trick. Bid 1.' },
      by('pip', { play: 'H7' }), by('ada', { play: 'H12' }), kay({ play: 'H3' }),
      { you: { play: 'C4' }, say: 'Ada is ahead with her King, and she needs this trick. You need one as well, and you hold the Sorcerer. What do you play?',
        instead: "That takes Ada's trick away. And next you lead the 4: nobody else has Verdant, so it wins as well. −10 for both of you! Let her have this one." },
      { say: 'What a partner! Ada has her trick, and your Sorcerer is still there.', next: 'Go on' },
      by('ada', { play: 'D5' }), kay({ play: 'D11' }),
      { you: { play: 'Z1' }, say: 'Sir Kay wants this one, with his Queen. Time for your Sorcerer!', show: true },
      by('pip', { play: 'D2' }),
      { say: '30 for you and 30 for Ada make 60 for Team A. Team B has 20 − 10 = 10. Only the total of the team counts, so your partner\'s bid is worth as much as yours.', next: 'Got it', at: 'teams' },
    ],
  },
  {
    id: 'wheel', mode: 'wheel', title: "The Jester's wheel", about: 'A new special rule in every round',
    scene: { players: PLAYERS, dealer: 2, rules: { modifiers: { wild: true } }, wild: 'doublePoints', turnUp: 'S6',
      hands: { you: ['Z1', 'N1'], pip: ['H5', 'C3'], kay: ['H12', 'C11'] } },
    steps: [
      { say: 'My own wheel! Round 1 is a normal one. From round 2 I spin it, and every round gets ONE special rule. This time it is double points: everything counts twice.', next: 'Go on' },
      { say: 'The rule of the round stands up here. Forgotten what it does? Tap it, and it tells you.', next: 'Go on', at: 'mode' },
      { you: { bid: 1 }, say: 'Twice as much to win, and twice as much to lose! So better be sure. You hold a Sorcerer, who always wins, and a Jester, who never does. Your bid?',
        instead: 'The Sorcerer wins one trick, the Jester none. That makes 1, and every trick you are off costs 20 today.' },
      pip({ bid: 0 }), kay({ bid: 2 }),
      { you: { play: 'Z1' }, say: 'As sure as it gets! The Sorcerer first.', instead: 'All in good time! First the Sorcerer.', show: true },
      pip({ play: 'H5' }), kay({ play: 'H12' }),
      { you: { play: 'N1' }, say: 'And then me. I promise to lose.', show: true },
      pip({ play: 'C3' }), kay({ play: 'C11' }),
      { say: '1 of 1 is 30, and twice that is 60! Sir Kay was one off: −20 instead of −10. In the next round I spin again: half-blind bidding, side bets, the sword or chaos.', next: 'Got it' },
    ],
  },
  {
    id: 'stacked', mode: 'stacked', title: 'Stacked decks', about: 'Two cards to every trick, and every coloured card is there twice',
    scene: { players: PLAYERS, dealer: 0, rules: { modifiers: { stacked: true } }, turnUp: 'S6',
      hands: { you: ['H13b', 'S9', 'D13', 'C2'], pip: ['H5', 'H8', 'D6', 'D2'], kay: ['H13', 'H3', 'D13b', 'C4'] } },
    steps: [
      { say: 'Two decks in one! Every coloured card is there twice, and to every trick everybody plays two cards: first one each, and then one more each.', next: 'Go on' },
      { say: 'So you hold four cards, but there are only two tricks to win. That is why your bids stop at 2.', next: 'I see' },
      pip({ bid: 0 }), kay({ bid: 1 }),
      { you: { bid: 2 }, say: 'You have two Dragons and a trump, and you play last in the first trick. How many of the two tricks will you win?',
        instead: 'Be brave! The trump takes one trick, and a Dragon that you lead takes the other. That makes 2.' },
      pip({ play: 'H5' }), kay({ play: 'H13' }),
      { you: { play: 'H13b' }, say: "Sir Kay has played the Crimson Dragon, and you hold the very same card! But of equal cards the first one counts. His. So which card now?",
        instead: 'Keep your trump for the second time round. Then nobody comes after you! Now play the Dragon, who can win nothing here.' },
      { say: 'The trick is not over yet: once more round the table, in the same order. Crimson still has to be followed.', next: 'Go on' },
      pip({ play: 'H8' }), kay({ play: 'H3' }),
      { you: { play: 'S9' }, say: 'The last card of the trick is yours, and his Dragon still leads. Can you beat him?',
        instead: "That leaves the trick to Sir Kay. You have no Crimson any more, so play your trump!" },
      { say: 'It does not matter which of your two cards wins: the trick is yours. And you lead the next one.', next: 'Go on' },
      { you: { play: 'D13' }, say: 'Now be the first yourself! Which card?',
        instead: 'That one is too small. Lead the Gold Dragon: if there is another one, it comes too late.' },
      pip({ play: 'D6' }), kay({ play: 'D13b' }),
      { say: 'There he is, the other Gold Dragon! But yours lay there first, so yours counts.', next: 'Ha!' },
      { you: { play: 'C2' }, say: 'Your second card of this trick. It has nothing to do any more.', show: true },
      pip({ play: 'D2' }), kay({ play: 'C4' }),
      { say: '2 of 2 are 40 points! Remember: an early Dragon beats its twin, and a late trump beats them both.', next: 'Got it' },
    ],
  },
  {
    id: 'big', mode: 'big', title: 'Big table', about: 'Seven players, two more colours, and cards above the Dragon',
    scene: { players: [...PLAYERS, ADA, { id: 'gus', name: 'Gus' }, { id: 'wanda', name: 'Wanda' }, { id: 'ivo', name: 'Ivo' }], dealer: 0, rules: { extraSuits: ['white', 'black'], cardsPerColour: 15 }, turnUp: 'W8',
      hands: { you: ['B15', 'B3'], pip: ['B6', 'H10'], kay: ['B9', 'D3'], ada: ['B13', 'C5'], gus: ['B2', 'H1'], wanda: ['H14', 'W4'], ivo: ['B11', 'S7'] },
      bids: [0, 0, 1, 0, 1, 0, 1], plays: ['B6', 'B9'] },
    steps: [
      { say: 'Seven players need a bigger deck: the numbers go up to 15 now, and there are five Sorcerers and five Jesters. Twelve players get numbers up to 27!', next: 'Go on' },
      { say: 'The host may also add two colours: white Pearl and black Onyx. They work like all the others. Today Pearl is even trump.', next: 'Go on', at: 'trump' },
      by('ada', { play: 'B13' }), by('gus', { play: 'B2' }), by('wanda', { play: 'H14' }), by('ivo', { play: 'B11' }),
      { you: { play: 'B15' }, say: 'Onyx was led, and Ada is proud of her Dragon. In a small game that would be the end of it. You said 1 trick: can you beat a 13?',
        instead: 'The 3 leaves the trick to the Dragon. Look at your other card: a Golem is a 15!' },
      { say: '15 beats 13! If the host wants even more cards, they go up to 30, the Titan. But trump and Sorcerers still beat them all.', next: 'Go on' },
      { you: { play: 'B3' }, say: 'You have your trick, so away with the 3.', show: true },
      by('pip', { play: 'H10' }), kay({ play: 'D3' }), by('ada', { play: 'C5' }), by('gus', { play: 'H1' }), by('wanda', { play: 'W4' }), by('ivo', { play: 'S7' }),
      { say: '30 points for you. The rules stay the same at a big table, only the numbers grow: before you trust a Dragon, look how high the cards go!', next: 'Got it' },
    ],
  },
  {
    id: 'extreme', mode: 'extreme', title: 'Sealed Fate', about: 'Seals instead of bids, and the fewest points win',
    scene: { game: 'extreme', players: PLAYERS, dealer: 2,
      hands: { you: ['H9', 'D9', 'S7', 'S2'], pip: ['D4', 'H3', 'S5', 'C8'], kay: ['D6', 'H5', 'S8', 'C5'] } },
    steps: [
      { say: 'Sealed Fate is a game of its own. There are no Sorcerers and no Jesters (I am only here to teach), and Crimson is always trump. Instead of a bid you take SEALS.', next: 'Seals?', at: 'pool' },
      { say: 'Take one seal for every trick you want to win, in the colour of that trick. Win it, and you give the seal back. Seals left at the end are penalty points!', next: 'Go on' },
      { you: { seals: { hearts: 1, diamonds: 1 } }, say: 'We start small, with 4 cards instead of 15. The numbers only go up to 9 here. Which of your cards will win? Take a seal of their colour, one for each.',
        instead: (m) => ('magician' in m ? 'The doomsayer takes no seals and hopes that the others fail. That is for part 2! Here: one Crimson seal, one Gold seal.'
          : 'Your two 9s are the highest, so they should win. The Azure cards should not. That makes one Crimson seal and one Gold seal.') },
      pip({ seals: {} }), kay({ seals: { spades: 1, clubs: 1 } }),
      { you: { play: 'D9' }, say: 'Pip takes none: he wants to win nothing. Sir Kay wants two tricks. You lead, so start with your Gold 9.', show: true, instead: 'All in good time! First the Gold 9.' },
      pip({ play: 'D4' }), kay({ play: 'D6' }),
      { say: 'You won a Gold trick, so your Gold seal went back by itself. Only the Crimson one is left below your name.', next: 'Go on', at: ['you'] },
      { you: { play: 'H9' }, say: 'And the Crimson 9. It is the highest trump, so nothing beats it.', show: true, instead: 'All in good time! First the Crimson 9.' },
      pip({ play: 'H3' }), kay({ play: 'H5' }),
      { you: { play: 'S2' }, say: 'Both seals are back, so STOP winning! For a trick without a seal to give back you take a black one, and that costs 3 points. What do you lead?',
        instead: 'The 7 could win this trick. You have no Azure seal to give back, so you would take a black one. Lead the 2!' },
      pip({ play: 'S5' }), kay({ play: 'S8' }), kay({ play: 'C5' }),
      { you: { play: 'S7' }, say: "Verdant was led. Your 7 is Azure, so it can't win. Goodbye!", show: true },
      pip({ play: 'C8' }),
      { say: 'All your seals are back: 0 points, and in this game that is perfect! Sir Kay has one coloured seal left: 2 points. Pip won a trick without a seal: black, 3 points.', next: 'Go on' },
      { say: 'Remember: one seal for each trick you really expect, in its colour. Win those, and no others. The fewest points win.', next: 'On to part 2' },
    ],
  },
  {
    id: 'extreme-2', mode: 'extreme', title: 'Sealed Fate, part 2', about: 'White seals, the doomsayer, and winning with Crimson',
    scene: { game: 'extreme', players: PLAYERS, dealer: 0,
      hands: { you: ['H9', 'H7', 'D9', 'S1'], pip: ['D8', 'D5', 'S6', 'H4'], kay: ['D3', 'D2', 'S4', 'C7'] } },
    steps: [
      { say: 'Seals can run out! In the pool there are 5 Crimson ones, but only 3 of every other colour. Watch the Gold ones.', next: 'Go on', at: 'pool' },
      pip({ seals: { diamonds: 2 } }), kay({ magician: true }),
      { say: "Sir Kay is the doomsayer. He takes no seals. He gets 7 points at the end, minus the black seals the others took. So he wants US to fail!", next: 'Charming', at: ['kay'] },
      { you: { seals: { diamonds: 2, hearts: 1 } }, say: 'Your Gold 9 wins a Gold trick. After it you have no Gold left, so Crimson 7 can trump the next one. And Crimson 9 wins too: take 2 Gold, 1 Crimson.',
        instead: 'You want three tricks: two in Gold, the second one with your Crimson 7, and one in Crimson. So take 2 Gold seals and 1 Crimson.' },
      { say: "Only one Gold seal was left, so the other one came from Pip. He got a WHITE seal for it: it fits any trick, but costs 4 points if he still has it at the end.", next: 'Poor Pip', at: ['pip'] },
      pip({ play: 'D8' }), kay({ play: 'D3' }),
      { you: { play: 'D9' }, say: 'Gold was led, and you have to follow. The 9 takes it.', show: true },
      { you: { play: 'S1' }, say: 'One Gold seal went back. For the next Gold trick somebody else has to lead, so give the lead away: your Azure 1.', show: true, instead: 'Those are for later. First give the lead away, with the Azure 1.' },
      pip({ play: 'S6' }), kay({ play: 'S4' }), pip({ play: 'D5' }), kay({ play: 'D2' }),
      { you: { play: 'H7' }, say: "Pip gave back his white seal and leads Gold. You have none, so you may trump. Which Crimson is good enough?", instead: 'The 9 wins too, but the 7 will do, and the 9 is your surest card for the last trick.' },
      { you: { giveBack: 'diamonds' }, say: 'A Gold trick, won with Crimson: you may give back either colour. Think ahead! Your last card is the Crimson 9. Which seal do you need for that one?',
        instead: 'Then you win a Crimson trick next, with only a Gold seal left: that means a black one. Give back Gold, keep Crimson.' },
      { you: { play: 'H9' }, say: 'And the Crimson 9, for the last seal.', show: true },
      pip({ play: 'H4' }), kay({ play: 'C7' }),
      { say: "0 points again! Pip kept one Gold seal: 2. Sir Kay has all his 7, because nobody took a black seal. Remember: think about WHICH seal you will need, not only how many.", next: 'Got it' },
    ],
  },
];

/**
 * What the Jester says while you play the last lesson your own way. {bid}, {won}, {need} and {left} are numbers, {won:trick}
 * is "trick" or "tricks", as the number asks for. Data, because the C# version says the same (native/tools/share.mjs).
 */
export const ADVICE = {
  ask: 'How many tricks will you win? I would say 2, but it is your bid.',
  wait: 'You said {bid}. Let us see what the others think.',
  exact: 'Exactly {bid}! You are ready for a real game.',
  missed: 'You said {bid} and won {won}. That happens to the best of us. Try the round again, or go and play!',
  tooMany: 'Oh. {won} {won:trick}, and you said {bid}. Every further trick costs you 10 more, so lose the rest.',
  enough: 'You have your tricks. Now lose the rest: play low, and throw high cards away when another colour is led.',
  none: 'You said 0, so stay low and let the others win.',
  tooFew: 'You need {need} more, with {left} {left:card} left. Take what you can: every trick you miss costs 10.',
  wizard: 'You need {need} more {need:trick}. Your Sorcerer always wins, so save it for a moment when nothing else will.',
  trump: 'You need {need} more {need:trick}. Your trump is the best chance: it beats every other colour, and you may play it whenever you like.',
  luck: 'You need {need} more {need:trick}. Without Sorcerer or trump it takes luck: a high card of the colour that is led.',
};
/** Which of them fits now (Advice in native/Engine/Lessons.cs decides the same; tools/parity.mjs compares). */
export function freeAdvice(s: GameState): string {
  const bid = s.bids[YOU];
  const n = { bid: bid ?? 0, won: s.tricksWon[YOU] ?? 0, need: (bid ?? 0) - (s.tricksWon[YOU] ?? 0), left: s.hands[YOU]!.length };
  const pick = (): keyof typeof ADVICE => {
    if (s.phase === 'bidding') return bid === null || bid === undefined ? 'ask' : 'wait';
    if (s.phase !== 'playing') return n.need === 0 ? 'exact' : 'missed';
    if (n.need < 0) return 'tooMany';
    if (n.need === 0) return n.won ? 'enough' : 'none';
    if (n.need > n.left) return 'tooFew';
    if (s.hands[YOU]!.some((c) => c.kind === 'wizard')) return 'wizard';
    return s.hands[YOU]!.some((c) => c.kind === 'number' && c.suit === s.trump.suit) ? 'trump' : 'luck';
  };
  return ADVICE[pick()].replace(/\{(\w+)(?::(\w+))?\}/g, (_, of: string, one?: string) => {
    const count = n[of as keyof typeof n];
    return one ? (count === 1 ? one : `${one}s`) : `${count}`;
  });
}
