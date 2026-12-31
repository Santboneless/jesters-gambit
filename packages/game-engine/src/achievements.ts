// Achievements (D-131): what good, brave or funny play can bring, and what of it a player has. Pure functions; the web app
// keeps the result on the player's device and shows it.
//
// Nothing here is counted up. What is kept is a set: this one is there, and which game brought it. `witness` reads a table as
// it stands (one player's view, nothing else) and puts in what that proves, so a reload, a second tab or the same view
// once more can't add anything twice. Where a number is needed (bids in a row, bosses beaten, days in a row) it comes from
// what is kept anyway: the statistics, the story, the Road.

import { BOSSES, BOSS_ID, MATE_ID, isBossSide } from './boss.ts';
import type { Blows, BossId, Difficulty } from './boss.ts';
import { KEEPSAKES, KEEPSAKE_IDS, ROADS, ROAD_LEVELS, roadStars } from './road.ts';
import type { KeepsakeId, KeepsakeKind, Kit, RoadBlows, RoadLevel } from './road.ts';
import type { BotLevel } from './bot.ts';
import type { ExtremeView } from './extreme.ts';
import { OPPONENTS, countGame } from './stats.ts';
import type { Opponents, Stats } from './stats.ts';
import { cardsPerTrick } from './config.ts';
import { trickWinnerIndex } from './rules.ts';
import type { PlayerId, RoundResult } from './types.ts';
import type { PlayerView } from './view.ts';

/** The additional modes, as the set-up pages have them. */
export const EXTRA_MODES = { halfBlind: 'Half-blind bidding', teams: 'Teams', sideBets: 'Side bets', doubleEdge: 'Double-edged sword', chaos: 'Absolute chaos', wild: "The Jester's wheel", stacked: 'Stacked decks', extreme: 'Sealed Fate' } as const;
export type ExtraMode = keyof typeof EXTRA_MODES;
const MODE_IDS = Object.keys(EXTRA_MODES) as ExtraMode[];
const KIND = new Map(KEEPSAKES.map((k) => [k.id, k.kind]));
const kindOf = (id: KeepsakeId): KeepsakeKind => KIND.get(id)!;
const KEEPSAKE_KINDS = [...new Set(KIND.values())];

/** Bids in a row that are asked for. */
const ROW = 10;
/** Bosses on one Road (D-157; before that a boss run, D-134), on a longer one, and on the one without an end. */
const RUN = 3;
const FAR = 9;
const FURTHER = 20;
/** The bosses of the story but the last one, and how many of them are asked for on the way, and with three stars. */
const SIXTEEN = BOSSES.filter((b) => !b.secret);
const NINE = 9;
const GOLD = 8;
const LAST = BOSSES.find((b) => b.secret)!;
/** Keepsakes: of one kind in one bag, and different ones ever. */
const ALIKE = 7;
const FINDS = 25;

