// The Road (D-157): boss after boss with one life for all of them, and after every win a keepsake, a small rule that only
// you have for the rest of the road. There are four roads, from six bosses to fifteen (D-162). The card game stays as it is, as in the battles of the story (boss.ts):
// most keepsakes only look at how a round went. A few touch the cards, always by the rules every card follows: the Crown is
// simply a card of the trump colour with a higher number than any other.
// Everything here is pure: a run is played again from its seed and your moves (apps/web/src/road.ts).
// What each keepsake is worth, and how strong the bosses are: tools/balance/road.ts, docs/BALANCE.md §9.

import { BOSS_ID, MATE_ID, YOU_ID, bossAt, bossOnRoad, isBossSide, missedBid } from './boss.ts';
import type { Battle, Blows, Boss, BossId, Difficulty } from './boss.ts';
import { cardsInRound, createConfig, tricksInRound } from './config.ts';
import { clone } from './clone.ts';
import { CROWN, deckSuits, isCrown } from './deck.ts';
import { applyAction, createGame, hideCards, modifiersNow } from './game.ts';
import { createRng, roundSeed, shuffle } from './rng.ts';
import { scoreForRound, trickWinnerIndex } from './rules.ts';
import type { ActionResult, Card, CompletedTrick, GameState, NumberCard, PlayerId, RoundResult, Suit } from './types.ts';
import type { PlayerView } from './view.ts';

// ---- the keepsakes ----------------------------------------------------------------------------
export const KEEPSAKE_IDS = [
  'stone', 'purse', 'horn', 'beads', 'paper', 'magpie', 'bird', 'word', 'folk', 'sock', 'salt', 'cat', 'plates', 'rattle', 'rat', 'mirror', 'snowball', 'bear',
  'net', 'umbrella', 'hedgehog', 'coat', 'lid', 'coin',
  'heart', 'soup', 'herbs', 'basket', 'slippers',
  'chair', 'hat', 'keyhole', 'spyglass', 'sleeve', 'thoughts', 'sand',
  'crown', 'steady', 'bridge', 'candle', 'hourglass', 'thumb', 'shell', 'fingers', 'vane',
  // To be found only once a road was walked to its end (D-177).
  'drum', 'acorn', 'boots', 'throne', 'leech', 'shadow', 'star', 'worm', 'feather', 'pack', 'jar', 'glass',
] as const;
export type KeepsakeId = (typeof KEEPSAKE_IDS)[number];

/** What it is for: hits harder, protects you, gives life, or has to do with the cards. */
export type KeepsakeKind = 'blade' | 'shield' | 'heart' | 'eye';
export type Keepsake = {
  id: KeepsakeId;
  name: string;
  kind: KeepsakeKind;
  /** What it gives you, in a few words: the big line. */
  gain: string;
  /** When, and what else there is to know. Goes on from `gain` if it starts with a small letter (`keepsakeText`). */
  when: string;
  /** Only for fun. */
  tale: string;
  /** Rare and strong: only after the bosses that end a stretch of the road. */
  treasure?: boolean;
  /** You use it yourself, at this moment, once in every fight or in every round. (The coin: whenever you are hit.) */
  use?: 'any' | 'beforeBid' | 'afterBids' | 'afterRound';
  per?: 'fight' | 'round';
  /** What you choose when you use it. */
  needs?: 'player' | 'card' | 'oneMoreOrLess' | 'suit';
  /** So many of them can be in your bag (D-162), and every one counts. Without it: one. */
  most?: number;
  /** Also on the endless road, where there is no end to what hits and what heals. */
  strict?: boolean;
  /** Not on the endless road: with it no boss could ever hurt you, and the road would really have no end. */
  finite?: boolean;
  /** Only found after this road was walked to its end (D-177). */
  behind?: Difficulty;
};
/** As it is written down here: a number in {} is added for every one you have, one in [] multiplied. `more`: other words from the second one on. */
type Written = Keepsake & { more?: { gain?: string; when?: string } };

/** The numbers of the road (tools/balance/road.ts tries others). */
export const ROAD = {
  /** Your life at the start, and what comes back after every win. */
  life: 150,
  heal: 20,
  /** What a rest gives instead of a keepsake, and the Full Basket after every win. */
  rest: 50,
  basket: 30,
};
/**
 * What one of each does. Everything that hits is damage, `heart`, `soup`, `herbs` and `slippers` are life; `lid` is the most
 * a round can cost you, `bear` how much life makes one more damage. First everything is added up, then the last lines
 * multiply it (D-176): several of a kind and different ones multiply each other. `drum`, `boots` and `pack` are the share
 * that each one adds to its own factor, `leech` (never more than `sip`) and `worm` the share of your damage and of the boss's life, `feather` of yours.
 */
export const WORTH = {
  stone: 8, purse: 20, horn: 10, beads: 6, magpie: 5, bird: 12, word: 15, folk: 15, sock: 15, salt: 15, cat: 6, plates: 10, rattle: 15, snowball: 3, bear: 10,
  coat: 7, lid: 35, heart: 40, soup: 8, herbs: 4, slippers: 15, chair: 15, hat: 15, crown: 20, candle: 75, acorn: 10,
  paper: 1.5, rat: 2, mirror: 2, shell: 1.5, throne: 2, star: 2, jar: 3, glass: 3, brittle: 1.5,
  drum: 0.15, boots: 0.3, pack: 0.06, leech: 0.15, sip: 40, worm: 0.1, feather: 0.2,
} as const;
const W = WORTH;

