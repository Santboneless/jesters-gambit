// The Road (D-157): the bosses one after another with one life for all of them, and after every win a keepsake, a small
// rule that only you have for the rest of the road. The card game stays as it is, as in the battles of the story (boss.ts):
// most keepsakes only look at how a round went. A few touch the cards, always by the rules every card follows: the Crown is
// simply a card of the trump colour with a higher number than any other.
// Everything here is pure: a run is played again from its seed and your moves (apps/web/src/road.ts).
// What each keepsake is worth, and how strong the bosses are: tools/balance/road.ts, docs/BALANCE.md §9.

import { BOSS_ID, BOSSES, YOU_ID, isBossSide } from './boss.ts';
import type { Battle, Blows, Boss, BossId } from './boss.ts';
import { cardsInRound, createConfig } from './config.ts';
import { clone } from './clone.ts';
import { CROWN, isCrown } from './deck.ts';
import { applyAction, createGame } from './game.ts';
import { createRng, roundSeed, shuffle } from './rng.ts';
import { scoreForRound } from './rules.ts';
import type { ActionResult, Card, CompletedTrick, GameState, NumberCard, PlayerId, RoundResult, Suit } from './types.ts';
import type { PlayerView } from './view.ts';

// ---- the keepsakes ----------------------------------------------------------------------------
export const KEEPSAKE_IDS = [
  'purse', 'horn', 'beads', 'paper', 'magpie', 'word', 'folk', 'salt', 'rattle', 'rat', 'mirror', 'snowball',
  'net', 'hedgehog', 'coat', 'coin',
  'heart', 'soup', 'basket', 'slippers',
  'chair', 'hat', 'spyglass', 'sleeve', 'thoughts', 'sand',
  'crown', 'steady', 'candle', 'hourglass', 'thumb', 'fingers',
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
  needs?: 'player' | 'card' | 'oneMoreOrLess';
};

/** The numbers of the road (tools/balance/road.ts tries others). */
export const ROAD = {
  /** Your life at the start, and what comes back after every win. */
  life: 150,
  heal: 20,
  /** What a rest gives instead of a keepsake, and the Full Basket after every win. */
  rest: 50,
  basket: 30,
  /** The bosses get stronger on the way, because you do: the share of the life they have in the story. */
  strength: [0.35, 0.4, 0.5, 0.6, 0.7, 0.85, 1, 1.15, 1.3, 1.5],
};