/** On their page they stand in five groups (D-199). */
export const HONOUR_GROUPS = { cards: 'Cards and bids', modes: 'Modes', story: 'Story mode', road: 'The Road', eggs: 'Easter eggs' } as const;
export type HonourGroup = keyof typeof HONOUR_GROUPS;
/** Where one can play, by the names of the menus (D-208). What is said about an achievement never says where it can be had: `where` does. */
export const WHERE = { story: 'Story mode', free: 'Free play', road: 'The Road', daily: 'Daily deal', weekly: 'Weekly challenge', online: 'Multiplayer', sealed: 'Sealed Fate' } as const;
export type Where = keyof typeof WHERE;
type Text = {
  id: string; group: HonourGroup; name: string;
  /** What to do, and nothing else. {boss} is the boss's name, which goes with the theme. */
  how: string;
  /** Where `witness` gives it (test/achievements.test.ts proves it for each of them). None: it is found on a page. */
  where: readonly Where[];
  /** What the table has to be like, if that isn't clear: it stands with the places. */
  when?: string;
  /** Hidden until you have it: all that is said before. */
  hint?: string;
  /** It is about this boss of the story: until you have come to it, nobody says more than that. */
  boss?: BossId;
};
/** Every game of the usual kind; those that aren't battles; and those that somebody sets up. */
const ANY = ['story', 'free', 'road', 'daily', 'weekly', 'online'] as const;
const FOR_POINTS = ['free', 'daily', 'weekly', 'online'] as const;
const SET_UP = ['free', 'online'] as const;
const STORY = ['story'] as const;
const ROADS_ONLY = ['road'] as const;
/** In the order they are shown. Every one of them can be had alone, without a connection and on any day (D-199). */
export const ACHIEVEMENTS = [
  { id: 'start', group: 'cards', name: "Well, it's a start", how: 'Finish your first game.', where: [...ANY, 'sealed'] },
  { id: 'win', group: 'cards', name: 'The crown fits', how: 'Win a game.', where: [...ANY, 'sealed'] },
  { id: 'comeback', group: 'cards', name: 'Never in doubt', how: 'Be last, all on your own, with half of the game behind you, and still win.', where: FOR_POINTS, when: 'From 4 rounds on, and not in teams.' },
  { id: 'dice', group: 'cards', name: 'Pure skill', how: 'Win a coin toss for first place.', where: ANY },
  { id: 'hard', group: 'cards', name: 'They did their best', how: 'Win against three hard bots or more.', where: SET_UP, when: 'Only bots at the table with you.' },
  { id: 'crowd', group: 'cards', name: 'Elbows in', how: 'Win a game with 7 players or more.', where: SET_UP },
  { id: 'clean', group: 'cards', name: 'Word for word', how: 'Meet every single bid of a game.', where: ANY, when: 'From 4 rounds on.' },
  { id: 'row', group: 'cards', name: 'Ten out of ten', how: 'Meet 10 bids in a row, in one game or several.', where: ANY, when: 'Rounds in teams or with absolute chaos are left out.' },
  { id: 'zero', group: 'cards', name: 'Nothing to see here', how: 'Bid 0 with 8 cards or more, and win no trick.', where: ['story', 'free', 'road', 'daily', 'online'] },
  { id: 'five', group: 'cards', name: 'Big words', how: 'Bid 5 or more, and be right.', where: ANY },
  { id: 'all', group: 'cards', name: 'The whole cake', how: 'Say that you will win every trick, and win them all.', where: ANY, when: 'From 3 cards on.' },
  { id: 'only', group: 'cards', name: 'Somebody has to', how: 'Be the only one at the table who meets their bid.', where: ANY, when: 'From 4 players on.' },
  { id: 'everyone', group: 'cards', name: 'Group hug', how: 'Sit at a table where everybody meets their bid.', where: ANY, when: 'From 4 players and 6 cards on.', hint: 'Everybody has a part in this one, and nobody may let you down.' },
  { id: 'last', group: 'cards', name: 'Saved for last', how: 'Meet your bid with the very last trick of a round.', where: ANY, when: 'From 5 cards on.' },
  { id: 'one', group: 'cards', name: 'Small but mean', how: 'Win a trick with a 1.', where: ANY },
  { id: 'robbed', group: 'cards', name: 'The audacity', how: 'See your 13 lose a trick to a trump from 1 to 3.', where: ANY },
  { id: 'served', group: 'cards', name: 'First come, first served', how: 'Play a Sorcerer first, and win a trick with another Sorcerer in it.', where: ANY },
  { id: 'jester', group: 'cards', name: 'The last laugh', how: 'Win a trick with a Jester. It takes a trick full of them.', where: ANY },
  { id: 'hats', group: 'cards', name: 'Hat party', how: 'Sit at the table when 3 Sorcerers or more meet in one trick.', where: ANY, hint: 'Too many hats, too little trick.' },
  { id: 'fools', group: 'cards', name: 'Court of fools', how: 'Sit at the table when 3 Jesters or more meet in one trick.', where: ANY, hint: 'Somebody has invited too many of them.' },
  { id: 'giant', group: 'cards', name: 'Giant killer', how: 'Win a trick with a 1 while a 13 lies in it.', where: ANY, hint: 'The smallest is not afraid of the biggest.' },
  { id: 'wedding', group: 'cards', name: 'Royal wedding', how: 'See the 11 and the 12 of the same colour in one trick.', where: ANY, hint: 'Two of the same colour, and they are made for each other.' },
  { id: 'modes', group: 'modes', name: 'A bit of everything', how: 'Finish a game of every additional mode.', where: ['free', 'weekly', 'online', 'sealed'] },
  { id: 'mix', group: 'modes', name: 'Rules? What rules?', how: 'Win a game with three additional modes at once, or more.', where: SET_UP },
  { id: 'bets', group: 'modes', name: 'I had a feeling', how: 'Win 3 side bets in one game.', where: ['story', 'free', 'road', 'weekly', 'online'], when: 'Where there are side bets.' },
  { id: 'sealed', group: 'modes', name: 'Signed and sealed', how: 'Take 3 seals or more, and end the round without a single one, not even a black one.', where: ['online', 'sealed'] },
  { id: 'boss', group: 'story', name: 'No hard feelings', how: 'Beat a boss of the story.', where: STORY },
  { id: 'nine', group: 'story', name: 'Nine down', how: 'Beat nine bosses of the story.', where: STORY },
  { id: 'sixteen', group: 'story', name: 'Nobody left to beat', how: 'Beat all sixteen bosses of the story.', where: STORY },
  { id: 'secret', group: 'story', name: 'A new head for the hat', how: 'Beat the one who came after the sixteen.', where: STORY, hint: 'Beat all sixteen bosses, and stay in your seat.' },
  { id: 'quick', group: 'story', name: 'In and out', how: 'Beat a boss of the story in 4 rounds or less.', where: STORY },
  { id: 'promise', group: 'story', name: 'Flawless, thank you', how: 'Beat a boss of the story without missing a single bid.', where: STORY },
  { id: 'thread', group: 'story', name: 'Barely a pulse', how: 'Beat a boss of the story with 5 life or less left.', where: STORY },
  { id: 'hundred', group: 'story', name: 'Mind your head', how: 'Do 100 damage or more to a boss of the story in one blow.', where: STORY },
  { id: 'revenge', group: 'story', name: 'Sixth time lucky', how: 'Beat a boss of the story that has beaten you 5 times.', where: STORY },
  { id: 'stars', group: 'story', name: 'Hardly a scratch', how: 'Beat a boss of the story with three stars.', where: STORY, when: 'On Hard or Challenge.' },
  { id: 'gold', group: 'story', name: 'Stargazer', how: 'Beat eight bosses of the story with three stars.', where: STORY, when: 'At any difficulty.' },
  { id: 'hardway', group: 'story', name: 'The hard way', how: 'Beat all sixteen bosses of the story on Hard or Challenge.', where: STORY },
  { id: 'broth', group: 'story', name: 'Eat up', boss: 'witch', how: 'Beat {boss}, and make her win 3 tricks or more in a round for which she bid 0.', where: STORY },
  { id: 'heads', group: 'story', name: 'Three sore heads', boss: 'hydra', how: 'Beat {boss}, and in one round all three of them miss their bids.', where: STORY },
  { id: 'fire', group: 'story', name: 'Hot, hot, hot', boss: 'dragon', how: 'Do 90 damage or more to {boss} in one blow.', where: STORY },
  { id: 'sword', group: 'story', name: 'Nice try, Sir', boss: 'crusader', how: 'Beat {boss}, and meet a bid that somebody else had pushed.', where: STORY },
  { id: 'mates', group: 'story', name: 'Better together', boss: 'demon', how: 'Beat {boss}, and you and your partner both meet your bids 3 rounds in a row.', where: STORY },
  { id: 'guests', group: 'story', name: 'The soup was cold', boss: 'king', how: 'Beat {boss}, and in one round 3 of his 5 guests or more miss their bids.', where: STORY },
  { id: 'dry', group: 'story', name: 'Nothing to drink', boss: 'lich', how: 'Beat {boss} without giving him any life back.', where: STORY },
  { id: 'encore', group: 'story', name: 'And stay down', how: 'Beat the one who rises again in the first round after he has risen.', where: STORY, hint: 'Somebody in the story gets up again. Not for long, please.' },
  { id: 'single', group: 'road', name: 'One and done', how: 'On the Road, win a fight in a single round.', where: ROADS_ONLY },
  { id: 'run', group: 'road', name: 'Just one more', how: 'Beat 3 bosses on one Road.', where: ROADS_ONLY },
  { id: 'road', group: 'road', name: 'No time to sit down', how: 'Beat nine bosses on one Road.', where: ROADS_ONLY },
  { id: 'walked', group: 'road', name: 'Are we there yet?', how: 'Walk a Road to its end, past the last boss.', where: ROADS_ONLY },
  { id: 'fifteen', group: 'road', name: 'All of them', how: 'Walk the longest Road to its end: fifteen bosses, on Challenge.', where: ROADS_ONLY },
  { id: 'endless', group: 'road', name: 'Further than the map', how: 'Beat 20 bosses on the endless road.', where: ROADS_ONLY },
  { id: 'laurels', group: 'road', name: 'Worth the walk', how: 'End a Road with three stars.', where: ROADS_ONLY },
  { id: 'norest', group: 'road', name: 'Sleep is for later', how: 'Walk a Road to its end without a single rest.', where: ROADS_ONLY },
  { id: 'noshield', group: 'road', name: 'Who needs a coat?', how: 'Walk a Road to its end without a keepsake that protects you.', where: ROADS_ONLY },
  { id: 'close', group: 'road', name: 'All according to plan', how: 'On the Road, win a fight with 10 life or less left.', where: ROADS_ONLY },
  { id: 'candle', group: 'road', name: 'Not dead yet', how: 'Let a Second Candle or a Phoenix Feather burn for you, and still win the fight.', where: ROADS_ONLY },
  { id: 'coinsave', group: 'road', name: 'I knew it', how: 'With no life left, toss for Double or Nothing, and get nothing.', where: ROADS_ONLY },
  { id: 'coinloss', group: 'road', name: 'Double, of course', how: 'Lose a fight to Double or Nothing that you would have survived without it.', where: ROADS_ONLY, hint: 'The coin has no favourites.' },
  { id: 'times', group: 'road', name: 'Do the maths', how: 'On the Road, multiply one of your blows by 5 or more.', where: ROADS_ONLY },
  { id: 'thousand', group: 'road', name: 'What was that?', how: 'On the Road, do 1,000 damage or more in one blow.', where: ROADS_ONLY },
  { id: 'alike', group: 'road', name: 'A theme of its own', how: 'Carry 7 keepsakes of one kind on one Road.', where: ROADS_ONLY },
  { id: 'found', group: 'road', name: 'Deep pockets', how: 'Find 25 different keepsakes, on as many Roads as you like.', where: ROADS_ONLY },
  // Easter eggs (D-195): no game brings them, they are found on the pages (`find`).
  { id: 'tickled', group: 'eggs', name: 'That tickles!', how: 'Tap the big name of the game until somebody comes out.', where: [], hint: 'The name of the game is ticklish.' },
  { id: 'knock', group: 'eggs', name: 'Nobody home', how: 'Knock three times on the castle wall beside a page.', where: [], hint: 'There is somebody behind the castle wall. Be polite.' },
  { id: 'magic', group: 'eggs', name: 'The magic word', how: 'Give the magic word as your name: abracadabra.', where: [], hint: 'The game asks who you are. Say what a magician says.' },
  { id: 'poke', group: 'eggs', name: 'Curiosity wins', how: 'Poke a secret until it gives up.', where: [], hint: 'Do not touch this one. Really.' },
] as const satisfies readonly Text[];
export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];
export type Achievement = Text & { id: AchievementId };
/** The same list, with all that an entry can have. */
export const HONOURS: readonly Achievement[] = ACHIEVEMENTS;
/** Easter eggs on the pages (D-195). */
export const FOUND = ['tickled', 'knock', 'magic', 'poke'] as const satisfies readonly AchievementId[];
export type FoundId = (typeof FOUND)[number];
/** What has to be typed as a name for `magic`. */
export const MAGIC_WORD = 'abracadabra';