/** (Also for the C# version: native/tools/share.mjs.) */
export const WRITTEN: readonly Written[] = [
  { id: 'stone', kind: 'blade', most: 5, name: 'Whetstone', gain: `+{${W.stone}} damage`, when: 'every time you keep your bid.', tale: 'Every blade starts somewhere.' },
  { id: 'purse', kind: 'blade', most: 3, name: 'Empty Purse', gain: `+{${W.purse}} damage`, when: 'when you bid 0 and keep it.', tale: 'Nothing in it. That is the point.' },
  { id: 'horn', kind: 'blade', most: 3, name: 'War Horn', gain: `+{${W.horn}} damage per trick bid`, when: 'when you keep your bid.', tale: 'The louder the promise, the harder the blow.' },
  { id: 'beads', kind: 'blade', most: 3, name: 'String of Beads', gain: `+{${W.beads}} damage per bead`, when: 'Every bid you keep adds a bead, and hits with all of them. A missed bid breaks the string.', tale: 'Do not sneeze.' },
  { id: 'paper', kind: 'blade', most: 2, name: 'Paper Sword', gain: `×[${W.paper}] damage`, when: 'when you keep your bid. But a missed bid hurts you {50}% more, too.', tale: 'Sharp on both sides, like any paper.' },
  { id: 'magpie', kind: 'blade', most: 3, name: 'Magpie', gain: `+{${W.magpie}} damage per trick`, when: 'you win, even if you miss your bid.', tale: 'She likes shiny things. Tricks are shiny.' },
  { id: 'bird', kind: 'blade', most: 3, name: 'Early Bird', gain: `+{${W.bird}} damage`, when: 'when you win the first trick of a round.', tale: 'The worm would like to say something about that.' },
  { id: 'word', kind: 'blade', most: 3, name: 'Last Word', gain: `+{${W.word}} damage`, when: 'when you win the last trick of a round.', tale: 'Somebody has to have it.' },
  { id: 'folk', kind: 'blade', most: 3, name: 'Small Folk', gain: `+{${W.folk}} damage`, when: 'for every trick you win with a 1 to 6.', tale: 'Nobody ever looks down. Big mistake.' },
  { id: 'sock', kind: 'blade', most: 3, name: 'Odd Sock', gain: `+{${W.sock}} damage`, when: 'when you keep an odd bid: 1, 3, 5 or 7.', tale: 'The other one is still out there.' },
  { id: 'salt', kind: 'blade', most: 3, name: 'Pinch of Salt', gain: `+{${W.salt}} damage`, when: 'when the boss misses its bid.', tale: 'Goes straight into the wound.' },
  { id: 'cat', kind: 'blade', most: 3, name: 'Black Cat', gain: `+{${W.cat}} damage`, when: 'for everybody else at the table who misses their bid.', tale: 'Crosses every path but yours.' },
  { id: 'plates', kind: 'blade', most: 3, name: 'Stack of Plates', gain: `+{${W.plates}} damage`, when: 'when you miss your bid. You throw one.', tale: 'It does not help, but it feels good.' },
  { id: 'rattle', kind: 'blade', most: 3, name: "Fool's Rattle", gain: `+{${W.rattle}} damage`, when: 'for every Jester you play.', tale: 'He would like it back, please.' },
  { id: 'rat', kind: 'blade', most: 2, name: 'Cornered Rat', gain: `×[${W.rat}] damage`, when: 'when you keep your bid with less than a third of your life left.', tale: 'Small, grey, and out of patience.' },
  { id: 'mirror', kind: 'blade', most: 2, name: 'Hand Mirror', gain: `×[${W.mirror}] damage`, when: 'when you bid the same as the boss and keep it.', tale: 'Bosses hate being copied.' },
  { id: 'snowball', kind: 'blade', most: 3, name: 'Snowball', gain: `+{${W.snowball}} damage per boss`, when: 'you have beaten, when you keep your bid.', tale: 'It started very small.' },
  { id: 'bear', kind: 'blade', name: 'Bear Hug', gain: `+1 damage per ${W.bear} life`, when: 'you have left, when you keep your bid.', tale: 'He only wants to cuddle.' },
  { id: 'net', kind: 'shield', most: 3, name: 'Safety Net', gain: 'First miss is free', when: "In every fight, the first bid you miss doesn't hurt you.", tale: 'Knitted by somebody who fell a lot.', more: { gain: 'First {1} misses are free', when: "In every fight, the first {1} bids you miss don't hurt you." } },
  { id: 'umbrella', kind: 'shield', name: 'Old Umbrella', gain: 'First round is safe', when: 'In the first round of every fight nothing hurts you.', tale: 'Also works indoors. Especially indoors.' },
  { id: 'hedgehog', kind: 'shield', name: 'Hedgehog', gain: 'Hits back', when: 'The boss takes a third of whatever hurts you.', tale: 'He means it kindly.' },
  { id: 'coat', kind: 'shield', most: 2, name: 'Thick Coat', gain: `{${W.coat}} less damage to you`, when: 'in every round that hurts you.', tale: 'Smells of sheep. Works like a wall.' },
  { id: 'lid', kind: 'shield', finite: true, name: 'Pot Lid', gain: `Never more than ${W.lid}`, when: 'No round hurts you for more than that. A coin you lose still costs it twice.', tale: 'Keeps the soup warm, too.' },
  { id: 'coin', kind: 'shield', name: 'Double or Nothing', gain: 'Twice the damage, or none', when: 'When you are hit, you may toss the coin.', tale: 'The coin has no favourites.', use: 'afterRound' },
  { id: 'heart', kind: 'heart', most: 6, name: 'Big Heart', gain: `+{${W.heart}} life`, when: 'now, and for the rest of the road.', tale: 'Beats for two.', more: { when: `in all, for the rest of the road. Each one gives you ${W.heart} at once.` } },
  { id: 'soup', kind: 'heart', most: 3, name: 'Warm Soup', gain: `+{${W.soup}} life`, when: 'every time you keep your bid.', tale: 'Cures everything but bad bids.' },
  { id: 'herbs', kind: 'heart', most: 3, name: 'Bunch of Herbs', gain: `+{${W.herbs}} life`, when: 'after every round, whatever happened in it.', tale: 'Rub it on. Or eat it. Nobody knows.' },
  { id: 'basket', kind: 'heart', most: 3, name: 'Full Basket', gain: `+{${ROAD.basket}} life`, when: 'after every fight you win.', tale: 'Bread, apples, and something still warm.' },
  { id: 'slippers', kind: 'heart', most: 3, name: 'Soft Slippers', gain: `+{${W.slippers}} life`, when: 'for every round without a single trick.', tale: 'For heroes who would rather stay in.' },
  { id: 'chair', kind: 'eye', name: "Dealer's Chair", gain: 'You always bid last', when: `If all bids then add up to the number of tricks, your kept bid does ${W.chair} more damage.`, tale: 'Still warm from the last dealer.' },
  { id: 'hat', kind: 'eye', name: 'Pointed Hat', gain: 'See every Sorcerer', when: `You see who holds one. And +${W.hat} damage for each one you play.`, tale: 'Slightly singed at the top.' },
  { id: 'keyhole', kind: 'eye', most: 3, name: 'Keyhole', gain: "See the boss's best card", when: 'In every round, from the deal on.', tale: 'Kneel down. Nobody is looking. Except you.', more: { gain: "The boss's {1} best cards" } },
  { id: 'spyglass', kind: 'eye', name: 'Spyglass', gain: 'See a whole hand', when: 'Choose another player, and see all their cards until the round is over. In the next one you choose again.', tale: 'Rude, but useful.', use: 'any', per: 'round', needs: 'player' },
  { id: 'sleeve', kind: 'eye', most: 3, name: 'Wide Sleeve', gain: 'Swap a card', when: 'Before you bid: one of your cards for the top card of the deck.', tale: 'There is always room for one more.', use: 'beforeBid', per: 'round', needs: 'card' },
  { id: 'thoughts', kind: 'eye', name: 'Second Thoughts', gain: 'Change your bid by 1', when: 'When all bids are in, and before your first card.', tale: 'On the other hand...', use: 'afterBids', per: 'round', needs: 'oneMoreOrLess' },
  { id: 'sand', kind: 'eye', most: 2, name: 'Handful of Sand', gain: 'Deal again', when: 'Before you bid: everybody gets new cards.', tale: 'Look, over there!', use: 'beforeBid', per: 'round' },
  { id: 'crown', kind: 'eye', treasure: true, name: 'The Crown', gain: 'The highest trump of all', when: `In every round your lowest card turns into the Crown. Only a Sorcerer beats it, and the trick it wins does ${W.crown} more damage.`, tale: 'That heavy, it must be real.' },
  { id: 'steady', kind: 'shield', treasure: true, name: 'Steady Hand', gain: 'Off by one is fine', when: "One trick too many or too few doesn't hurt you, and still hits half as hard as a kept bid.", tale: 'The thread goes in at the first try.' },
  { id: 'bridge', kind: 'shield', treasure: true, name: 'Drawbridge', gain: 'Half the damage to you', when: 'in every round in which you keep your bid.', tale: 'Up in the evening, down for the post.' },
  { id: 'candle', kind: 'heart', most: 2, treasure: true, name: 'Second Candle', gain: 'One more life', when: `The first time your life runs out, you go on with ${W.candle}. Then it has burnt down.`, tale: 'Somebody left a light on for you.', more: { gain: 'One more candle', when: `Every time your life runs out, one of them burns down, and you go on with ${W.candle}.` } },
  { id: 'hourglass', kind: 'shield', most: 2, treasure: true, name: 'Cracked Hourglass', gain: 'Undo a round', when: 'After a round: it never happened. Nobody is hurt.', tale: 'Some of the sand runs upwards.', use: 'afterRound', per: 'fight' },
  { id: 'thumb', kind: 'blade', treasure: true, name: "Giant's Thumb", gain: 'A third less boss life', when: 'Every boss begins the fight with a third of its life gone.', tale: 'Better not ask where the rest of him is.' },
  { id: 'shell', kind: 'blade', most: 2, treasure: true, name: 'Echo Shell', gain: `×[${W.shell}] damage`, when: 'in every round, whether you keep your bid or not.', tale: 'Hello? …ello? …lo?' },
  { id: 'fingers', kind: 'eye', treasure: true, name: 'Quick Fingers', gain: 'Rob the boss', when: 'Before you bid: slip it one of your cards, and take its best one.', tale: 'It was like that when I got here.', use: 'beforeBid', per: 'round', needs: 'card' },
  { id: 'vane', kind: 'eye', most: 2, treasure: true, name: 'Weathercock', gain: 'You choose the trump', when: 'Before you bid: the wind turns, and trump is the colour you say.', tale: 'He crows whatever you tell him.', use: 'beforeBid', per: 'fight', needs: 'suit' },
  { id: 'drum', kind: 'blade', most: 3, behind: 'easy', name: 'Marching Drum', gain: '+{15}% damage', when: 'for every bid you have kept in a row, this one too. A missed bid breaks the beat.', tale: 'Left, right, left, ouch.' },
  { id: 'acorn', kind: 'heart', most: 3, behind: 'easy', name: 'Acorn', gain: `+{${W.acorn}} life per boss`, when: 'you have beaten. It grows with every win.', tale: 'Give it time.' },
  { id: 'boots', kind: 'blade', most: 3, behind: 'easy', name: 'Seven-League Boots', gain: '+{30}% damage per trick', when: 'you win, even if you miss your bid.', tale: 'One size fits nobody.' },
  { id: 'throne', kind: 'blade', most: 2, behind: 'medium', name: 'Empty Throne', gain: `×[${W.throne}] damage`, when: 'when you bid 0 and keep it.', tale: 'Whoever sits down, loses.' },
  { id: 'leech', kind: 'heart', most: 2, strict: true, behind: 'medium', name: 'Friendly Leech', gain: '{15}% of your damage', when: `comes back to you as life, up to {${W.sip}} in a round.`, tale: 'He is only passing it on.' },
  { id: 'shadow', kind: 'blade', treasure: true, behind: 'medium', name: 'Long Shadow', gain: 'Your best one hits twice', when: 'The keepsake that adds the most damage in a round adds it again.', tale: 'It was behind you all the time.' },
  { id: 'star', kind: 'blade', most: 2, behind: 'hard', name: 'Falling Star', gain: `×[${W.star}] damage`, when: 'for every Sorcerer you play in a round.', tale: 'Make a wish. Then duck.' },
  { id: 'worm', kind: 'blade', most: 2, strict: true, treasure: true, behind: 'hard', name: 'Bookworm', gain: "{10}% of the boss's life", when: 'is gone after every round, whatever happened in it. Of its full life, that is.', tale: 'He has been through thicker volumes.' },
  { id: 'feather', kind: 'shield', treasure: true, behind: 'hard', name: 'Phoenix Feather', gain: 'Rise from the ashes', when: 'Once in every fight, when your life runs out, you go on with a fifth of your full life.', tale: 'Still warm.' },
  { id: 'pack', kind: 'blade', most: 2, treasure: true, behind: 'challenge', name: 'Stuffed Backpack', gain: '+{6}% damage', when: 'for every keepsake you carry, this one too.', tale: 'Something in there is moving.' },
  { id: 'jar', kind: 'blade', most: 2, treasure: true, behind: 'challenge', name: 'Bottled Thunder', gain: `×[${W.jar}] damage`, when: 'in every second round of a fight.', tale: 'Shake well. Then stand back.' },
  { id: 'glass', kind: 'blade', treasure: true, behind: 'challenge', name: 'Glass Sword', gain: `×[${W.glass}] damage`, when: `in every round. But whatever hurts you hurts half as much again.`, tale: 'Beautiful. Mind your fingers.' },
];
/** What you carry, in the order you found it. */
export type Kit = readonly KeepsakeId[];
export const howMany = (kit: Kit, id: KeepsakeId): number => kit.reduce((n, k) => n + (k === id ? 1 : 0), 0);
/** On the endless road there is (almost) no end to what hits harder and what gives life (D-179). */
export function mostOf(id: KeepsakeId, level?: RoadLevel): number {
  const { most = 1, kind, strict, gain } = WRITTEN.find((k) => k.id === id)!;
  if (level !== 'endless' || most === 1 || strict || (kind !== 'blade' && kind !== 'heart')) return most;
  // What multiplies itself: five of them are already ×32, or ×243.
  return gain.includes('[') ? 5 : Infinity;
}
/** What was found behind the end of these roads. */
export const foundBehind = (level: RoadLevel): KeepsakeId[] => WRITTEN.filter((k) => k.behind === level).map((k) => k.id);
/** "1.5", "2.25", "11.39" */
export const inShort = (n: number): string => String(Math.round(n * 100) / 100);

