// The weekly challenge (D-137): one game a week with odd rules, the same cards and bots for everybody. It is a daily deal
// (daily.ts) with other rules: a week is named by its Monday, and moves, bots' dice and result are kept in the same way.
// Pure (test/weekly.test.ts); on the screen it is daily.tsx, too.
import type { ConfigOptions, Modifiers, ShowId } from '@wizard/game-engine';
import { cardsText, dayLabel, daysBefore, dealToPlay, newTable, resume } from './daily.ts';
import type { Daily, SavedDay, SavedDays } from './daily.ts';

type Rules = Pick<ConfigOptions, 'cardsPerColour' | 'extraSuits' | 'forbidBidSumEqualsHandSize'> & { modifiers?: Partial<Modifiers> };
/** What is odd about a week. `name`: in the middle of a sentence. `extra`: what the table has no chip for, with its words. */
export type Mix = { name: string; rules: Rules; extra: readonly { title: string; points: readonly string[] }[] };

type Part = Rules & { extra?: Mix['extra'][number] };
const mode = (id: keyof Modifiers): Part => ({ modifiers: { [id]: true } });
/** What a week can be made of. */
export const PARTS = {
  WHEEL: mode('wild'), BLIND: mode('halfBlind'), BETS: mode('sideBets'), SWORD: mode('doubleEdge'), CHAOS: mode('chaos'),
  SMALL: { cardsPerColour: 8, extra: { title: 'Small deck', points: ['Every colour ends at 8 instead of 13.', 'With 4 Sorcerers and 4 Jesters that makes 40 cards, so most of them are in play.'] } },
  BIG: { cardsPerColour: 20, extra: { title: 'Big deck', points: ['Every colour goes up to 20 instead of 13.', 'With 4 Sorcerers and 4 Jesters that makes 88 cards, so most of them stay in the deck.'] } },
  SIX: { extraSuits: ['white', 'black'], extra: { title: 'Six colours', points: ['White and black join in, 1 to 13 like the others.', 'With 4 Sorcerers and 4 Jesters that makes 86 cards, so most of them stay in the deck.'] } },
  NO_SUM: { forbidBidSumEqualsHandSize: true, extra: { title: "Bids can't add up", points: ['The last player to bid may not make all bids add up to the number of cards, so somebody always misses.'] } },
} satisfies Record<string, Part>;
const { WHEEL, BLIND, BETS, SWORD, CHAOS, SMALL, BIG, SIX, NO_SUM } = PARTS;

export const mix = (name: string, ...parts: Part[]): Mix => ({
  name,
  rules: { ...Object.assign({}, ...parts.map(({ extra: _, modifiers: __, ...deck }) => deck)), modifiers: Object.assign({}, ...parts.map((p) => p.modifiers)) } as Rules,
  extra: parts.flatMap((p) => p.extra ?? []),
});
/**
 * One after the other, a week each. All from "Additional game modes and options", never more than two at once, and two weeks
 * in a row have none in common. Every one was measured (tools/balance/weekly.ts, BALANCE.md §8): good play pays in all of
 * them. By the numbers only the first two of these had to stay out; the rest would be too much for people, not for bots:
 * - half-blind with six colours: only two bids in five come true, the rest is guessing
 * - half-blind with chaos: good play pays least, because you guess at a hand that somebody else has to play
 * - chaos with the sword: you would change bids, your own among them, that others have to play
 * - the wheel with anything else: it brings a second special rule every round anyway
 * - teams: the points of a week are compared, and with a partner they don't decide who wins
 */
export const MIXES: readonly Mix[] = [
  mix("the Jester's wheel", WHEEL),
  mix('half-blind bidding and side bets', BLIND, BETS),
  mix('absolute chaos', CHAOS),
  mix('big deck', BIG),
  mix('the double-edged sword', SWORD),
  mix('six colours and side bets', SIX, BETS),
  mix("bids can't add up", NO_SUM),
  mix('side bets and absolute chaos', BETS, CHAOS),
  mix('half-blind bidding, small deck', SMALL, BLIND),
  mix('big deck and absolute chaos', BIG, CHAOS),
  mix('side bets and the double-edged sword', BETS, SWORD),
  mix('small deck and absolute chaos', SMALL, CHAOS),
  mix('half-blind bidding and the double-edged sword', BLIND, SWORD),
  mix('side bets', BETS),
  mix('six colours and the double-edged sword', SIX, SWORD),
];