// ---- what is kept -----------------------------------------------------------------------------
export type Achieved = {
  /** The game that brought it; '' if it was proven by what had been saved before. (Names nobody knows here come from a newer version.) */
  have: Readonly<Record<string, string>>;
  /** The modes that were played to the end. */
  modes: readonly ExtraMode[];
  /** The keepsakes that were ever in your bag. */
  found: readonly KeepsakeId[];
};
export const nothingYet = (): Achieved => ({ have: {}, modes: [], found: [] });

/** Reads what was kept, leaving out what is damaged. */
export function readAchieved(saved: string | null): Achieved {
  let raw: { have?: unknown; modes?: unknown; found?: unknown } | null;
  try { raw = JSON.parse(saved ?? 'null') as typeof raw; } catch { raw = null; }
  const have = raw && typeof raw === 'object' && raw.have && typeof raw.have === 'object' && !Array.isArray(raw.have) ? raw.have : {};
  const modes = raw && typeof raw === 'object' && Array.isArray(raw.modes) ? (raw.modes as unknown[]) : [];
  const found = raw && typeof raw === 'object' && Array.isArray(raw.found) ? (raw.found as unknown[]) : [];
  return { have: Object.fromEntries(Object.entries(have).filter((e): e is [string, string] => typeof e[1] === 'string')), modes: MODE_IDS.filter((m) => modes.includes(m)), found: KEEPSAKE_IDS.filter((k) => found.includes(k)) };
}