/** A keepsake in the words for so many of them: three Empty Purses together say "+60 damage". */
export function keepsake(id: KeepsakeId, many = 1): Keepsake {
  const { more, ...k } = WRITTEN.find((x) => x.id === id)!;
  const n = Math.max(1, many);
  const count = (s: string) => s.replace(/\{(\d+)\}/g, (_, d: string) => String(Number(d) * n)).replace(/\[([\d.]+)\]/g, (_, d: string) => inShort(Number(d) ** n));
  return { ...k, gain: count((n > 1 && more?.gain) || k.gain), when: count((n > 1 && more?.when) || k.when) };
}
export const KEEPSAKES: readonly Keepsake[] = KEEPSAKE_IDS.map((id) => keepsake(id));
/** "Once", or as often as you have it: every one of them can be used. */
export const often = (many: number): string => ['Once', 'Twice'][many - 1] ?? `${many} times`;
/** All of it in one go, for tips, buttons and screen readers: "+20 damage when you bid 0 and keep it." */
export const keepsakeText = ({ gain, when, per }: Keepsake, many = 1): string =>
  `${gain}${/^[a-z]/.test(when) ? ' ' : '. '}${when}${per ? ` ${often(many)} in every ${per}.` : ''}`;

// ---- the road ---------------------------------------------------------------------------------
/** Short fights: 3 cards in the first round, one more in each, and from the fifth on always 7. */
export const ROAD_HANDS: readonly number[] = [3, 4, 5, 6, 7, 7, 7, 7, 7, 7, 7, 7];
/** Three bosses to a stretch, and behind the third a treasure. */
const STRETCH = 3;
/** The most life you can have, with this many bosses beaten. */
export const lifeWith = (kit: Kit, beaten = 0): number => ROAD.life + W.heart * howMany(kit, 'heart') + W.acorn * howMany(kit, 'acorn') * beaten;

/**
 * Four roads to choose from, named like the difficulties of the story. The bosses play as they do there at this difficulty
 * (`bossAt`). And one without an end, behind the four (D-179): there they play as on the longest.
 */
export type RoadLevel = Difficulty | 'endless';
export type RoadPlan = {
  /** How many bosses, with the last one. */
  bosses: number;
  /** The bosses get stronger on the way, because you do: the share of the life they have in the story, for the first and for the last. */
  from: number;
  to: number;
  /** How many times as much the points of the last one cost you. The first one's cost what they are worth, and it grows evenly in between. */
  might: number;
};
export const ROADS: Record<RoadLevel, RoadPlan> = {
  easy: { bosses: 6, from: 0.25, to: 0.7, might: 1 },
  medium: { bosses: 9, from: 0.26, to: 1.05, might: 1.2 },
  hard: { bosses: 12, from: 0.25, to: 1.7, might: 1.6 },
  challenge: { bosses: 15, from: 0.22, to: 2.2, might: 2 },
  // `to` and `might`: for the fifteenth, as on the longest road. After it both go on.
  endless: { bosses: Infinity, from: 0.22, to: 2.2, might: 2 },
};
export const ROAD_LEVELS = ['easy', 'medium', 'hard', 'challenge', 'endless'] as const satisfies readonly RoadLevel[];
/** A round of all fifteen, on the endless road. */
export const LAP = 15;
/** How much steeper the endless road gets with every boss after the first fifteen: whatever you have found, it gets there. */
export const STEEPER = 0.008;
/** And so much harder they hit with each of them. */
export const FIERCER = 0.04;
/** The same step from boss to boss, as a share of the one before. Without an end the steps grow, too. */
export function strengthAt({ bosses, from, to }: RoadPlan, beaten: number): number {
  const n = Number.isFinite(bosses) ? bosses : LAP;
  const past = Number.isFinite(bosses) ? 0 : Math.max(0, beaten - (LAP - 1));
  // Step by step, so that C# comes to the very same number.
  let [step, all] = [1, 1];
  for (let i = 0; i < past; i++) { step *= 1 + STEEPER; all *= step; }
  return from * (to / from) ** (beaten / (n - 1)) * all;
}