const MORE_LIFE = 40;
const CANDLE_LIFE = 75;
export const KEEPSAKES: readonly Keepsake[] = [
  { id: 'purse', kind: 'blade', name: 'Empty Purse', gain: '+20 damage', when: 'when you bid 0 and keep it.', tale: 'Nothing in it. That is the point.' },
  { id: 'horn', kind: 'blade', name: 'War Horn', gain: '+8 damage per trick bid', when: 'when you keep your bid.', tale: 'The louder the promise, the harder the blow.' },
  { id: 'beads', kind: 'blade', name: 'String of Beads', gain: '+6 damage per bead', when: 'Every bid you keep adds a bead, and hits with all of them. A missed bid breaks the string.', tale: 'Do not sneeze.' },
  { id: 'paper', kind: 'blade', name: 'Paper Sword', gain: '+50% damage', when: 'when you keep your bid. But a missed bid hurts you 50% more, too.', tale: 'Sharp on both sides, like any paper.' },
  { id: 'magpie', kind: 'blade', name: 'Magpie', gain: '+5 damage per trick', when: 'you win, even if you miss your bid.', tale: 'She likes shiny things. Tricks are shiny.' },
  { id: 'word', kind: 'blade', name: 'Last Word', gain: '+15 damage', when: 'when you win the last trick of a round.', tale: 'Somebody has to have it.' },
  { id: 'folk', kind: 'blade', name: 'Small Folk', gain: '+15 damage', when: 'for every trick you win with a 1 to 6.', tale: 'Nobody ever looks down. Big mistake.' },
  { id: 'salt', kind: 'blade', name: 'Pinch of Salt', gain: '+15 damage', when: 'when the boss misses its bid.', tale: 'Goes straight into the wound.' },
  { id: 'rattle', kind: 'blade', name: "Fool's Rattle", gain: '+15 damage', when: 'for every Jester you play.', tale: 'He would like it back, please.' },
  { id: 'rat', kind: 'blade', name: 'Cornered Rat', gain: 'Double damage', when: 'when you keep your bid with less than a third of your life left.', tale: 'Small, grey, and out of patience.' },
  { id: 'mirror', kind: 'blade', name: 'Hand Mirror', gain: 'Double damage', when: 'when you bid the same as the boss and keep it.', tale: 'Bosses hate being copied.' },
  { id: 'snowball', kind: 'blade', name: 'Snowball', gain: '+3 damage per boss', when: 'you have beaten, when you keep your bid.', tale: 'It started very small.' },
  { id: 'net', kind: 'shield', name: 'Safety Net', gain: 'First miss is free', when: "In every fight, the first bid you miss doesn't hurt you.", tale: 'Knitted by somebody who fell a lot.' },
  { id: 'hedgehog', kind: 'shield', name: 'Hedgehog', gain: 'Hits back', when: 'The boss takes a third of whatever hurts you.', tale: 'He means it kindly.' },
  { id: 'coat', kind: 'shield', name: 'Thick Coat', gain: '7 less damage to you', when: 'in every round that hurts you.', tale: 'Smells of sheep. Works like a wall.' },
  { id: 'coin', kind: 'shield', name: 'Double or Nothing', gain: 'Twice the damage, or none', when: 'When you are hit, you may toss the coin.', tale: 'The coin has no favourites.', use: 'afterRound' },
  { id: 'heart', kind: 'heart', name: 'Big Heart', gain: `+${MORE_LIFE} life`, when: 'now, and for the rest of the road. You may find more than one.', tale: 'Beats for two.' },
  { id: 'soup', kind: 'heart', name: 'Warm Soup', gain: '+8 life', when: 'every time you keep your bid.', tale: 'Cures everything but bad bids.' },
  { id: 'basket', kind: 'heart', name: 'Full Basket', gain: `+${ROAD.basket} life`, when: 'after every fight you win.', tale: 'Bread, apples, and something still warm.' },
  { id: 'slippers', kind: 'heart', name: 'Soft Slippers', gain: '+15 life', when: 'for every round without a single trick.', tale: 'For heroes who would rather stay in.' },
  { id: 'chair', kind: 'eye', name: "Dealer's Chair", gain: 'You always bid last', when: 'If all bids then add up to the number of cards, your kept bid does 15 more damage.', tale: 'Still warm from the last dealer.' },
  { id: 'hat', kind: 'eye', name: 'Pointed Hat', gain: 'See every Sorcerer', when: 'You see who holds one. And +15 damage for each one you play.', tale: 'Slightly singed at the top.' },
  { id: 'spyglass', kind: 'eye', name: 'Spyglass', gain: 'See a whole hand', when: 'Choose an opponent, and see all their cards until the fight is over.', tale: 'Rude, but useful.', use: 'any', per: 'fight', needs: 'player' },
  { id: 'sleeve', kind: 'eye', name: 'Wide Sleeve', gain: 'Swap a card', when: 'Before you bid: one of your cards for the top card of the deck.', tale: 'There is always room for one more.', use: 'beforeBid', per: 'round', needs: 'card' },
  { id: 'thoughts', kind: 'eye', name: 'Second Thoughts', gain: 'Change your bid by 1', when: 'When all bids are in, and before your first card.', tale: 'On the other hand...', use: 'afterBids', per: 'round', needs: 'oneMoreOrLess' },
  { id: 'sand', kind: 'eye', name: 'Handful of Sand', gain: 'Deal again', when: 'Before you bid: everybody gets new cards.', tale: 'Look, over there!', use: 'beforeBid', per: 'round' },
  { id: 'crown', kind: 'eye', treasure: true, name: 'The Crown', gain: 'The highest trump of all', when: 'In every round your lowest card turns into the Crown. Only a Sorcerer beats it, and the trick it wins does 20 more damage.', tale: 'That heavy, it must be real.' },
  { id: 'steady', kind: 'shield', treasure: true, name: 'Steady Hand', gain: 'Off by one is fine', when: "One trick too many or too few doesn't hurt you, and still hits half as hard as a kept bid.", tale: 'The thread goes in at the first try.' },
  { id: 'candle', kind: 'heart', treasure: true, name: 'Second Candle', gain: 'One more life', when: `The first time your life runs out, you go on with ${CANDLE_LIFE}. Then it has burnt down.`, tale: 'Somebody left a light on for you.' },
  { id: 'hourglass', kind: 'shield', treasure: true, name: 'Cracked Hourglass', gain: 'Undo a round', when: 'After a round: it never happened. Nobody is hurt.', tale: 'Some of the sand runs upwards.', use: 'afterRound', per: 'fight' },
  { id: 'thumb', kind: 'blade', treasure: true, name: "Giant's Thumb", gain: 'A third less boss life', when: 'Every boss begins the fight with a third of its life gone.', tale: 'Better not ask where the rest of him is.' },
  { id: 'fingers', kind: 'eye', treasure: true, name: 'Quick Fingers', gain: 'Rob the boss', when: 'Before you bid: slip it one of your cards, and take its best one.', tale: 'It was like that when I got here.', use: 'beforeBid', per: 'round', needs: 'card' },
];
/** All of it in one go, for tips, buttons and screen readers: "+20 damage when you bid 0 and keep it." */
export const keepsakeText = ({ gain, when, per }: Keepsake): string =>
  `${gain}${/^[a-z]/.test(when) ? ' ' : '. '}${when}${per ? ` Once in every ${per}.` : ''}`;