/** Which ones you have, in their order. `from`: only those that this game brought. */
export const achieved = (a: Achieved, from?: string): AchievementId[] =>
  ACHIEVEMENTS.map((x) => x.id).filter((id) => Object.hasOwn(a.have, id) && (from === undefined || a.have[id] === from));

/** One that you have, or had while it was on the list (D-199): whatever it has opened stays open. */
export const everHad = (a: Achieved, id: string): boolean => Object.hasOwn(a.have, id);

/** The same object if none of it is new. */
function put(a: Achieved, ids: Iterable<AchievementId>, game: string, modes: readonly ExtraMode[] = [], kit: readonly KeepsakeId[] = []): Achieved {
  const fresh = [...new Set(ids)].filter((id) => !Object.hasOwn(a.have, id));
  const more = modes.filter((m) => !a.modes.includes(m));
  const things = kit.filter((k) => !a.found.includes(k));
  if (!fresh.length && !more.length && !things.length) return a;
  return { have: { ...a.have, ...Object.fromEntries(fresh.map((id) => [id, game])) }, modes: MODE_IDS.filter((m) => a.modes.includes(m) || more.includes(m)), found: things.length ? KEEPSAKE_IDS.filter((k) => a.found.includes(k) || things.includes(k)) : a.found };
}