/** In steps of a tenth, so that it can be said. */
export function mightAt({ bosses, might }: RoadPlan, beaten: number): number {
  const n = Number.isFinite(bosses) ? bosses : LAP;
  let all = 1 + ((might - 1) * beaten) / (n - 1);
  for (let i = LAP; i <= beaten && !Number.isFinite(bosses); i++) all *= 1 + FIERCER;
  return Math.round(10 * all) / 10;
}
/** No life and no blow is bigger than this: far enough away, and every computer can count it. */
export const HUGE = 1e15;

/** Everybody but the last one, from the simplest rules to the meanest. */
const ON_THE_ROAD: readonly BossId[] = ['goblin', 'queen', 'witch', 'crusader', 'golem', 'basilisk', 'hydra', 'kraken', 'sphinx', 'giant', 'dragon', 'lich', 'siren', 'jester'];
const AT_THE_END: BossId = 'wizard';
/** On the two long roads Dax and King Ralf walk along, too (D-201): there are more of them than places. */
const ON_THE_LONG_ROADS: readonly BossId[] = ['goblin', 'queen', 'witch', 'crusader', 'golem', 'basilisk', 'hydra', 'kraken', 'sphinx', 'giant', 'demon', 'dragon', 'king', 'lich', 'siren', 'jester'];
/** The first eight of them come every time, so that the road begins as gently as it did; two of the others stay at home. */
const ALWAYS = 8;
/** How many there were before that. A run that began then goes on with them (`Run.folk` in apps/web/src/road.ts). */
export const FIFTEEN = 15;
/** Everybody who can be met on the Road, as it is now. */
export const ROAD_FOLK: readonly BossId[] = [...ON_THE_LONG_ROADS, AT_THE_END];
/** Is it one of the two long roads, with the new ones on it? `folk`: how many there were when the run began. */
const isLong = (level: RoadLevel, folk: number): boolean => folk > FIFTEEN && (level === 'challenge' || level === 'endless');

/**
 * Who stands where on this road. The list is cut into as many pieces as there are places, and one of each piece is there:
 * so a short road has other bosses every time, and the simple ones still come first. Within a stretch of three they are
 * shuffled, but not on the shortest road, where a stretch is half of the way and a beginner would meet the Hydra first.
 * Who waits at the end is always the same. The endless road is the longest one again and again: from the second `lap` on in
 * any order, but the last of the fifteen stays the last. On the two long ones two of the meaner ones stay at home every time, by lot (D-201).
 */
export function roadOrder(seed: number, level: RoadLevel, lap = 0, folk: number = ROAD_FOLK.length): BossId[] {
  const long = isLong(level, folk);
  const walk = long ? ON_THE_LONG_ROADS : ON_THE_ROAD;
  if (level === 'endless') return lap ? [...shuffle(walk, createRng(roundSeed(roundSeed(seed, 0x20ad), lap))).slice(0, LAP - 1), AT_THE_END] : roadOrder(seed, 'challenge', 0, folk);
  const rng = createRng(roundSeed(seed, 0x20ad));
  const places = ROADS[level].bosses - 1;
  const home = long ? shuffle(walk.slice(ALWAYS), createRng(roundSeed(roundSeed(seed, 0x20ad), 0x4073e))).slice(places - ALWAYS) : [];
  const come = walk.filter((id) => !home.includes(id));
  const cut = (i: number) => Math.round((i * come.length) / places);
  const there = Array.from({ length: places }, (_, i) => shuffle(come.slice(cut(i), cut(i + 1)), rng)[0]!);
  const order: BossId[] = [];
  for (let i = 0; i < places; i += STRETCH) order.push(...(level === 'easy' ? there.slice(i, i + STRETCH) : shuffle(there.slice(i, i + STRETCH), rng)));
  return [...order, AT_THE_END];
}
/** Who stands at this place. Nobody, if the road has ended before it. */
export const roadBossId = (seed: number, level: RoadLevel, beaten: number, folk?: number): BossId | undefined =>
  level === 'endless' ? roadOrder(seed, level, Math.floor(beaten / LAP), folk)[beaten % LAP] : roadOrder(seed, level, 0, folk)[beaten];
/** Does a treasure wait here? After every third boss. */
export const treasureAt = (beaten: number): boolean => beaten > 0 && beaten % STRETCH === 0;

/**
 * The three keepsakes to choose from, after this many wins. Never one that you can't use another of. One that you have
 * already comes twice as often as a new one, so that a bag can grow in one direction. `open`: the roads you had walked to
 * their end when this run began: what was found behind them comes twice as often, too (D-177).
 */
export function roadOffer(seed: number, beaten: number, kit: Kit, level: RoadLevel = 'medium', open: readonly RoadLevel[] = []): KeepsakeId[] {
  const rng = createRng(roundSeed(roundSeed(seed, 0x9f1), beaten));
  const treasure = treasureAt(beaten);
  const pool = KEEPSAKES.filter((k) => !!k.treasure === treasure && !(k.finite && level === 'endless') && (!k.behind || open.includes(k.behind)) && howMany(kit, k.id) < mostOf(k.id, level));
  return [...new Set(shuffle(pool.flatMap(({ id, behind }) => (behind || (kit.includes(id) && !treasure) ? [id, id] : [id])), rng))].slice(0, 3);
}

/** In fives, and in bigger steps where it gets long: nobody needs to know the last digit of a million. */
function roundLife(life: number): number {
  life = Math.min(HUGE, life);
  let unit = 5;
  while (life / unit > 20_000) unit *= 10;
  return Math.min(HUGE, Math.max(5, Math.round(life / unit) * unit));
}
/** On the Road every guest of King Ralf's who misses a bid costs him the fortieth part of his life: in the story it is 4 of 165. */
const SHAME = 40;
/** The rule in the words for the Road, whatever the look calls it. */
export const shameHere = (text: string): string => text.replace(/costs him \d+ life/, 'costs him a fortieth of his life');
/** The boss as it stands at this place of the road. `you`: the life you bring, and the most you can have. */
export function roadBoss(id: BossId, beaten: number, kit: Kit, level: RoadLevel, folk: number = ROAD_FOLK.length): Boss {
  const known = bossOnRoad(id, isLong(level, folk));
  const boss = bossAt(known, level === 'endless' ? 'challenge' : level);
  const strength = strengthAt(ROADS[level], beaten) * (kit.includes('thumb') ? 2 / 3 : 1);
  const might = mightAt(ROADS[level], beaten);
  const life = { you: lifeWith(kit, beaten), boss: roundLife(known.life.boss * strength) };
  return {
    ...boss,
    ...(might > 1 ? { might } : {}),
    rounds: ROAD_HANDS.length,
    life,
    options: { ...boss.options, hands: ROAD_HANDS },
    // The fire starts at five cards, as in the story; here that is the third round.
    ...(boss.fierceFrom === undefined ? {} : { fierceFrom: ROAD_HANDS.indexOf(boss.fierceFrom) + 1, twists: boss.twists.map((t) => ({ ...t, text: t.text.replace(`round ${boss.fierceFrom}`, `round ${ROAD_HANDS.indexOf(boss.fierceFrom!) + 1}`) })) }),
    // His life grows on the way, and what a guest costs him grows with it.
    ...(boss.shame ? { shame: Math.max(1, Math.round(life.boss / SHAME)), twists: boss.twists.map((t) => ({ ...t, text: shameHere(t.text) })) } : {}),
  };
}