export const keepsake = (id: KeepsakeId): Keepsake => KEEPSAKES.find((k) => k.id === id)!;
/** What you carry. Big Heart may be in it more than once. */
export type Kit = readonly KeepsakeId[];

// ---- the road ---------------------------------------------------------------------------------
/** Short fights: 3 cards in the first round, one more in each, and from the fifth on always 7. */
export const ROAD_HANDS: readonly number[] = [3, 4, 5, 6, 7, 7, 7, 7, 7, 7, 7, 7];
/** Three bosses to a stretch, in another order on every road; who waits at the end is always the same. */
const STRETCH = 3;
export const lifeWith = (kit: Kit): number => ROAD.life + MORE_LIFE * kit.filter((k) => k === 'heart').length;

/** Who stands where on this road. */
export function roadOrder(seed: number): BossId[] {
  const rng = createRng(roundSeed(seed, 0x20ad));
  const open = BOSSES.filter((b) => !b.secret).map((b) => b.id);
  const order: BossId[] = [];
  for (let i = 0; i < open.length; i += STRETCH) order.push(...shuffle(open.slice(i, i + STRETCH), rng));
  return [...order, ...BOSSES.filter((b) => b.secret).map((b) => b.id)];
}
/** Does a treasure wait here? After the third, the sixth and the ninth boss. */
export const treasureAt = (beaten: number): boolean => beaten > 0 && beaten % STRETCH === 0;

/** The three keepsakes to choose from, after this many wins. Nothing you have already, except another heart. */
export function roadOffer(seed: number, beaten: number, kit: Kit): KeepsakeId[] {
  const rng = createRng(roundSeed(roundSeed(seed, 0x9f1), beaten));
  const treasure = treasureAt(beaten);
  const pool = KEEPSAKES.filter((k) => !!k.treasure === treasure && (k.id === 'heart' || !kit.includes(k.id)));
  return shuffle(pool.map((k) => k.id), rng).slice(0, 3);
}