// ---- what was saved before --------------------------------------------------------------------
/** What other parts of the game keep. */
export type Past = {
  stats: Stats;
  /** Story mode: the stars of every boss at every difficulty, and how often it has beaten you. */
  story: Partial<Record<BossId, { stars: Partial<Record<Difficulty, number>>; losses?: number }>>;
  /** Days in a row with the daily deal: up to now, and the most there ever were. */
  streak: { now: number; best: number };
  /** The daily deals that are still known. */
  days: readonly { hits: number; rounds: number }[];
  /** The most bosses beaten on one Road, and the Roads that were walked to the end (D-162). */
  run?: number;
  walked?: readonly RoadLevel[];
  /** The best run on each of the roads, whole or not. */
  best?: Partial<Record<RoadLevel, { bosses: number; points: number }>>;
};

const beaten = (past: Past, id: BossId) => Object.values(past.story[id]?.stars ?? {}).some((n) => n > 0);
/** Of the sixteen: beaten at all, on Hard or Challenge, and of all seventeen with three stars. */
const mainBosses = (past: Past) => SIXTEEN.filter((b) => beaten(past, b.id)).length;
const theHardWay = (past: Past) => SIXTEEN.filter((b) => (['hard', 'challenge'] as const).some((d) => (past.story[b.id]?.stars[d] ?? 0) > 0)).length;
const golden = (past: Past) => BOSSES.filter((b) => Object.values(past.story[b.id]?.stars ?? {}).some((n) => n >= 3)).length;

/** What that proves. Not more: that a bid of 0 came true doesn't say with how many cards. */
export function proven(past: Past): AchievementId[] {
  const { stats, days } = past;
  const bosses = BOSSES.filter((b) => beaten(past, b.id));
  const all = OPPONENTS.map((o) => stats[o]);
  const is: Partial<Record<AchievementId, boolean>> = {
    start: all.some((t) => t.games > 0) || bosses.length > 0 || past.streak.best > 0 || days.length > 0,
    win: all.some((t) => t.wins > 0) || bosses.length > 0,
    clean: days.some((d) => d.rounds >= 4 && d.hits === d.rounds),
    row: stats.longestRow >= ROW,
    boss: bosses.length > 0,
    nine: mainBosses(past) >= NINE,
    sixteen: mainBosses(past) === SIXTEEN.length,
    gold: golden(past) >= GOLD,
    hardway: theHardWay(past) === SIXTEEN.length,
    secret: bosses.includes(LAST),
    stars: BOSSES.some((b) => (past.story[b.id]?.stars.hard ?? 0) >= 3 || (past.story[b.id]?.stars.challenge ?? 0) >= 3),
    run: (past.run ?? 0) >= RUN,
    road: (past.run ?? 0) >= FAR,
    walked: !!past.walked?.length,
    fifteen: !!past.walked?.includes('challenge'),
    endless: (past.best?.endless?.bosses ?? 0) >= FURTHER,
    laurels: ROAD_LEVELS.some((l) => roadStars(l, past.best?.[l]?.points ?? 0) === 3),
  };
  return ACHIEVEMENTS.map((a) => a.id).filter((id) => is[id]);
}
/** An easter egg was found on a page: no game brought it. The same object if it was there before. */
export const find = (a: Achieved, id: FoundId): Achieved => put(a, [id], '');
export const catchUp = (a: Achieved, past: Past): Achieved => put(a, proven(past), '');