/** What a song can put to sleep: what does its work when a round is over, and is not gone for good without it. */
const lulled = (id: KeepsakeId): boolean => { const k = keepsake(id); return k.kind !== 'eye' && !k.use && !['heart', 'basket', 'candle', 'thumb', 'acorn', 'feather'].includes(id); };
/** The keepsake that does nothing in this round of the fight (`Boss.lulls`), all of its kind. It is known as soon as the cards are dealt. */
export function asleep(boss: Boss, seed: number, round: number, kit: Kit): KeepsakeId | null {
  const some = boss.lulls ? KEEPSAKE_IDS.filter((id) => kit.includes(id) && lulled(id)) : [];
  return some[Math.floor(createRng(roundSeed(roundSeed(seed, 0x511), round))() * some.length)] ?? null;
}

// ---- the cards --------------------------------------------------------------------------------
const YOUR_SEAT = 0;
/** How little a card is worth in your hand: the lowest number that isn't trump first, then trumps. */
const worth = (c: Card, trump: Suit | null): number => (c.kind === 'jester' ? 0 : c.kind === 'wizard' ? 1e4 : c.rank + (c.suit === trump ? 100 : 0));
function lowest(cards: readonly Card[], trump: Suit | null): Card | undefined {
  return cards.filter((c) => c.kind !== 'wizard').sort((a, b) => worth(a, trump) - worth(b, trump))[0];
}

/** The Crown takes the place of your lowest card. Without a trump it brings its own colour along. */
function crownIn(s: GameState): GameState {
  const unseen = new Set(s.hidden?.[YOU_ID] ?? []);
  const hand = s.hands[YOU_ID]!.filter((c) => !isCrown(c));
  // Half-blind: one of those you see, so that nothing is given away about the others; only Sorcerers there: one you don't.
  const out = lowest(hand.filter((c) => !unseen.has(c.id)), s.trump.suit) ?? lowest(hand, s.trump.suit);
  if (!out) return s; // nothing but Sorcerers: there is no low card
  // Without a trump: the colour you hold most of (of two, the one with the higher cards).
  const most = () => {
    const by = new Map<Suit, number>();
    for (const c of hand) if (c.kind === 'number' && c.id !== out.id) by.set(c.suit, (by.get(c.suit) ?? 0) + 100 + c.rank);
    return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (out.kind === 'number' ? out.suit : 'hearts');
  };
  const suit = s.trump.suit ?? most();
  const crown: NumberCard = { id: CROWN, kind: 'number', suit, rank: s.config.deck.maxRank + 1 };
  return unhide({
    ...s,
    hands: { ...s.hands, [YOU_ID]: hand.map((c) => (c.id === out.id ? crown : c)) },
    trump: s.trump.suit ? s.trump : { ...s.trump, suit, eachTrickLead: false },
  });
}
/** After every deal. Under chaos the hands move on once more before anybody plays: the Crown waits for that (`handsMoved`). */
const dealt = (s: GameState, kit: Kit): GameState => (kit.includes('crown') && !modifiersNow(s).chaos ? crownIn(s) : s);
/** The table after any move of the card game: under chaos the Crown comes into the hand you play. */
export function handsMoved(s: GameState, kit: Kit): GameState {
  const now = s.phase === 'playing' && Object.keys(s.handFrom ?? {}).length > 0 && !s.currentTrick.length && !s.completedTricks.length;
  return now && kit.includes('crown') && !s.hands[YOU_ID]!.some(isCrown) ? crownIn(s) : s;
}

/** The table of a fight, with the first cards dealt. */
export function createRoadFight(boss: Boss, players: { id: PlayerId; name: string }[], seed: number, kit: Kit): GameState {
  const firstDealer = kit.includes('chair') ? YOUR_SEAT : Math.floor(createRng(roundSeed(seed, 0))() * players.length);
  const config = createConfig({ playerCount: players.length, firstDealer, ...boss.options });
  return dealt(createGame({ players, config, seed }), kit);
}
/** The next deal. `risen`: the last boss has risen again, and brings its new rules with it. */
export function nextRoadRound(boss: Boss, s: GameState, kit: Kit, risen: boolean): ActionResult {
  const extra = risen ? boss.rises?.modifiers : undefined;
  const n = s.players.length;
  const r = applyAction({
    ...s,
    ...(extra ? { config: { ...s.config, modifiers: { ...s.config.modifiers!, ...extra } } } : {}),
    ...(kit.includes('chair') ? { dealerIndex: (YOUR_SEAT - 1 + n) % n } : {}),
  }, { type: 'startNextRound' });
  return r.ok ? { ok: true, state: dealt(r.state, kit) } : r;
}

// ---- what you use yourself --------------------------------------------------------------------
/** What was chosen: a player, a card of yours, one more / one less, or a colour. */
export type PowerChoice = { target?: PlayerId; cardId?: string; delta?: number; suit?: Suit };

/** Is this the moment for it? (Whether it was used already is for the run to know.) What may be done after a round: `roadBattle`. */
export function powerFits(s: GameState, id: KeepsakeId): boolean {
  const mine = s.bids[YOU_ID] === null || s.bids[YOU_ID] === undefined;
  switch (keepsake(id).use) {
    case 'any': return (s.phase === 'bidding' || s.phase === 'adjustBids' || s.phase === 'playing') && s.players.some((p) => p.id !== YOU_ID && s.hands[p.id]!.length > 0);
    // On your turn only: while the others think, the cards they think about must not change.
    case 'beforeBid': return s.phase === 'bidding' && mine && s.players[s.turnIndex]?.id === YOU_ID;
    case 'afterBids': {
      const own = !Object.keys(s.handFrom ?? {}).length; // under chaos you play for somebody else's bid
      return own && s.phase === 'playing' && s.hands[YOU_ID]!.length === cardsInRound(s.config, s.round) && s.players[s.turnIndex]?.id === YOU_ID;
    }
    default: return false;
  }
}

/** The table after a power that touches the cards or the bids; null if that can't be done. (The Spyglass changes nothing: `roadView`.) `before`: how often it was used in this round already. */
export function usePower(s: GameState, id: KeepsakeId, choice: PowerChoice, kit: Kit, before = 0): GameState | null {
  if (!powerFits(s, id)) return null;
  const next = clone(s);
  const hand = next.hands[YOU_ID]!;
  const at = hand.findIndex((c) => c.id === choice.cardId);
  switch (id) {
    case 'spyglass': return choice.target !== YOU_ID && s.players.some((p) => p.id === choice.target) ? s : null;
    case 'sleeve': {
      // The card that shows trump stays where it is.
      const from = next.stock.findIndex((c) => c.id !== next.trump.card?.id);
      if (at < 0 || from < 0 || isCrown(hand[at]!)) return null;
      // Yours goes under the deck, or a second sleeve would only bring it back.
      const [top] = next.stock.splice(from, 1);
      next.stock.push(hand[at]!);
      hand[at] = top!;
      return unhide(next);
    }
    case 'fingers': {
      const theirs = next.hands[BOSS_ID]!;
      if (at < 0 || !theirs.length || isCrown(hand[at]!)) return null;
      const best = theirs.map((c, i) => [worth(c, next.trump.suit), i] as const).sort((a, b) => b[0] - a[0])[0]![1];
      [hand[at], theirs[best]] = [theirs[best]!, hand[at]!];
      return unhide(next);
    }
    case 'thoughts': {
      const bid = (next.bids[YOU_ID] ?? 0) + (choice.delta ?? 0);
      if (Math.abs(choice.delta ?? 0) !== 1 || bid < 0 || bid > tricksInRound(next.config, next.round)) return null;
      next.bids[YOU_ID] = bid;
      return next;
    }
    case 'sand': {
      // The same round with another seed, and a second handful with yet another one; the seed of the fight stays, so that the rounds after it are as they were.
      let seed = roundSeed(next.seed, 0x5a4d);
      for (let i = 0; i < before; i++) seed = roundSeed(seed, 0x5a4d);
      const r = applyAction({ ...next, phase: 'roundOver', round: next.round - 1, dealerIndex: (next.dealerIndex - 1 + next.players.length) % next.players.length, seed }, { type: 'startNextRound' });
      if (!r.ok) return null;
      // The wheel has been spun for this round: it doesn't turn again. What it says about the cards goes for the new ones, too.
      const again = { ...r.state, wild: next.wild ?? null };
      return dealt({ ...again, hidden: hideCards(again), seed: next.seed }, kit);
    }
    case 'vane': {
      const suit = deckSuits(next.config.deck).find((x) => x === choice.suit);
      if (!suit || suit === next.trump.suit) return null;
      next.trump = { ...next.trump, suit, decidedBy: 'you', eachTrickLead: false };
      // The Crown is always of the trump colour.
      next.hands[YOU_ID] = hand.map((c) => (isCrown(c) ? { ...c, suit } as NumberCard : c));
      return next;
    }
    default: return null;
  }
}
/** Half-blind: a card that has changed hands is no longer one of the face-down ones. */
function unhide(s: GameState): GameState {
  if (!s.hidden || !Object.keys(s.hidden).length) return s;
  return { ...s, hidden: Object.fromEntries(Object.entries(s.hidden).map(([p, ids]) => [p, ids.filter((c) => s.hands[p]!.some((x) => x.id === c))])) };
}

