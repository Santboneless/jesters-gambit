// Examples that play by themselves (D-158): a short scene at the real table for every way to play. Like the lessons
// (tutorial.ts) they are data: who plays what, and what the Jester says to it. The web app presses the buttons (showcase.tsx);
// test/showcases.test.ts plays them too, so that a move is always allowed and a number he names is always the real one.
import type { BossId } from './boss.ts';
import { ROAD_HANDS } from './road.ts';
import type { KeepsakeId } from './road.ts';
import { MODE_LESSONS } from './tutorial.ts';
import type { ExtremeScenario, LessonMove, Look, ModeId, Scenario } from './tutorial.ts';
import type { PlayerId } from './types.ts';

/** `round` is the game itself; then the two ways to fight the bosses, and every additional mode. */
export type ShowId = 'round' | 'story' | 'road' | ModeId;

export type Beat =
  /** The Jester says something. `on`: what comes next doesn't wait until he has finished. */
  | { say: string; at?: Look; on?: true }
  /** Somebody moves; yours are shown first, by a hand that presses the button. `ask`: what the Jester says when you are to do it yourself. */
  | { by: PlayerId; move: LessonMove; ask?: string }
  /** The Road: a keepsake is chosen, one is used. */
  | { take: KeepsakeId; ask?: string }
  | { use: KeepsakeId; who: PlayerId; ask?: string };

export type Showcase = {
  id: ShowId;
  title: string;
  /** What there is to see, for the list. */
  about: string;
  scene: Scenario | ExtremeScenario;
  beats: readonly Beat[];
  /** A battle against this boss, as in story mode. */
  boss?: BossId;
  /** The same on the Road: how many are beaten already, the life you bring, and what is in your bag. */
  road?: { beaten: number; life: number; kit: readonly KeepsakeId[] };
};

type Words = Extract<Beat, { say: string }>;
const say = (text: string, more: Omit<Words, 'say'> = {}): Words => ({ say: text, ...more });
const on = { on: true } as const;
const moves = (...all: [PlayerId, LessonMove][]): Beat[] => all.map(([by, move]) => ({ by, move }));

/** The scene of a mode's (first) lesson, with fewer words: `words[n]` is said before the n-th move, `end` with the results. */
function fromLesson(mode: ModeId, about: string, words: Record<number, Words | Words[]>, end: Words): Showcase {
  const lesson = MODE_LESSONS.find((l) => l.mode === mode)!;
  const all = lesson.steps.flatMap((s): Beat[] => ('by' in s ? [{ by: s.by, move: s.move }] : 'you' in s ? [{ by: 'you', move: s.you }] : []));
  return { id: mode, title: lesson.title, about, scene: lesson.scene, beats: [...all.flatMap((b, i) => [...[words[i] ?? []].flat(), b]), end] };
}

