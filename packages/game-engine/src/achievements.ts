// Achievements (D-131): what good, brave or funny play can bring, and what of it a player has. Pure functions; the web app
// keeps the result on the player's device and shows it.
//
// Nothing here is counted up. What is kept is a set: this one is there, and which game brought it. `witness` reads a table as
// it stands (one player's view, nothing else) and puts in what that proves, so a reload, a second tab or the same view
// once more can't add anything twice. Where a number is needed (bids in a row, bosses beaten, days in a row) it comes from
// what is kept anyway: the statistics, the story, the daily deal.

import { BOSSES } from './boss.ts';
import type { BossId, Difficulty } from './boss.ts';
import { ROADS } from './road.ts';
import type { RoadLevel } from './road.ts';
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

/** Bids in a row, and days in a row, that are asked for. */
const ROW = 10;
const WEEK = 7;
/** Bosses on one Road (D-157; before that a boss run, D-134). */
const RUN = 3;
const NINE = BOSSES.filter((b) => !b.secret);
const LAST = BOSSES.find((b) => b.secret)!;

type Text = { id: string; name: string; /** What it takes. */ how: string; /** Hidden until you have it: all that is said before. */ hint?: string };
/** In the order they are shown: a game, the bids, the tricks, the modes, the story, the daily deal, friends, the easter eggs. */
export const ACHIEVEMENTS = [
  { id: 'start', name: "Well, it's a start", how: 'Finish your first game.' },
  { id: 'win', name: 'The crown fits', how: 'Win a game.' },
  { id: 'comeback', name: 'Never in doubt', how: 'Play for yourself, 4 rounds or more. Be last halfway through or later, with nobody beside you, and still win. Not in Sealed Fate.' },
  { id: 'dice', name: 'Pure skill', how: 'Win a coin toss for first place.' },
  { id: 'hard', name: 'They did their best', how: 'Win against 3 or more bots, all of them hard.' },
  { id: 'clean', name: 'Word for word', how: 'Meet every single bid of a game with 4 rounds or more.' },
  { id: 'row', name: 'Ten out of ten', how: 'Meet 10 bids in a row, in one game or several.' },
  { id: 'zero', name: 'Nothing to see here', how: 'Bid 0 with 8 cards or more, and win no trick.' },
  { id: 'five', name: 'Big words', how: 'Bid 5 or more yourself, and be right.' },
  { id: 'all', name: 'The whole cake', how: 'Bid every trick of a round with 3 cards or more, and win them all.' },
  { id: 'only', name: 'Somebody has to', how: 'With 4 players or more, be the only one who meets their bid.' },
  { id: 'everyone', name: 'Group hug', how: 'With 4 players or more and 6 cards or more, everybody meets their bid.', hint: 'You can\'t do this one alone.' },
  { id: 'last', name: 'Saved for last', how: 'Meet your bid with the very last trick of a round with 5 cards or more.' },
  { id: 'one', name: 'Small but mean', how: 'Win a trick with a 1, in any game but Sealed Fate.' },
  { id: 'served', name: 'First come, first served', how: 'Play a Sorcerer first, and win a trick with another Sorcerer in it.' },
  { id: 'jester', name: 'The last laugh', how: 'Win a trick with a Jester. It takes a trick full of them.' },
  { id: 'hats', name: 'Hat party', how: 'Sit at the table when 3 Sorcerers or more meet in one trick.', hint: 'Too many hats, too little trick.' },
  { id: 'fools', name: 'Court of fools', how: 'Sit at the table when 3 Jesters or more meet in one trick.', hint: 'Somebody has invited too many of them.' },
  { id: 'giant', name: 'Giant killer', how: 'Win a trick with a 1 while a 13 lies in it.', hint: 'The smallest is not afraid of the biggest.' },
  { id: 'wedding', name: 'Royal wedding', how: 'See the 11 and the 12 of the same colour in one trick.', hint: 'Two of the same colour, and they are made for each other.' },
  { id: 'modes', name: 'A bit of everything', how: 'Finish a game of every additional mode, in free play, online or in the weekly challenge.' },
  { id: 'sealed', name: 'Signed and sealed', how: 'In Sealed Fate, take 3 seals or more, and end the round without a single one, not even a black one.' },
  { id: 'boss', name: 'No hard feelings', how: 'Beat a boss of story mode.' },
  { id: 'nine', name: 'Nine down', how: 'Beat all nine bosses of story mode.' },
  { id: 'stars', name: 'Hardly a scratch', how: 'Beat a boss on Hard or Challenge with three stars.' },
  { id: 'secret', name: 'A new head for the hat', how: 'Beat the one who came after the nine.', hint: 'Beat all nine bosses, and stay in your seat.' },
  { id: 'run', name: 'Just one more', how: 'Beat 3 bosses on one Road.' },
  { id: 'close', name: 'All according to plan', how: 'On the Road, win a fight with 10 life or less left.' },
  { id: 'road', name: 'No time to sit down', how: 'Beat nine bosses on one Road.' },
  { id: 'walked', name: 'Are we there yet?', how: 'Walk a Road to its end, past the last boss.' },
  { id: 'fifteen', name: 'All of them', how: 'Walk the longest Road to its end: all fifteen bosses, on Challenge.' },
  { id: 'daily', name: 'Deal of the day', how: 'Win a daily deal.' },
  { id: 'week', name: 'The usual, please', how: 'Play the daily deal 7 days in a row.' },
  { id: 'odd', name: 'Odd one out', how: 'Win a weekly challenge.' },
  { id: 'friends', name: 'Real people', how: 'Finish an online game with other people.' },
  { id: 'rival', name: 'Still friends?', how: 'Win an online game against other people.' },
  // Easter eggs (D-195): no game brings them, they are found on the pages (`find`).
  { id: 'tickled', name: 'That tickles!', how: 'Tap the big name of the game until somebody comes out.', hint: 'The name of the game is ticklish.' },
  { id: 'knock', name: 'Nobody home', how: 'Knock three times on the castle wall beside a page.', hint: 'There is somebody behind the castle wall. Be polite.' },
  { id: 'magic', name: 'The magic word', how: 'Give the magic word as your name: abracadabra.', hint: 'The game asks who you are. Say what a magician says.' },
  { id: 'poke', name: 'Curiosity wins', how: 'Poke a secret until it gives up.', hint: 'Do not touch this one. Really.' },
] as const satisfies readonly Text[];
export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];
export type Achievement = Text & { id: AchievementId };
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
};
export const nothingYet = (): Achieved => ({ have: {}, modes: [] });