/** The boss as it stands at this place of the road. `you`: the life you bring, and the most you can have. */
export function roadBoss(id: BossId, beaten: number, kit: Kit): Boss {
  const boss = BOSSES.find((b) => b.id === id)!;
  const strength = (ROAD.strength[beaten] ?? 1) * (kit.includes('thumb') ? 2 / 3 : 1);
  return {
    ...boss,
    rounds: ROAD_HANDS.length,
    life: { you: lifeWith(kit), boss: Math.max(5, Math.round((boss.life.boss * strength) / 5) * 5) },
    options: { ...boss.options, hands: ROAD_HANDS },
    // The fire starts at five cards, as in the story; here that is the third round.
    ...(boss.fierceFrom === undefined ? {} : { fierceFrom: ROAD_HANDS.indexOf(boss.fierceFrom) + 1, twists: boss.twists.map((t) => ({ ...t, text: t.text.replace(`round ${boss.fierceFrom}`, `round ${ROAD_HANDS.indexOf(boss.fierceFrom!) + 1}`) })) }),
  };
}

// ---- the cards --------------------------------------------------------------------------------
const YOUR_SEAT = 0;
/** How little a card is worth in your hand: the lowest number that isn't trump first, then trumps. */
const worth = (c: Card, trump: Suit | null): number => (c.kind === 'jester' ? 0 : c.kind === 'wizard' ? 1e4 : c.rank + (c.suit === trump ? 100 : 0));
function lowest(cards: readonly Card[], trump: Suit | null): Card | undefined {
  return cards.filter((c) => c.kind !== 'wizard').sort((a, b) => worth(a, trump) - worth(b, trump))[0];
}

/** After every deal: the Crown takes the place of your lowest card. Without a trump it brings its own colour along. */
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
const dealt = (s: GameState, kit: Kit): GameState => (kit.includes('crown') ? crownIn(s) : s);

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
/** What was chosen: a player, a card of yours, or one more / one less. */
export type PowerChoice = { target?: PlayerId; cardId?: string; delta?: number };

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

/** The table after a power that touches the cards or the bids; null if that can't be done. (The Spyglass changes nothing: `roadView`.) */
export function usePower(s: GameState, id: KeepsakeId, choice: PowerChoice, kit: Kit): GameState | null {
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
      [hand[at], next.stock[from]] = [next.stock[from]!, hand[at]!];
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
      if (Math.abs(choice.delta ?? 0) !== 1 || bid < 0 || bid > cardsInRound(next.config, next.round)) return null;
      next.bids[YOU_ID] = bid;
      return next;
    }
    case 'sand': {
      // The same round with another seed; the seed of the fight stays, so that the rounds after it are as they were.
      const r = applyAction({ ...next, phase: 'roundOver', round: next.round - 1, dealerIndex: (next.dealerIndex - 1 + next.players.length) % next.players.length, seed: roundSeed(next.seed, 0x5a4d) }, { type: 'startNextRound' });
      // The wheel has been spun for this round: it doesn't turn again.
      return r.ok ? dealt({ ...r.state, seed: next.seed, wild: next.wild ?? null, hidden: r.state.hidden ?? {} }, kit) : null;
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
    const seen = p.id === spied ? hand : kit.includes('hat') ? [...(open[p.id] ?? []), ...hand.filter((c) => c.kind === 'wizard' && !open[p.id]?.some((x) => x.id === c.id))] : null;
    if (seen?.length) open[p.id] = seen;
  }
  return { ...view, othersHidden: open };
}

// ---- the fight --------------------------------------------------------------------------------
/** How you come to a fight. */
export type RoadStart = { life: number; beads: number; burnt: boolean; beaten: number };
/** A round that is over. `tricks`: what the result doesn't say. `coin`: how it fell. `undone`: the hourglass was turned. `taken`: you leave it at that. */
export type RoadRound = { result: RoundResult; tricks: readonly CompletedTrick[]; coin?: 'double' | 'nothing'; undone?: boolean; taken?: boolean };