/** What your keepsakes let you see: some cards of the others, laid open beside their plates. */
export function roadView(view: PlayerView, s: GameState, kit: Kit, spied: PlayerId | null): PlayerView {
  if (view.phase === 'roundOver' || view.phase === 'gameOver' || view.phase === 'duel') return view;
  const open: Record<PlayerId, Card[]> = { ...view.othersHidden };
  for (const p of s.players) {
    if (p.id === YOU_ID) continue;
    const hand = s.hands[p.id] ?? [];
    const best = p.id === BOSS_ID ? [...hand].sort((a, b) => worth(b, s.trump.suit) - worth(a, s.trump.suit)).slice(0, howMany(kit, 'keyhole')) : [];
    const known = new Set([...(open[p.id] ?? []), ...best, ...(kit.includes('hat') ? hand.filter((c) => c.kind === 'wizard') : [])].map((c) => c.id));
    const seen = p.id === spied ? hand : hand.filter((c) => known.has(c.id));
    if (seen.length) open[p.id] = seen;
  }
  return { ...view, othersHidden: open };
}

// ---- the fight --------------------------------------------------------------------------------
/** How you come to a fight. */
export type RoadStart = { life: number; beads: number; /** Candles that have burnt down. */ burnt: number; beaten: number; /** Of the fight: whom the Siren sings to sleep. */ seed: number };
/** A round that is over. `tricks`: what the result doesn't say. `coin`: how it fell. `undone`: the hourglass was turned. `taken`: you leave it at that. */
export type RoadRound = { result: RoundResult; tricks: readonly CompletedTrick[]; coin?: 'double' | 'nothing'; undone?: boolean; taken?: boolean };

/** What a keepsake did in a round. */
/** What a keepsake did in a round. `times`: it multiplied your blow. */
export type Deed = { id: KeepsakeId; hit?: number; times?: number; hurt?: number; heal?: number; text?: string };
export type RoadBlows = Blows & {
  /** What you got back. */
  mended: number;
  deeds: Deed[];
  /** What your bid itself hit for, before the keepsakes; and what the boss's own missed bid cost it. */
  base?: number;
  /** Two against two: what your partner's points hit for. */
  mate?: number;
  slip?: number;
  /** What the boss's own rules did: how much bounced off it, what its steps cost you, and what slept through the round. */
  bounced?: number;
  stomped?: number;
  asleep?: KeepsakeId;
  /** This one is the coin or the hourglass, after the round itself. */
  after?: 'double' | 'nothing' | 'undone';
};
export type RoadBattle = Omit<Battle, 'blows'> & {
  blows: RoadBlows[];
  /** For the next fight. */
  beads: number;
  burnt: number;
  /** Phoenix Feathers burnt in this one. */
  ashes: number;
  /** What can still be done about the last round. */
  can: ('coin' | 'hourglass')[];
  /** Your life has run out, unless you do one of these. */
  lastChance: boolean;
};

/** How your own bid went. Under chaos you play for the bid that came with your cards. */
export function yourRound(r: RoundResult): { bid: number; won: number } {
  return { bid: r.bids[r.handFrom?.[YOU_ID] ?? YOU_ID] ?? 0, won: r.tricksWon[YOU_ID] ?? 0 };
}

type Moment = {
  bid: number; won: number; bossBid: number; bossMissed: boolean;
  /** Everybody at the table but you who missed their bid. */
  others: number;
  /** Tricks you won with a 1 to 6, Jesters and Sorcerers you played, and whether the first trick, the last and the Crown's were yours. */
  small: number; jesters: number; sorcerers: number; first: boolean; last: boolean; crown: boolean;
  /** All bids together are as many as the tricks. */
  even: boolean;
  /** What the round is worth to you by the card game, and what the boss's side makes and loses. `guests`: what those at its table cost it. */
  yours: number; doubled: boolean; gain: number; loss: number; guests?: number;
  /** Two against two: what your partner scores or loses, already halved. `yours` is halved then, too, and `part` says so: 0.5. */
  mate?: number; part?: number;
  /** Under chaos you play for somebody else's bid: too few tricks cost them their points, not you. */
  passed?: boolean;
  /** What the boss's steps cost you, and how much every blow counts. */
  stomp: number; factor: number;
  life: number; max: number; beads: number; bossMax: number;
  /** Rounds of this fight before this one (those that never happened don't count), and missed bids that a net was there for. */
  past: number; missed: number;
  beaten: number;
};
type Outcome = { /** By the card game alone. */ base: number; hit: number; hurt: number; heal: number; own: number; /** All that multiplied the blow, as one factor. */ times: number; kept: boolean; /** Off by one, with a Steady Hand: neither kept nor missed. */ near: boolean; deeds: Deed[] };