/** Reads what was kept, leaving out what is damaged. */
export function readAchieved(saved: string | null): Achieved {
  let raw: { have?: unknown; modes?: unknown } | null;
  try { raw = JSON.parse(saved ?? 'null') as typeof raw; } catch { raw = null; }
  const have = raw && typeof raw === 'object' && raw.have && typeof raw.have === 'object' && !Array.isArray(raw.have) ? raw.have : {};
  const modes = raw && typeof raw === 'object' && Array.isArray(raw.modes) ? (raw.modes as unknown[]) : [];
  return { have: Object.fromEntries(Object.entries(have).filter((e): e is [string, string] => typeof e[1] === 'string')), modes: MODE_IDS.filter((m) => modes.includes(m)) };
}

/** Which ones you have, in their order. `from`: only those that this game brought. */
export const achieved = (a: Achieved, from?: string): AchievementId[] =>
  ACHIEVEMENTS.map((x) => x.id).filter((id) => Object.hasOwn(a.have, id) && (from === undefined || a.have[id] === from));

/** The same object if none of it is new. */
function put(a: Achieved, ids: Iterable<AchievementId>, game: string, modes: readonly ExtraMode[] = []): Achieved {
  const fresh = [...new Set(ids)].filter((id) => !Object.hasOwn(a.have, id));
  const more = modes.filter((m) => !a.modes.includes(m));
  if (!fresh.length && !more.length) return a;
  return { have: { ...a.have, ...Object.fromEntries(fresh.map((id) => [id, game])) }, modes: MODE_IDS.filter((m) => a.modes.includes(m) || more.includes(m)) };
}

// ---- what was saved before --------------------------------------------------------------------
/** What other parts of the game keep. */
export type Past = {
  stats: Stats;
  /** Story mode: the stars of every boss at every difficulty. */
  story: Partial<Record<BossId, { stars: Partial<Record<Difficulty, number>> }>>;
  /** Days in a row with the daily deal: up to now, and the most there ever were. */
  streak: { now: number; best: number };
  /** The daily deals that are still known. */
  days: readonly { hits: number; rounds: number }[];
  /** The most bosses beaten on one Road, and the Roads that were walked to the end (D-162). */
  run?: number;
  walked?: readonly RoadLevel[];
};