/** What a keepsake did in a round. */
export type Deed = { id: KeepsakeId; hit?: number; hurt?: number; heal?: number; text?: string };
export type RoadBlows = Blows & {
  /** What you got back. */
  mended: number;
  deeds: Deed[];
  /** This one is the coin or the hourglass, after the round itself. */
  after?: 'double' | 'nothing' | 'undone';
};
export type RoadBattle = Omit<Battle, 'blows'> & {
  blows: RoadBlows[];
  /** For the next fight. */
  beads: number;
  burnt: boolean;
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
  /** Tricks you won with a 1 to 6, Jesters and Sorcerers you played, and whether the last trick and the Crown's were yours. */
  small: number; jesters: number; sorcerers: number; last: boolean; crown: boolean;
  /** All bids together are as many as the cards. */
  even: boolean;
  /** What the round is worth to you by the card game, and what the boss's side makes and loses. */
  yours: number; doubled: boolean; gain: number; loss: number;
  life: number; max: number; beads: number; missed: number; beaten: number;
};
type Outcome = { hit: number; hurt: number; heal: number; own: number; kept: boolean; /** Off by one, with a Steady Hand: neither kept nor missed. */ near: boolean; deeds: Deed[] };

/** One round with everything you carry. `own`: the part of `hurt` that is your own missed bid. */
export function roadRound(kit: Kit, m: Moment): Outcome {
  const deeds: Deed[] = [];
  const has = (id: KeepsakeId) => kit.includes(id);
  const kept = m.bid === m.won;
  const near = !kept && has('steady') && Math.abs(m.bid - m.won) === 1;
  let yours = m.yours;
  if (near) {
    const half = (scoreForRound(m.bid, m.bid) / 2) * (m.doubled ? 2 : 1);
    yours += half - scoreForRound(m.bid, m.won) * (m.doubled ? 2 : 1);
    deeds.push({ id: 'steady', hit: half });
  }
  let hit = Math.max(0, yours);
  let own = Math.max(0, -yours);
  let heal = 0;
  const strike = (id: KeepsakeId, n: number) => { n = Math.round(n); if (n > 0) { hit += n; deeds.push({ id, hit: n }); } };
  const mend = (id: KeepsakeId, n: number) => { heal += n; deeds.push({ id, heal: n }); };
  if (kept) {
    if (has('purse') && m.bid === 0) strike('purse', 20);
    if (has('horn')) strike('horn', 8 * m.bid);
    if (has('beads')) strike('beads', 6 * (m.beads + 1));
    if (has('chair') && m.even) strike('chair', 15);
    if (has('snowball')) strike('snowball', 3 * m.beaten);
    if (has('mirror') && m.bid === m.bossBid) strike('mirror', hit);
    if (has('rat') && m.life < m.max / 3) strike('rat', hit);
    if (has('paper')) strike('paper', hit / 2);
    if (has('soup')) mend('soup', 8);
  } else if (own > 0 && !near) {
    if (has('paper')) { const n = Math.round(own / 2); own += n; deeds.push({ id: 'paper', hurt: n }); }
    if (has('net') && m.missed === 0) { deeds.push({ id: 'net', hurt: -own }); own = 0; }
  }
  if (has('magpie')) strike('magpie', 5 * m.won);
  if (has('word') && m.last) strike('word', 15);
  if (has('folk')) strike('folk', 15 * m.small);
  if (has('rattle')) strike('rattle', 15 * m.jesters);
  if (has('hat')) strike('hat', 15 * m.sorcerers);
  if (has('crown') && m.crown) strike('crown', 20);
  if (has('salt') && m.bossMissed) strike('salt', 15);
  if (has('slippers') && m.won === 0) mend('slippers', 15);
  hit += m.loss;
  let hurt = own + m.gain;
  if (has('coat') && hurt > 0) { const n = Math.min(7, Math.round(hurt)); hurt -= n; deeds.push({ id: 'coat', hurt: -n }); }
  if (has('hedgehog')) strike('hedgehog', hurt / 3);
  return { hit, hurt, heal, own, kept, near, deeds };
}

const yourCard = (t: CompletedTrick): Card => t.cards.find((c) => c.playerId === YOU_ID)!.card;