/** One round with everything you carry. `own`: the part of `hurt` that is your own missed bid. */
export function roadRound(kit: Kit, m: Moment): Outcome {
  const deeds: Deed[] = [];
  const n = (id: KeepsakeId) => howMany(kit, id);
  const has = (id: KeepsakeId) => kit.includes(id);
  const kept = m.bid === m.won;
  const near = !kept && has('steady') && Math.abs(m.bid - m.won) === 1;
  const dry = m.past === 0 && has('umbrella');
  let yours = m.yours;
  let most = 0;
  const part = (m.doubled ? 2 : 1) * (m.part ?? 1);
  // Your partner's points hit with yours, and their missed bid hurts you; only yours is one that a keepsake forgives.
  const [help, harm] = [Math.max(0, m.mate ?? 0), Math.max(0, -(m.mate ?? 0))];
  let base = Math.max(0, yours);
  if (near) {
    const half = Math.round((scoreForRound(m.bid, m.bid) / 2) * part);
    // What the missed bid has cost you comes back.
    if (!(m.passed && m.won < m.bid)) yours -= scoreForRound(m.bid, m.won) * part;
    base = Math.max(0, yours);
    yours += half;
    most = Math.max(0, yours) - base;
    if (most > 0) deeds.push({ id: 'steady', hit: most });
  }
  let hit = Math.max(0, yours) + help;
  let own = Math.max(0, -yours);
  let heal = 0;
  let times = 1;
  /** `much`: for each of them. */
  const strike = (id: KeepsakeId, much: number) => { const all = Math.round(much * n(id)); if (all > 0) { hit += all; most = Math.max(most, all); deeds.push({ id, hit: all }); } };
  const mend = (id: KeepsakeId, much: number) => { if (has(id) && much > 0) { heal += much * n(id); deeds.push({ id, heal: much * n(id) }); } };
  if (kept) {
    strike('stone', W.stone);
    if (m.bid === 0) strike('purse', W.purse);
    if (m.bid % 2) strike('sock', W.sock);
    strike('horn', W.horn * m.bid);
    strike('beads', W.beads * (m.beads + 1));
    if (m.even) strike('chair', W.chair);
    strike('snowball', W.snowball * m.beaten);
    strike('bear', Math.floor(m.life / W.bear));
    mend('soup', W.soup);
  } else if (!near) {
    if (own > 0 && has('paper')) { const more = Math.round((own / 2) * n('paper')); own += more; deeds.push({ id: 'paper', hurt: more }); }
    // Under the umbrella there is nothing to catch.
    if (own > 0 && !dry && m.missed < n('net')) { deeds.push({ id: 'net', hurt: -own }); own = 0; }
    strike('plates', W.plates);
  }
  strike('magpie', W.magpie * m.won);
  if (m.first) strike('bird', W.bird);
  if (m.last) strike('word', W.word);
  strike('folk', W.folk * m.small);
  strike('rattle', W.rattle * m.jesters);
  strike('hat', W.hat * m.sorcerers);
  if (m.crown) strike('crown', W.crown);
  if (m.bossMissed) strike('salt', W.salt);
  strike('cat', W.cat * m.others);
  if (m.won === 0) mend('slippers', W.slippers);
  mend('herbs', W.herbs);
  let hurt = own + harm + m.gain + m.stomp;
  const brittle = has('glass') ? Math.round(hurt * W.brittle ** n('glass')) - hurt : 0;
  hurt += brittle;
  /** So much less of it. */
  const ward = (id: KeepsakeId, less: number) => { if (has(id) && less > 0) { hurt -= less; deeds.push({ id, hurt: -Math.round(less) }); } };
  if (kept) ward('bridge', hurt / 2);
  ward('coat', Math.min(W.coat * n('coat'), hurt));
  ward('lid', hurt - W.lid / m.factor);
  if (dry) { ward('umbrella', hurt); own = 0; }
  strike('hedgehog', hurt / 3);
  if (has('shadow') && most > 0) { hit += most; deeds.push({ id: 'shadow', hit: most }); }
  // Its own missed bid is part of the blow (D-202): multiplied with the rest.
  hit += m.loss;
  // Everything is added up: now it is multiplied (D-176).
  const grow = (id: KeepsakeId, by: number) => { if (has(id) && by > 1 && hit > 0) { times *= by; deeds.push({ id, times: by }); } };
  if (kept) {
    if (m.bid === 0) grow('throne', W.throne ** n('throne'));
    if (m.bid === m.bossBid) grow('mirror', W.mirror ** n('mirror'));
    if (m.life < m.max / 3) grow('rat', W.rat ** n('rat'));
    grow('paper', W.paper ** n('paper'));
    grow('drum', 1 + W.drum * n('drum') * (m.beads + 1));
  }
  grow('boots', 1 + W.boots * n('boots') * m.won);
  grow('star', W.star ** (n('star') * m.sorcerers));
  if (m.past % 2 === 1) grow('jar', W.jar ** n('jar'));
  grow('pack', 1 + W.pack * n('pack') * kit.length);
  grow('shell', W.shell ** n('shell'));
  grow('glass', W.glass ** n('glass'));
  if (brittle > 0) deeds.push({ id: 'glass', hurt: Math.round(brittle) });
  hit = Math.min(HUGE, times > 1 ? Math.round(hit * times) : hit);
  if (has('leech') && hit > 0) mend('leech', Math.min(W.sip, Math.round(hit * W.leech)));
  // What is a share of its life is not multiplied: with a full bag any boss would fall at once.
  const eaten = Math.round(m.bossMax * W.worm * n('worm'));
  if (eaten > 0) deeds.push({ id: 'worm', hit: eaten });
  hit += eaten + (m.guests ?? 0);
  return { base, hit, hurt, heal, own, times, kept, near, deeds };
}

/** What you played to this trick: one card, or two with stacked decks. */
const yourCards = (t: CompletedTrick): Card[] => t.cards.filter((c) => c.playerId === YOU_ID).map((c) => c.card);