const beaten = (past: Past, id: BossId) => Object.values(past.story[id]?.stars ?? {}).some((n) => n > 0);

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
    nine: NINE.every((b) => bosses.includes(b)),
    secret: bosses.includes(LAST),
    stars: BOSSES.some((b) => (past.story[b.id]?.stars.hard ?? 0) >= 3 || (past.story[b.id]?.stars.challenge ?? 0) >= 3),
    run: (past.run ?? 0) >= RUN,
    road: (past.run ?? 0) >= NINE.length,
    walked: !!past.walked?.length,
    fifteen: !!past.walked?.includes('challenge'),
    week: past.streak.best >= WEEK,
    friends: stats.people.games > 0,
    rival: stats.people.wins > 0,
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
   * Story mode. `stars`: null while the battle goes on, 0 if it is lost. On the Road also how many bosses are beaten on it,
   * with this one as soon as it is, and the life you have left; its bosses are others than those of the story.
   */
  battle?: { boss: BossId; level: Difficulty; stars: number | null; run?: { beaten: number; life: number } };
  /** The daily deal that counts. `streak`: the days in a row, with this one as soon as it is over. */
  daily?: { streak: Past['streak'] | null };
  /** The weekly challenge that counts (D-137). */
  weekly?: boolean;
};

/** What an achievement remembers of its game: two seats of one table can be played on one device, as in the statistics. */
export const gameOf = (seen: { id: string; view: { you: PlayerId | null } }): string => `${seen.id}:${seen.view.you}`;

/** The cards everybody had: every trick is won by somebody. */
const cardsOf = (r: RoundResult, perTrick: number) => Object.values(r.tricksWon).reduce((a, b) => a + b, 0) * perTrick;
/** Did the bid come true? Under chaos somebody else plays for it. */
const met = (r: RoundResult, id: PlayerId) => (r.chaos ? (r.chaos[id]?.asBidder ?? 0) > 0 : r.tricksWon[id] === r.bids[id]);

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
      const wizards = trick.cards.filter((p) => p.card.kind === 'wizard').length;
      const card = trick.winner === you ? trick.cards[trickWinnerIndex(trick.cards, view.trump.suit)]!.card : null;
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
      add('daily', won && !!seen.daily);
      add('odd', won && !!seen.weekly);
      add('close', won && !!battle?.run && battle.run.life <= 10);
    }
  }
  add('start', over);
  add('win', won);
  add('friends', over && seen.against === 'people');
  add('rival', won && seen.against === 'people');

  const stars = battle?.stars && !battle.run ? { ...past.story[battle.boss]?.stars, [battle.level]: Math.max(battle.stars, past.story[battle.boss]?.stars[battle.level] ?? 0) } : null;
  const road = battle?.run;
  const now: Past = { ...past, stats, streak: seen.daily?.streak ?? past.streak, story: stars ? { ...past.story, [battle!.boss]: { stars } } : past.story, run: Math.max(past.run ?? 0, road?.beaten ?? 0), walked: road && road.beaten === ROADS[battle!.level].bosses ? [...(past.walked ?? []), battle!.level] : past.walked ?? [] };
  const next = put(a, [...got, ...proven(now)], gameOf(seen), over && !battle ? modes : []);
  return next.modes.length === MODE_IDS.length ? put(next, ['modes'], gameOf(seen)) : next;
}

// ---- how far ----------------------------------------------------------------------------------
/** Those that take more than one go: how much of it is done. */
export type Way = { done: number; of: number; /** What is missing, by name. */ left?: string[] };
export function wayTo(id: AchievementId, a: Achieved, past: Past): Way | null {
  const way = (done: number, of: number): Way => ({ done: Object.hasOwn(a.have, id) ? of : Math.min(done, of), of });
  switch (id) {
    case 'row': return way(past.stats.row, ROW);
    case 'week': return way(past.streak.now, WEEK);
    case 'nine': return way(NINE.filter((b) => beaten(past, b.id)).length, NINE.length);
    case 'road': return way(past.run ?? 0, NINE.length);
    case 'modes': return { ...way(a.modes.length, MODE_IDS.length), left: MODE_IDS.filter((m) => !a.modes.includes(m)).map((m) => EXTRA_MODES[m]) };
    default: return null;
  }
}
/** Those of them that nobody has to know about yet. */
export const isHidden = (x: Text, a: Achieved): boolean => !!x.hint && !Object.hasOwn(a.have, x.id);