/** The fight after these rounds. `toss`: who won the coin toss after a draw. As in the story, but with what you brought and carry. */
export function roadBattle(boss: Boss, start: RoadStart, kit: Kit, rounds: readonly RoadRound[], toss: PlayerId | null = null): RoadBattle {
  const max = { ...boss.life };
  const b: RoadBattle = { you: Math.min(start.life, max.you), boss: max.boss, max, blows: [], winner: null, draw: false, risen: false, beads: start.beads, burnt: start.burnt, can: [], lastChance: false };
  let missed = 0;
  let turned = false;
  rounds.forEach(({ result: r, tricks, coin, undone, taken }, i) => {
    if (b.winner || b.draw) return;
    const { bid, won } = yourRound(r);
    const played = tricks.map(yourCard);
    const mine = tricks.filter((t) => t.winner === YOU_ID).map(yourCard);
    const sides = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).map(([, d]) => d);
    const share = 1 / Math.max(1, sides.length);
    const factor = boss.fierceFrom !== undefined && r.round >= boss.fierceFrom ? 1.5 : b.risen ? boss.rises!.factor : 1;
    const o = roadRound(kit, {
      bid, won, bossBid: r.bids[BOSS_ID] ?? -1, bossMissed: sides.some((d) => d < 0),
      small: mine.filter((c) => c.kind === 'number' && c.rank <= 6).length, crown: mine.some(isCrown),
      jesters: played.filter((c) => c.kind === 'jester').length, sorcerers: played.filter((c) => c.kind === 'wizard').length,
      last: tricks.at(-1)?.winner === YOU_ID, even: Object.values(r.bids).reduce((a, n) => a + n, 0) === tricks.length,
      yours: r.scoreDelta[YOU_ID] ?? 0, doubled: r.wild === 'doublePoints',
      gain: sides.reduce((a, d) => a + Math.max(0, d), 0) * share, loss: sides.reduce((a, d) => a + Math.max(0, -d), 0) * share,
      life: b.you, max: max.you, beads: b.beads, missed, beaten: start.beaten,
    });
    const before = { you: b.you, boss: b.boss, beads: b.beads, missed, burnt: b.burnt, risen: b.risen };
    const toBoss = Math.round(o.hit * factor);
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
    land(toYou, {});
    b.beads = o.kept ? before.beads + 1 : o.near ? before.beads : 0;
    if (!o.kept && !o.near) missed++;
    if (coin) {
      const was = b.blows.at(-1)!;
      land(coin === 'double' ? 2 * toYou : 0, {});
      const now = b.blows.pop()!;
      // On its own: only what the coin has changed.
      b.blows.push({ ...now, toBoss: 0, healed: Math.max(0, now.healed - was.healed), mended: 0, toYou: coin === 'double' ? toYou : 0, after: coin, deeds: [{ id: 'coin', ...(coin === 'double' ? { hurt: toYou } : { hurt: -toYou }) }] });
      delete b.blows.at(-1)!.rose;
    }
    if (undone) {
      turned = true;
      Object.assign(b, { you: before.you, boss: before.boss, beads: before.beads, burnt: before.burnt, risen: before.risen });
      missed = before.missed;
      b.blows.push({ round: r.round, toBoss: 0, toYou: 0, healed: 0, mended: 0, you: b.you, boss: b.boss, after: 'undone', deeds: [{ id: 'hourglass', text: 'this round never happened' }] });
    }
    // What can still be done, as long as you haven't left it at that.
    if (last && !taken && !undone) {
      if (kit.includes('coin') && !coin && toYou > 0) b.can.push('coin');
      if (kit.includes('hourglass') && !turned) b.can.push('hourglass');
    }
    if (b.you === 0 && kit.includes('candle') && !b.burnt && !(last && b.can.length)) {
      b.burnt = true;
      b.you = Math.min(max.you, CANDLE_LIFE);
      const blow = b.blows.at(-1)!;
      blow.you = b.you;
      blow.deeds = [...blow.deeds, { id: 'candle', text: `you go on with ${b.you}` }];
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

/** Your life when you go on after a win. Won by the toss with nothing left, you get up again. */
export function afterWin(b: RoadBattle, kit: Kit): number {
  return Math.min(lifeWith(kit), Math.max(1, b.you) + ROAD.heal + (kit.includes('basket') ? ROAD.basket : 0));
}