export const SHOWCASES: readonly Showcase[] = [
  {
    id: 'round', title: "A round of Jester's Gambit", about: 'Bids, tricks, trump and points in half a minute',
    scene: { dealer: 0, turnUp: 'S6', players: [{ id: 'you', name: 'You' }, { id: 'pip', name: 'Pip' }, { id: 'kay', name: 'Sir Kay' }],
      hands: { you: ['Z1', 'H4', 'C2'], pip: ['H13', 'D9', 'C5'], kay: ['H7', 'S3', 'D12'] } },
    beats: [
      say('Three cards each. First everybody says how many tricks they will win.', on),
      ...moves(['pip', { bid: 2 }], ['kay', { bid: 1 }]),
      say('You hold a Sorcerer, and nothing beats a Sorcerer. The rest is small: say 1.'),
      ...moves(['you', { bid: 1 }]),
      say('Everybody plays one card, and the best one takes all three. Pip leads a Dragon.', on),
      ...moves(['pip', { play: 'H13' }]),
      say('Azure is trump this round, and the smallest trump beats the biggest Dragon.', on),
      ...moves(['kay', { play: 'S3' }], ['you', { play: 'H4' }], ['kay', { play: 'D12' }]),
      say('This trick is for you.', on),
      ...moves(['you', { play: 'Z1' }], ['pip', { play: 'D9' }]),
      say('That is your 1. Now you want to lose, so lead low.'),
      ...moves(['you', { play: 'C2' }], ['pip', { play: 'C5' }], ['kay', { play: 'H7' }]),
      say('Exactly right: 20 points, and 10 for your trick. Pip said 2 and won 1, so he loses 10. That is the whole game!'),
    ],
  },
  {
    id: 'story', title: 'A boss battle', about: 'Sixteen bosses with tricks of their own, and points that hurt', boss: 'goblin',
    scene: { dealer: 0, turnUp: 'S6', rules: { hands: [2, 3, 4] }, players: [{ id: 'you', name: 'You' }, { id: 'guest1', name: 'Gus' }, { id: 'boss', name: 'Grik' }, { id: 'guest2', name: 'Pip' }],
      hands: { you: ['Z1', 'H3'], guest1: ['D4', 'H5'], boss: ['H13', 'D12'], guest2: ['C2', 'C7'] } },
    beats: [
      say('A battle is a normal game at a normal table. But here the points are blows!', { at: 'lives' }),
      ...moves(['guest1', { bid: 0 }], ['boss', { bid: 2 }]),
      say('Every boss has a habit. Grik is greedy: he likes to want one trick too many.', { at: ['boss'] }),
      ...moves(['guest2', { bid: 0 }], ['you', { bid: 1 }], ['guest1', { play: 'H5' }], ['boss', { play: 'H13' }], ['guest2', { play: 'C2' }]),
      say('Let him have this one. Your Sorcerer waits.', on),
      ...moves(['you', { play: 'H3' }], ['boss', { play: 'D12' }], ['guest2', { play: 'C7' }], ['you', { play: 'Z1' }], ['guest1', { play: 'D4' }]),
      say('You scored 30, so he loses 30. And he missed his own bid: 10 more! When you miss, it hurts you. Who runs out of life first loses.'),
    ],
  },
  {
    id: 'road', title: 'The Road', about: 'One life for all the bosses, and a keepsake before every fight', boss: 'witch',
    road: { beaten: 1, life: 128, kit: ['spyglass'] },
    scene: { dealer: 0, turnUp: 'S6', rules: { forbidBidSumEqualsHandSize: true, hands: ROAD_HANDS },
      players: [{ id: 'you', name: 'You' }, { id: 'guest1', name: 'Archer Ash' }, { id: 'boss', name: 'Wanda' }, { id: 'guest2', name: 'Troll Tor' }],
      hands: { you: ['Z1', 'S13', 'S12'], guest1: ['S11', 'H9', 'D8'], boss: ['S10', 'D3', 'C4'], guest2: ['H2', 'C5', 'D9'] } },
    beats: [
      say('One life has to last for all the bosses. But before every fight you choose one of three keepsakes.'),
      say('The War Horn hits harder with every trick you bid. That could be fun.'),
      { take: 'horn', ask: 'Take the War Horn.' },
      say('Some of them you press yourself. The Spyglass shows you all the cards of one opponent, in every round of another one if you like.'),
      { use: 'spyglass', who: 'boss', ask: 'Press the Spyglass, and then Wanda: a boss is the one to look at.' },
      say('Nothing there beats your trumps. So take them all!', { at: ['boss'], on: true }),
      ...moves(['guest1', { bid: 1 }], ['boss', { bid: 0 }], ['guest2', { bid: 0 }]),
      { by: 'you', move: { bid: 3 }, ask: 'All three are yours, so say 3.' },
      ...moves(['guest1', { play: 'H9' }], ['boss', { play: 'D3' }], ['guest2', { play: 'H2' }]),
      { by: 'you', move: { play: 'S12' }, ask: 'The King is enough for this one.' },
      say('One.', on),
      { by: 'you', move: { play: 'S13' }, ask: 'One! Now the Dragon.' },
      ...moves(['guest1', { play: 'S11' }], ['boss', { play: 'S10' }], ['guest2', { play: 'C5' }]),
      say('Two!', on),
      { by: 'you', move: { play: 'Z1' }, ask: 'Two! And the Sorcerer.' },
      ...moves(['guest1', { play: 'D8' }], ['boss', { play: 'C4' }], ['guest2', { play: 'D9' }]),
      say('50 points, and the Horn adds 30: that is the end of Wanda. On to the next boss, with the life you have left!'),
    ],
  },
  fromLesson('wheel', 'A new special rule in every round', {
    0: [say('From round 2 on I spin my wheel, and every round gets one special rule. This time: double points!', { at: 'mode' }), say('Twice as much to win and twice as much to lose. One Sorcerer, one Jester: a safe 1.')],
    3: say('The Sorcerer takes his trick …', on),
    6: say('… and the Jester loses his.', on),
  }, say('60 points instead of 30! Sir Kay was one off and pays 20. In the next round I spin again.')),
  fromLesson('halfblind', "Bid without seeing all your cards, but with a look at theirs", {
    0: [say('Some of your cards lie face down until everybody has bid. The others can see them, only you can\'t.', { at: 'face-down' }), say("But you see theirs! Sir Kay holds a Sorcerer, and he has no idea.", { at: ['kay'], on: true })],
    2: say('He bids 0, and will win one by surprise. That leaves one of the two for your Dragon: 1.'),
    3: say('All bids are in, and every card turns over. Oh dear, Sir Kay!', on),
    5: say('Quick, take your trick before his Sorcerer comes.'),
  }, say('30 for you. Sir Kay won a trick he never wanted, and loses 10.')),
  fromLesson('teams', 'Two against two: look after your partner', {
    0: say('Your partner sits opposite you: that is Ada. Everybody plays alone, but your points are added up.', { at: ['ada'] }),
    1: say('Ada has said 1 as well, and here comes her King …', on),
    4: say('… so let her have this trick. Your Sorcerer wins the next one just as surely.'),
    5: say('And now it is your turn.', on),
  }, say("30 for you and 30 for Ada: Team A has 60, Team B only 10. Your partner's bid is worth as much as yours.", { at: 'teams' })),
  fromLesson('sidebets', "Win 10 points with somebody else's tricks", {
    0: say("With your own bid you may bet on somebody else's tricks. Right: 10 points more. Wrong: 10 less.", on),
    2: say('Sir Kay says this trick is his. But you hold the Sorcerer! So bet that he wins 0.'),
    3: say('Nobody sees your bet until the end.', { at: 'bet' }),
  }, say('30 for your bid and 10 for your bet. Pip had bet on Sir Kay, and that cost him 10.')),
  fromLesson('sword', "Cut into somebody else's bid, and pay for it with your own", {
    0: say('All bids are in. Now everybody may change one bid of somebody else.', on),
    1: say('Sir Kay takes 1 off yours. But the sword cuts both ways: his own bid moves twice as far, from 2 to 0.', { at: ['you', 'kay'] }),
    2: say('Your cards win all 3, and your bid is 1. So give him 1 more: that makes 2 more for you!'),
    3: say('And now win everything.', on),
  }, say('3 of 3 are 50 points. Sir Kay needed a trick that he never wanted: 10 points less.')),
  fromLesson('chaos', 'You bid, and somebody else has to play your cards', {
    0: say('You look at your cards and bid, as always. The Sorcerer is good for 1.'),
    3: [say('And then every hand moves one seat to the left, together with its bid!', { at: ['pip', 'you'] }), say("Pip has your Sorcerer now. And you have to win nothing, because Sir Kay had bid 0 with these cards.", on)],
  }, say('Everybody scores twice: 30 because Pip won the 1 you had bid, and 20 because you kept Sir Kay\'s 0.')),
  fromLesson('stacked', 'Two cards to every trick, and every coloured card is there twice', {
    0: say('Two decks in one! Everybody plays two cards to every trick, so four cards are two tricks.', on),
    2: say('Two Dragons and a trump: say 2, for all of them.'),
    5: say('Sir Kay has the same Dragon as you. Of equal cards the first one counts, and that is his.', { at: ['kay'] }),
    6: say('Then once more round the table …', on),
    8: say('… and your trump comes last. Nobody can answer it!'),
    9: say('Now you are the first with a Dragon, so his twin comes too late.', on),
  }, say('Both tricks are yours: 40 points. It is the same game, but every trick has a second half.')),
  fromLesson('big', 'Seven to twelve players, more colours, and cards above the Dragon', {
    0: say('Up to twelve can play! The numbers go higher then, and there may be two more colours. Today Pearl is trump.', { at: 'trump' }),
    1: say('Ada is proud of her 13, a Dragon. Usually nothing in Onyx beats it …', on),
    4: say('… but here a Golem does: 15!'),
    5: say('That was your trick, so away with the 3.', on),
  }, say('30 points. The rules stay the same at a big table, only the numbers grow.')),
  fromLesson('extreme', 'Seals instead of bids, and the fewest points win', {
    0: [say('A game of its own, without Sorcerers and Jesters. Instead of a bid you take a seal for every trick you want to win.', { at: 'pool' }), say('A 9 is the highest here, and you have two. So: one Crimson seal and one Gold one.')],
    3: say('Win the trick, and the seal goes back.', on),
    9: say('Both are gone. From now on every trick costs you, so lose the rest!', on),
  }, say('0 points, and in this game that is perfect: the fewest win. Every seal you keep is a penalty.')),
];
/** This example can be played as well: you do what the hand does. (The others have a lesson of their own, with an answer to every move.) */
export const YOURS: ShowId = 'road';
export const showcase = (id: ShowId): Showcase => SHOWCASES.find((s) => s.id === id)!;