// ---- a table ----------------------------------------------------------------------------------
/** One look at the table you sit at. */
export type Seen = {
  /** Different for every game, the same for this one after a reload. */
  id: string;
  against: Opponents;
  view: PlayerView | ExtremeView;
  /** The bots at the table in the order of their seats, not those that stand in for somebody. */
  bots?: readonly BotLevel[];
  /** Rounds in which a bot played for you while you were away: nothing in them is yours. */
  botRounds?: readonly number[];
  /**
   * Story mode, or a fight on the Road. `stars`: null while the battle goes on, 0 if it is lost. `fight`: the battle as it
   * stands, from `battleState` or `roadBattle`. `run`: only on the Road, whose bosses are others than those of the story.
   */
  battle?: { boss: BossId; level: Difficulty; stars: number | null; fight?: FightSeen; run?: RunSeen };
};
/** What counts of a battle: your life, and what every round did. On the Road also what the coin, the hourglass and the keepsakes did. */
export type FightSeen = { you: number; blows: readonly (Blows & { after?: RoadBlows['after']; deeds?: RoadBlows['deeds'] })[] };
/**
 * The Road that this fight is on. `beaten`: with this boss as soon as it is, as are the `points`. `life`: what you have left.
 * `road`: which one; without it the one that is named like the difficulty. `kit`: what you carry. `rests`: how often you rested.
 */
export type RunSeen = { beaten: number; life: number; road?: RoadLevel; points?: number; kit?: Kit; rests?: number };

/** What an achievement remembers of its game: two seats of one table can be played on one device, as in the statistics. */
export const gameOf = (seen: { id: string; view: { you: PlayerId | null } }): string => `${seen.id}:${seen.view.you}`;

/** The cards everybody had: every trick is won by somebody. */
const cardsOf = (r: RoundResult, perTrick: number) => Object.values(r.tricksWon).reduce((a, b) => a + b, 0) * perTrick;
/** Did the bid come true? Under chaos somebody else plays for it. */
const met = (r: RoundResult, id: PlayerId) => (r.chaos ? (r.chaos[id]?.asBidder ?? 0) > 0 : r.tricksWon[id] === r.bids[id]);

/** `n` rounds one after the other. */
const inARow = (history: readonly RoundResult[], n: number, on: (r: RoundResult) => boolean) => history.some((_, i) => i + 1 >= n && history.slice(i + 1 - n, i + 1).every(on));

/** What a battle of the story proves. A blow counts as soon as it has landed, the rest when the battle is won. */
function inTheStory(boss: BossId, { you: life, blows }: FightSeen, history: readonly RoundResult[], you: PlayerId, won: boolean, past: Past): AchievementId[] {
  const got: AchievementId[] = [];
  const add = (id: AchievementId, on: boolean) => { if (on) got.push(id); };
  add('hundred', blows.some((b) => b.toBoss >= 100));
  add('fire', boss === 'dragon' && blows.some((b) => b.toBoss >= 90));
  if (!won) return got;
  add('quick', history.length <= 4);
  add('promise', history.every((r) => met(r, you)));
  add('thread', life <= 5);
  // A battle that is won adds nothing to what you have lost.
  add('revenge', (past.story[boss]?.losses ?? 0) >= 5);
  const others = (r: RoundResult) => Object.keys(r.bids).filter((id) => id !== you);
  switch (boss) {
    case 'witch': add('broth', history.some((r) => r.bids[BOSS_ID] === 0 && r.tricksWon[BOSS_ID]! >= 3)); break;
    case 'hydra': add('heads', history.some((r) => others(r).filter(isBossSide).every((id) => !met(r, id)))); break;
    case 'crusader': add('sword', history.some((r) => met(r, you) && !!r.bidChanges?.some((c) => c.target === you && c.by !== you))); break;
    case 'demon': add('mates', inARow(history, 3, (r) => met(r, you) && met(r, MATE_ID))); break;
    case 'king': add('guests', history.some((r) => others(r).filter((id) => !isBossSide(id) && !met(r, id)).length >= 3)); break;
    case 'lich': add('dry', blows.every((b) => !b.healed)); break;
    case 'wizard': add('encore', !!blows.at(-2)?.rose); break;
  }
  return got;
}
/** What a fight on the Road proves, once it is decided: until then the hourglass can take a round back. */
function onTheRoad({ blows }: FightSeen, stars: number | null): AchievementId[] {
  const got: AchievementId[] = [];
  const add = (id: AchievementId, on: boolean) => { if (on) got.push(id); };
  if (stars === null) return got;
  const undone = new Set(blows.filter((b) => b.after === 'undone').map((b) => b.round));
  const real = blows.filter((b) => !undone.has(b.round));
  /** What the coin says is a blow of its own, right behind that of its round. */
  const coin = (says: 'double' | 'nothing') => real.flatMap((b, i) => (b.after === says ? [real[i - 1]!] : []));
  const own = real.filter((b) => !b.after);
  add('single', stars > 0 && own.length === 1);
  add('candle', stars > 0 && real.some((b) => b.deeds?.some((d) => d.id === 'candle' || d.id === 'feather')));
  add('coinsave', coin('nothing').some((b) => b.you === 0));
  add('coinloss', stars === 0 && real.at(-1)?.after === 'double' && coin('double').at(-1)!.you > 0);
  add('times', own.some((b) => (b.deeds ?? []).reduce((n, d) => n * (d.times ?? 1), 1) >= 5));
  add('thousand', own.some((b) => b.toBoss >= 1000));
  return got;
}