/** The fight after these rounds. `toss`: who won the coin toss after a draw. As in the story, but with what you brought and carry. */
export function roadBattle(boss: Boss, start: RoadStart, kit: Kit, rounds: readonly RoadRound[], toss: PlayerId | null = null): RoadBattle {
  const max = { ...boss.life };
  const b: RoadBattle = { you: Math.min(start.life, max.you), boss: max.boss, max, blows: [], winner: null, draw: false, risen: false, beads: start.beads, burnt: start.burnt, ashes: 0, can: [], lastChance: false };
  let missed = 0;
  let turned = 0;
  rounds.forEach(({ result: r, tricks, coin, undone, taken }, i) => {
    if (b.winner || b.draw) return;
    const { bid, won } = yourRound(r);
    const played = tricks.flatMap(yourCards);
    // The cards that have won: with stacked decks one of your two.
    const mine = tricks.filter((t) => t.winner === YOU_ID).map((t) => t.cards[trickWinnerIndex(t.cards, r.trumpSuit)]!.card);
    const sleeps = asleep(boss, start.seed, r.round, kit);
    const awake = sleeps ? kit.filter((k) => k !== sleeps) : kit;
    const stomp = (boss.stomps ?? 0) * (boss.might ?? 1) * Object.entries(r.tricksWon).reduce((n, [id, t]) => n + (isBossSide(id) ? t : 0), 0);
    const sides = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).map(([, d]) => d);
    const share = 1 / Math.max(1, sides.length);
    const factor = boss.fierceFrom !== undefined && r.round >= boss.fierceFrom ? 1.5 : b.risen ? boss.rises!.factor : 1;
    const loss = sides.reduce((a, d) => a + Math.max(0, -d), 0) * share;
    const shamed = (boss.shame ?? 0) * Object.keys(r.bids).filter((id) => id !== YOU_ID && !isBossSide(id) && missedBid(r, id)).length;
    const part = boss.mate ? 0.5 : 1;
    const dry = i === turned && awake.includes('umbrella');
    const o = roadRound(awake, {
      bid, won, bossBid: r.bids[BOSS_ID] ?? -1, bossMissed: Object.keys(r.bids).some((id) => isBossSide(id) && missedBid(r, id)), others: Object.keys(r.bids).filter((id) => id !== YOU_ID && missedBid(r, id)).length,
      small: mine.filter((c) => c.kind === 'number' && c.rank <= 6).length, crown: mine.some(isCrown),
      jesters: played.filter((c) => c.kind === 'jester').length, sorcerers: played.filter((c) => c.kind === 'wizard').length,
      first: tricks[0]?.winner === YOU_ID, last: tricks.at(-1)?.winner === YOU_ID, even: Object.values(r.bids).reduce((a, n) => a + n, 0) === tricks.length,
      yours: (r.scoreDelta[YOU_ID] ?? 0) * part, ...(boss.mate ? { part, mate: (r.scoreDelta[MATE_ID] ?? 0) * part } : {}), doubled: r.wild === 'doublePoints', passed: !!r.handFrom,
      gain: sides.reduce((a, d) => a + Math.max(0, d), 0) * share * (boss.might ?? 1), loss, guests: shamed,
      stomp, factor, life: b.you, max: max.you, bossMax: max.boss, beads: b.beads, past: i - turned, missed, beaten: start.beaten,
    });
    // Stone stops your blows, not what he does to himself (with all that has multiplied it), and not what is eaten away.
    const eaten = o.deeds.find((d) => d.id === 'worm')?.hit ?? 0;
    const bounced = Math.min(boss.armour ?? 0, Math.max(0, o.hit - Math.round(loss * o.times) - shamed - eaten));
    const before = { you: b.you, boss: b.boss, beads: b.beads, missed, burnt: b.burnt, risen: b.risen, ashes: b.ashes };
    const toBoss = Math.min(HUGE, Math.round((o.hit - bounced) * factor));
    const toYou = Math.round(o.hurt * factor);
    /** What is left of both after this much damage to you. */
    const land = (damage: number, more: Partial<RoadBlows>) => {
      b.boss = Math.max(0, before.boss - toBoss);
      b.risen = before.risen;
      b.burnt = before.burnt;
      const mended = Math.min(o.heal, Math.max(0, max.you - before.you + damage));
      const deeds = [...(more.deeds ?? o.deeds)];
      b.you = Math.max(0, before.you + mended - damage);
      const healed = boss.drains && b.boss > 0 ? Math.min(max.boss - b.boss, Math.round(Math.min(o.own * factor, damage))) : 0;
      b.boss += healed;
      const rose = !!boss.rises && !b.risen && b.boss === 0;
      if (rose) {
        b.risen = true;
        b.boss = Math.round(max.boss * boss.rises!.life);
      }
      b.blows.push({ round: r.round, toBoss, toYou: damage, healed, mended, you: b.you, boss: b.boss, ...(rose ? { rose } : {}), ...more, deeds });
    };
    const last = i === rounds.length - 1;
    land(toYou, { ...(o.base ? { base: o.base } : {}), ...(boss.mate && r.scoreDelta[MATE_ID]! > 0 ? { mate: r.scoreDelta[MATE_ID]! * part } : {}), ...(loss ? { slip: loss } : {}), ...(bounced ? { bounced } : {}), ...(shamed ? { shamed } : {}), ...(stomp ? { stomped: Math.round(stomp * factor) } : {}), ...(sleeps ? { asleep: sleeps } : {}) });
    // A string that sleeps neither grows nor breaks, and a net that sleeps or stays dry catches nobody.
    if (sleeps !== 'beads') b.beads = o.kept ? before.beads + 1 : o.near ? before.beads : 0;
    if (!o.kept && !o.near && sleeps !== 'net' && !dry) missed++;
    if (coin) {
      const was = b.blows.at(-1)!;
      land(coin === 'double' ? 2 * toYou : 0, {});
      const now = b.blows.pop()!;
      // On its own: only what the coin has changed.
      b.blows.push({ ...now, bounced: 0, stomped: 0, toBoss: 0, healed: Math.max(0, now.healed - was.healed), mended: 0, toYou: coin === 'double' ? toYou : 0, after: coin, deeds: [{ id: 'coin', ...(coin === 'double' ? { hurt: toYou } : { hurt: -toYou }) }] });
      delete b.blows.at(-1)!.rose;
    }
    if (undone) {
      turned++;
      Object.assign(b, { you: before.you, boss: before.boss, beads: before.beads, burnt: before.burnt, ashes: before.ashes, risen: before.risen });
      missed = before.missed;
      b.blows.push({ round: r.round, toBoss: 0, toYou: 0, healed: 0, mended: 0, you: b.you, boss: b.boss, after: 'undone', deeds: [{ id: 'hourglass', text: 'this round never happened' }] });
    }
    // What can still be done, as long as you haven't left it at that.
    if (last && !taken && !undone) {
      if (kit.includes('coin') && !coin && toYou > 0) b.can.push('coin');
      if (turned < howMany(kit, 'hourglass')) b.can.push('hourglass');
    }
    // The feather first: there is a new one in the next fight, but a candle is gone for good.
    const goOn = (id: KeepsakeId, life: number) => {
      b.you = Math.min(max.you, life);
      const blow = b.blows.at(-1)!;
      blow.you = b.you;
      blow.deeds = [...blow.deeds, { id, text: `you go on with ${b.you}` }];
    };
    if (b.you === 0 && b.ashes < howMany(kit, 'feather') && !(last && b.can.length)) {
      b.ashes++;
      goOn('feather', Math.round(max.you * W.feather));
    }
    if (b.you === 0 && b.burnt < howMany(kit, 'candle') && !(last && b.can.length)) {
      b.burnt++;
      goOn('candle', W.candle);
    }
    if (b.you === 0 && last && b.can.length) b.lastChance = true;
    else if (b.you === 0 && b.boss === 0) b.draw = true;
    else if (b.boss === 0) b.winner = 'you';
    else if (b.you === 0) b.winner = 'boss';
  });
  // Out of rounds: the greater share of life wins.
  if (!b.winner && !b.draw && !b.lastChance && rounds.length >= boss.rounds) {
    const lead = b.you * max.boss - b.boss * max.you;
    if (lead) b.winner = lead > 0 ? 'you' : 'boss';
    else b.draw = true;
  }
  if (b.draw && toss) b.winner = toss === YOU_ID ? 'you' : 'boss';
  return b;
}

/** The coin for this round of this fight: it has fallen before you toss it, so that a reload changes nothing. */
export const tossCoin = (seed: number, round: number): 'double' | 'nothing' => (createRng(roundSeed(roundSeed(seed, 0xc01), round))() < 0.5 ? 'double' : 'nothing');

/** Your life when you go on after a win, with this many bosses beaten now. Won by the toss with nothing left, you get up again. */
export function afterWin(b: RoadBattle, kit: Kit, beaten = 0): number {
  return Math.min(lifeWith(kit, beaten), Math.max(1, b.you) + ROAD.heal + ROAD.basket * howMany(kit, 'basket') + W.acorn * howMany(kit, 'acorn'));
}

// ---- the points (D-178) -------------------------------------------------------------------------
/** What a run is worth, so that two of them can be compared: also when they ended at the same boss. */
export const POINTS = {
  /** For a boss, and so much more for every one before it. A lost fight: for the share of its life that is gone. */
  boss: 100, further: 10, lost: 50,
  /** For every bid you kept, for all your life at the end of a fight you won, and for every round it took less than five. */
  bid: 10, life: 50, fast: 10, rounds: 5,
  /** For the whole road. */
  end: 500,
  /** How much harder the road is. */
  level: { easy: 1, medium: 1.5, hard: 2, challenge: 3, endless: 3 } as Record<RoadLevel, number>,
};
export type Points = { boss: number; bids: number; life: number; fast: number; end: number; times: number; all: number };
/** For one fight, as it stands. `beaten`: before it. */
export function roadPoints(level: RoadLevel, beaten: number, b: RoadBattle, rounds: readonly RoadRound[]): Points {
  const real = rounds.filter((r) => !r.undone);
  const won = b.winner === 'you';
  const boss = won ? POINTS.boss + POINTS.further * beaten : Math.floor(POINTS.lost * (1 - b.boss / b.max.boss));
  const bids = POINTS.bid * real.filter(({ result }) => { const { bid, won } = yourRound(result); return bid === won; }).length;
  const life = won ? Math.round((POINTS.life * b.you) / b.max.you) : 0;
  const fast = won ? POINTS.fast * Math.max(0, POINTS.rounds - real.length) : 0;
  const end = won && beaten + 1 === ROADS[level].bosses ? POINTS.end : 0;
  const times = POINTS.level[level];
  return { boss, bids, life, fast, end, times, all: Math.round((boss + bids + life + fast + end) * times) };
}
/**
 * The stars of a run (D-180): by its points alone, whatever you carry and however much life is left. One for about half the
 * road, two for nearly every run that comes to the end, three for the best quarter of those (docs/BALANCE.md §9). The endless
 * road has no end: there each star is about three times as far as the one before.
 */
export const STARS: Record<RoadLevel, readonly [number, number, number]> = {
  easy: [750, 1500, 1750], medium: [1700, 3300, 3750], hard: [3000, 6000, 6700], challenge: [5500, 11_300, 12_700], endless: [3000, 10_000, 30_000],
};
export const roadStars = (level: RoadLevel, points: number): 0 | 1 | 2 | 3 => STARS[level].filter((n) => points >= n).length as 0 | 1 | 2 | 3;