/** Five rounds, 3 to 7 cards, 25 in all: the biggest last, as on every day (D-122), the others in one of 24 orders. */
const ORDERS: readonly (readonly number[])[] = [3, 4, 5, 6].flatMap((a) => [3, 4, 5, 6].flatMap((b) => [3, 4, 5, 6].map((c) => [a, b, c, 18 - a - b - c])))
  .filter((o) => new Set(o).size === 4 && o.every((n) => n >= 3 && n <= 6)).map((o) => [...o, 7]);

// ---- weeks ------------------------------------------------------------------------------------
/** Days since 1 January 1970, counted in UTC, where every day has 24 hours. That was a Thursday. */
const numberOf = (day: string): number => Date.parse(day) / 86_400_000;
/** The Monday of the week that this day belongs to. The week begins at the player's own midnight, like the day. */
export const mondayOf = (day: string): string => daysBefore(day, (((numberOf(day) + 3) % 7) + 7) % 7);
/** Weeks are counted through, so the end of a year is a week like any other. */
const weekOf = (monday: string): number => (numberOf(monday) + 3) / 7;

const at = <T>(list: readonly T[], n: number): T => list[((n % list.length) + list.length) % list.length]!;
export const mixOf = (monday: string): Mix => at(MIXES, weekOf(monday));
/** Every order comes once in 24 weeks, and with the same mix again after 120. */
export const handsOf = (monday: string): readonly number[] => at(ORDERS, weekOf(monday) * 7);

/** Which week is up: this one, unless last week's game is still open (Sunday's midnight came in the middle of it). */
export const weekToPlay = (weeks: SavedDays, today: string): string => dealToPlay(weeks, mondayOf(today), daysBefore(mondayOf(today), 7));

// ---- the game ---------------------------------------------------------------------------------
/**
 * Weeks to the end of 2028 whose cards nobody won with: four kinds of bots, 30 games each (tools/balance/weeksahead.ts). They keep
 * their odd rules and get other cards (#36): the second to fifth deal, the first that some won and some lost. Only weeks that haven't begun may be added: the moves of a saved game fit its cards.
 */
export const OTHER_CARDS: Readonly<Record<string, number>> = { '2027-09-20': 3, '2027-12-27': 2, '2028-04-10': 5, '2028-06-19': 5, '2028-07-24': 2, '2028-09-04': 3 };
export const newWeekly = (monday: string, yourName: string): Daily =>
  newTable('weekly', monday, yourName, { ...mixOf(monday).rules, hands: handsOf(monday) }, OTHER_CARDS[monday] ? `${monday} ${OTHER_CARDS[monday]}` : monday);
export const resumeWeekly = (monday: string, yourName: string, week: SavedDay | undefined): Daily => resume(newWeekly(monday, yourName), week);

// ---- words ------------------------------------------------------------------------------------
/** "21 to 27 Dec", "28 Dec to 3 Jan" */
export function weekLabel(monday: string): string {
  const [first, last] = [dayLabel(monday), dayLabel(daysBefore(monday, -6))];
  const [day, month] = first.split(' ');
  return `${last.endsWith(month!) ? day : first} to ${last}`;
}
/** The examples that show what is odd this week (D-158). */
export function showsOf({ rules }: Mix): ShowId[] {
  const m = rules.modifiers;
  return [m?.wild && 'wheel', m?.halfBlind && 'halfblind', m?.sideBets && 'sidebets', m?.doubleEdge && 'sword', m?.chaos && 'chaos', rules.extraSuits && 'big'].filter((x): x is ShowId => !!x);
}
/** "Side bets and absolute chaos" */
export const mixTitle = (m: Mix): string => m.name[0]!.toUpperCase() + m.name.slice(1);
export const weekCards = (monday: string): string => cardsText(handsOf(monday));