/** With everything this table proves, on top of what was saved before; the same object if there is nothing new. */
export function witness(a: Achieved, seen: Seen, past: Past): Achieved {
  const { view, battle } = seen;
  const you = view.you;
  if (!you) return a;
  const yours = (round: number) => !seen.botRounds?.includes(round);
  const last = view.history.at(-1);
  // As in the statistics: a game is yours when its last round was.
  const over = (battle ? battle.stars !== null : view.phase === 'gameOver') && !!last && yours(last.round);
  const got: AchievementId[] = [];
  const add = (id: AchievementId, on: boolean) => { if (on) got.push(id); };
  let won: boolean;
  let modes: ExtraMode[] = [];
  let { stats } = past;

  if (view.kind === 'extreme') {
    won = over && view.winners.includes(you);
    modes = ['extreme'];
    add('sealed', view.history.some((r) => yours(r.round) && r.magician !== you && r.penalty[you] === 0 && Object.values(r.predicted[you]?.colours ?? {}).reduce((x, y) => x + y, 0) >= 3));
  } else {
    const { history, config } = view;
    const seats = view.players.length;
    const team = view.players.find((p) => p.id === you)?.team ?? null;
    won = over && (battle ? battle.stars! > 0 : team !== null ? view.winnerTeam === team : view.winner === you);
    const m = config.modifiers;
    // The view has the wheel's rule of this round among the modifiers: that one isn't a mode of this game.
    modes = MODE_IDS.filter((id) => id !== 'extreme' && !!m?.[id] && view.wild !== id);
    stats = countGame(stats, { id: seen.id, against: seen.against, you, config, history, won: over ? won : null, ...(seen.botRounds ? { botRounds: seen.botRounds } : {}) });

    const perTrick = cardsPerTrick(config);
    const trick = view.lastTrick;
    const end = history.find((r) => r.round === view.round);
    if (trick && yours(view.round)) {
      const best = trick.cards[trickWinnerIndex(trick.cards, view.trump.suit)]!.card;
      add('robbed', trick.winner !== you && best.kind === 'number' && best.suit === view.trump.suit && best.rank <= 3 && trick.cards.some(({ playerId, card: c }) => playerId === you && c.kind === 'number' && c.rank === 13 && c.suit !== view.trump.suit));
      const wizards = trick.cards.filter((p) => p.card.kind === 'wizard').length;
      const card = trick.winner === you ? best : null;
      add('one', card?.kind === 'number' && card.rank === 1);
      add('served', card?.kind === 'wizard' && wizards >= 2);
      add('jester', card?.kind === 'jester');
      add('hats', wizards >= 3);
      const has = (rank: number, suit?: string) => trick.cards.some(({ card: c }) => c.kind === 'number' && c.rank === rank && (!suit || c.suit === suit));
      add('fools', trick.cards.filter((p) => p.card.kind === 'jester').length >= 3);
      add('giant', card?.kind === 'number' && card.rank === 1 && has(13));
      add('wedding', trick.cards.some(({ card: c }) => c.kind === 'number' && c.rank === 12 && has(11, c.suit)));
      // The round is over, so this was its last trick.
      add('last', !!end && !end.chaos && trick.winner === you && met(end, you) && cardsOf(end, perTrick) >= 5);
    }
    for (const r of history) {
      if (r.chaos || !yours(r.round) || !met(r, you)) continue;
      const cards = cardsOf(r, perTrick);
      // What you said yourself counts, not what the double-edged sword made of it.
      const own = r.originalBids?.[you] ?? r.bids[you]!;
      const others = view.players.filter((p) => p.id !== you);
      const right = others.filter((p) => met(r, p.id)).length;
      add('zero', own === 0 && r.bids[you] === 0 && cards >= 8);
      add('five', own >= 5);
      add('all', r.bids[you]! * perTrick === cards && cards >= 3);
      add('only', seats >= 4 && right === 0);
      add('everyone', seats >= 4 && right === others.length && cards >= 6);
    }
    add('bets', history.filter((r) => yours(r.round) && (r.sideBets?.[you]?.points ?? 0) > 0).length >= 3);
    if (over) {
      const behind = (r: RoundResult) => view.players.every((p) => p.id === you || r.totals[p.id]! > r.totals[you]!);
      add('clean', history.length >= 4 && history.every((r) => yours(r.round) && met(r, you)));
      // In teams the coin names one of the two.
      add('dice', won && !!view.duel?.winner);
      // In a battle life decides, in teams the partner's points count as well.
      add('comeback', won && !battle && team === null && history.length >= 4 && history.some((r, i) => i + 1 >= history.length / 2 && i + 1 < history.length && behind(r)));
      // Your partner in a team is nobody you win against.
      const rivals = seen.bots?.length === seats - 1 ? seen.bots.filter((_, i) => team === null || view.players.filter((p) => p.id !== you)[i]!.team !== team) : [];
      add('hard', won && !battle && rivals.length >= 3 && rivals.every((l) => l === 'hard'));
      add('crowd', won && !battle && seats >= 7);
      add('mix', won && !battle && modes.length >= 3);
      add('close', won && !!battle?.run && battle.run.life <= 10);
    }
    if (battle?.fight) got.push(...(battle.run ? onTheRoad(battle.fight, battle.stars) : inTheStory(battle.boss, battle.fight, history, you, won, past)));
  }
  add('start', over);
  add('win', won);

  const stars = battle?.stars && !battle.run ? { ...past.story[battle.boss]?.stars, [battle.level]: Math.max(battle.stars, past.story[battle.boss]?.stars[battle.level] ?? 0) } : null;
  const run = battle?.run;
  const road = run && (run.road ?? battle!.level);
  const best = run && past.best?.[road!];
  const now: Past = {
    ...past, stats, story: stars ? { ...past.story, [battle!.boss]: { ...past.story[battle!.boss], stars } } : past.story, run: Math.max(past.run ?? 0, run?.beaten ?? 0),
    walked: run && run.beaten === ROADS[road!].bosses ? [...(past.walked ?? []), road!] : past.walked ?? [],
    ...(run ? { best: { ...past.best, [road!]: { bosses: Math.max(best?.bosses ?? 0, run.beaten), points: Math.max(best?.points ?? 0, run.points ?? 0) } } } : {}),
  };
  if (run?.kit) {
    if (run.beaten === ROADS[road!].bosses) { add('norest', run.rests === 0); add('noshield', !run.kit.some((k) => kindOf(k) === 'shield')); }
    add('alike', KEEPSAKE_KINDS.some((kind) => run.kit!.filter((k) => kindOf(k) === kind).length >= ALIKE));
    add('found', new Set([...a.found, ...run.kit]).size >= FINDS);
  }
  const next = put(a, [...got, ...proven(now)], gameOf(seen), over && !battle ? modes : [], run?.kit);
  return next.modes.length === MODE_IDS.length ? put(next, ['modes'], gameOf(seen)) : next;
}

// ---- how far ----------------------------------------------------------------------------------
/** Those that take more than one go: how much of it is done. */
export type Way = { done: number; of: number; /** What is missing, by name. */ left?: string[] };
export function wayTo(id: AchievementId, a: Achieved, past: Past): Way | null {
  const way = (done: number, of: number): Way => ({ done: Object.hasOwn(a.have, id) ? of : Math.min(done, of), of });
  switch (id) {
    case 'row': return way(past.stats.row, ROW);
    case 'nine': return way(mainBosses(past), NINE);
    case 'sixteen': return way(mainBosses(past), SIXTEEN.length);
    case 'gold': return way(golden(past), GOLD);
    case 'hardway': return way(theHardWay(past), SIXTEEN.length);
    case 'road': return way(past.run ?? 0, FAR);
    case 'endless': return way(past.best?.endless?.bosses ?? 0, FURTHER);
    case 'found': return way(a.found.length, FINDS);
    case 'modes': return { ...way(a.modes.length, MODE_IDS.length), left: MODE_IDS.filter((m) => !a.modes.includes(m)).map((m) => EXTRA_MODES[m]) };
    default: return null;
  }
}
/** Those of them that nobody has to know about yet. */
export const isHidden = (x: Text, a: Achieved): boolean => !!x.hint && !Object.hasOwn(a.have, x.id);
