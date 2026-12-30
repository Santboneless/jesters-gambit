// The head of the robot that walks the Road (README.md): what it does next, and how everything has to look afterwards. It
// knows nothing about browsers: the same functions as the game (apps/web/src/road.ts) play the same run beside the page, from
// one number. So a run can be played again from its seed, or in a hundredth of a second without any page (`--dry`).
import {
  DIFFICULTIES, LAP, YOU_ID, battlePlayers, createRng, currentPlayerId, deckSuits, getPlayerView, howMany, isCrown, keepsake, lifeWith, ROAD_LEVELS, roadOrder, roadView, roundSeed, sortHand, roadStars } from '@wizard/game-engine';
import type { BossId, Card, KeepsakeId, PlayerView, PowerChoice, RoadLevel, Suit } from '@wizard/game-engine';
import { NOTHING, battleOf, bossOf, canUse, choose, choosing, lengthOf, nextStep, offerOf, openFight, scoreOf, scoreText, sleeping, startOver, startRun, usesLeft, withFight, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, RoadMove, Run, Saved } from '../../apps/web/src/road.ts';
import { big } from '../../apps/web/src/numbers.ts';
import { move as wellPlayed, taste } from '../../tools/balance/road.ts';

/** Three of four runs are played well, or nobody would ever see the later bosses; the others by chance. */
export type Style = 'well' | 'chance';
/** Where the run stands: what kind of page there has to be. */
export type Place = 'start' | 'choose' | 'meet' | 'turn' | 'round' | 'end';
/** One thing the robot does that takes the run further. */
export type Step =
  | { do: 'setOut'; level: RoadLevel } | { do: 'take'; what: KeepsakeId | 'rest' } | { do: 'fight' } | { do: 'deal' } | { do: 'goOn' } | { do: 'startOver' }
  /** `spy`: the Spyglass right after it, while the others think. `reload`: while the coin is in the air. */
  | { do: 'move'; move: RoadMove; spy?: string; reload?: boolean };
/** And what it does on the way, which must change nothing. */
export type Aside = 'reload' | 'theme' | 'stop' | 'peek' | null;

/** How often, in one of so many steps. */
const EVERY = { reload: 10, theme: 45, stop: 50, peek: 25 };

export class Walk {
  readonly seed: number;
  readonly level: RoadLevel;
  readonly style: Style;
  saved: Saved = NOTHING;
  /** The table, also when the fight at it is decided. */
  fight: Fight | null = null;
  /** Steps done. */
  n = 0;
  /** Roads begun: a second one after "Start over". */
  roads = 0;
  over = false;
  /** What is saved before the first page is opened. */
  readonly begins: Saved;
  /** When it starts over, if it does: at this step. */
  readonly tiredAt: number;
  /** What was met, for the report. */
  readonly met: { bosses: { id: BossId; won: boolean; coin: boolean }[]; found: KeepsakeId[]; used: string[]; asides: string[] } = { bosses: [], found: [], used: [], asides: [] };

  constructor(seed: number, level: RoadLevel) {
    this.seed = seed;
    this.level = level;
    // Every other player has walked all four roads: only then there is everything to find, and the endless road.
    if (seed % 2 || level === 'endless') this.saved = { ...NOTHING, best: Object.fromEntries(DIFFICULTIES.map((d) => [d, { bosses: lengthOf(d), points: 9e6, damage: 1 }])) };
    this.begins = this.saved;
    const dice = createRng(roundSeed(seed, 0x20b0));
    this.style = dice() < 0.75 ? 'well' : 'chance';
    this.tiredAt = dice() < 0.3 ? 3 + Math.floor(dice() * 50) : -1;
  }

  /** The number the next road is made from. */
  roadSeed(): number { return roundSeed(this.seed, 100 + this.roads); }
  private dice(what: number): () => number { return createRng(roundSeed(roundSeed(this.seed, 1000 + this.n), what)); }

  place(): Place {
    const { fight } = this;
    if (!fight) return !this.saved.run ? 'start' : choosing(this.saved.run) ? 'choose' : 'meet';
    if (battleOf(fight).winner) return 'end';
    return fight.game.phase === 'roundOver' || battleOf(fight).lastChance || (fight.game.phase === 'gameOver' && !fight.drawn) ? 'round' : 'turn';
  }

  aside(): Aside {
    const dice = this.dice(1);
    const at = this.place();
    if (at === 'start') return null;
    if (dice() < 1 / EVERY.reload) return 'reload';
    if ((at === 'turn' || at === 'round') && dice() < 1 / EVERY.theme) return 'theme';
    if (dice() < 1 / EVERY.stop && !(at === 'choose' && !this.saved.run!.picked)) return 'stop';
    if ((at === 'turn' || at === 'round') && dice() < 1 / EVERY.peek) return 'peek';
    return null;
  }
  /** After a reload or a visit to the solo page: the results of a fight that is decided are gone. */
  cameBack(): void {
    // (A fight in which nobody has made a move yet goes on at its table, as long as it is the same tab: D-173.)
    if (this.place() !== 'end') return;
    this.fight = null;
    if (!this.saved.run) this.over = true;
  }

  next(): Step {
    const dice = this.dice(2);
    const any = <T>(all: readonly T[]): T => all[Math.floor(dice() * all.length)]!;
    const at = this.place();
    const run = this.fight?.run ?? this.saved.run!;
    if (at === 'start') return { do: 'setOut', level: this.level };
    if (this.tiredAt >= 0 && this.n >= this.tiredAt && this.roads === 1 && this.saved.run?.picked) return { do: 'startOver' };
    if (at === 'end') return { do: 'goOn' };
    if (at === 'meet') return { do: 'fight' };
    if (at === 'choose') {
      const three = offerOf(run);
      const hurt = lifeWith(run.kit, run.bosses) - run.life;
      if (run.bosses && hurt && dice() < (run.life < lifeWith(run.kit, run.bosses) * 0.35 ? 0.7 : 0.04)) return { do: 'take', what: 'rest' };
      return { do: 'take', what: this.style === 'well' && dice() < 0.8 ? three.reduce((a, b) => (taste(run, b) > taste(run, a) ? b : a)) : any(three) };
    }
    const f = this.fight!;
    const b = battleOf(f);
    if (at === 'round') {
      const last = b.blows.at(-1)!;
      if (b.lastChance) {
        const type = dice() < 0.1 ? 'take' : any(b.can);
        return { do: 'move', move: { type }, reload: type === 'coin' && dice() < 0.25 };
      }
      if (b.can.includes('coin') && dice() < 0.3) return { do: 'move', move: { type: 'coin' }, reload: dice() < 0.25 };
      if (b.can.includes('hourglass') && (last.toYou - last.toBoss > 40 || dice() < 0.1)) return { do: 'move', move: { type: 'hourglass' } };
      return { do: 'deal' };
    }
    // Now and then something that can be used, whether it helps or not.
    const powers = [...new Set(run.kit)].filter((id) => keepsake(id).use !== 'afterRound' && canUse(f, id));
    const wait = powers.includes('spyglass') && f.game.phase === 'bidding' && dice() < 0.5;
    const free = wait ? powers.filter((id) => id !== 'spyglass') : powers;
    if (free.length && dice() < (this.style === 'well' ? 0.1 : 0.4)) {
      const id = any(free);
      const choice = this.choice(f, id, any);
      if (choice) return { do: 'move', move: { type: 'power', id, ...choice } };
    }
    let move: RoadMove;
    if (this.style === 'well') {
      // Bids and cards as a good player would, with what it carries in mind.
      const blind: Fight = wait ? { ...f, used: [...f.used, { id: 'spyglass', round: f.game.round }] } : f;
      move = wellPlayed(blind, { level: 'medium', knows: true, wise: true });
    } else move = this.byChance(f, any);
    const next = move.type === 'bid' && wait ? yourMove(f, move) : null;
    if (next?.ok && canUse(next.fight, 'spyglass')) return { do: 'move', move, spy: any(f.game.players.filter((p) => p.id !== YOU_ID)).id };
    return { do: 'move', move };
  }

  private choice(f: Fight, id: KeepsakeId, any: <T>(all: readonly T[]) => T): PowerChoice | null {
    const { game } = f;
    switch (keepsake(id).needs) {
      case 'player': return { target: any(game.players.filter((p) => p.id !== YOU_ID)).id };
      case 'card': { const cards = getPlayerView(game, YOU_ID).hand.filter((c) => !isCrown(c)); return cards.length ? { cardId: any(cards).id } : null; }
      case 'suit': return { suit: any(deckSuits(game.config.deck).filter((s) => s !== game.trump.suit)) };
      case 'oneMoreOrLess': { const bid = game.bids[YOU_ID]!; return { delta: any([-1, 1].filter((d) => bid + d >= 0 && bid + d <= game.hands[YOU_ID]!.length)) }; }
      default: return {};
    }
  }
  private byChance(f: Fight, any: <T>(all: readonly T[]) => T): RoadMove {
    const v = getPlayerView(f.game, YOU_ID);
    const others = v.players.filter((p) => p.id !== YOU_ID);
    switch (v.phase) {
      case 'chooseTrump': return { type: 'chooseTrump', suit: any(deckSuits(v.config.deck)) };
      case 'bidding': {
        const bids = Array.from({ length: v.handSize + 1 }, (_, bid) => bid).filter((bid) => yourMove(f, { type: 'bid', bid }).ok);
        const sideBet = v.config.modifiers?.sideBets && any([true, false]) ? { target: any(others).id, tricks: any(Array.from({ length: v.handSize + 1 }, (_, t) => t)) } : null;
        return { type: 'bid', bid: any(bids), ...(sideBet ? { sideBet } : {}) };
      }
      case 'adjustBids': {
        const all: RoadMove[] = others.flatMap((p) => Array.from({ length: 2 * v.handSize + 1 }, (_, i): RoadMove => ({ type: 'adjustBid', target: p.id, delta: i - v.handSize }))).filter((m) => yourMove(f, m).ok);
        return all.length && any([true, false]) ? any(all) : { type: 'skipAdjust' };
      }
      case 'duel': return { type: 'callCoin', side: any(['crown', 'cap'] as const) };
      default: return { type: 'play', cardId: any(v.legalCardIds) };
    }
  }

  /** Does it. `began`: when the page says that this run began. */
  do(step: Step, began?: number): void {
    this.n++;
    const { saved } = this;
    switch (step.do) {
      case 'setOut': this.saved = { ...saved, run: startRun(saved, began ?? this.n, this.roadSeed(), step.level) }; this.roads++; break;
      case 'startOver': this.saved = startOver(saved, began ?? this.n, this.roadSeed(), this.level); this.fight = null; this.roads++; break;
      case 'take': this.saved = { ...saved, run: choose(saved.run!, step.what) }; if (step.what !== 'rest') this.met.found.push(step.what); break;
      case 'fight': this.settle(openFight(saved.run!, 'You')); break;
      case 'deal': this.settle(nextStep(this.fight!)!); break;
      case 'goOn': this.fight = null; if (!saved.run) this.over = true; break;
      case 'move': {
        const moves: RoadMove[] = [step.move, ...(step.spy ? [{ type: 'power', id: 'spyglass', target: step.spy } as const] : [])];
        let f = this.fight!;
        for (const m of moves) {
          const r = yourMove(f, m);
          if (!r.ok) throw new Error(`the robot wants ${JSON.stringify(m)}: ${r.error.message}`);
          f = r.fight;
          if (m.type === 'power') this.met.used.push(m.id);
          else if (m.type === 'coin') this.met.used.push(`coin (${f.rounds.at(-1)!.coin})`);
          else if (['hourglass', 'take', 'chooseTrump', 'adjustBid', 'callCoin'].includes(m.type)) this.met.used.push(m.type);
          else if (m.type === 'bid' && m.sideBet) this.met.used.push('side bet');
        }
        this.settle(f);
        if (step.reload) this.cameBack();
      }
    }
  }
  /** The others move until it is your turn, or something is over. */
  private settle(f: Fight): void {
    for (;;) {
      if (battleOf(f).winner || (f.game.phase === 'roundOver' && !battleOf(f).draw)) break;
      const next = nextStep(f);
      if (!next) break;
      f = next;
    }
    this.fight = f;
    this.saved = withFight(this.saved, f);
    const { winner } = battleOf(f);
    if (winner) this.met.bosses.push({ id: bossOf(f.run)!.id, won: winner === 'you', coin: f.drawn });
  }
  /** The run as the page has written it down, after a fault: the robot goes on from there. */
  takeOver(saved: Saved): void {
    this.saved = saved;
    this.fight = null;
    if (saved.run?.steps) this.settle(openFight(saved.run, 'You'));
  }
}

// ---- how it has to look -----------------------------------------------------------------------
/** What the page shows, as `look` (hands.ts) reads it. Only what belongs to the place is there. */
export type Looks = Record<string, unknown> & { place: Place | string };
const SUITS: Record<Suit, string> = { hearts: 'Crimson', spades: 'Azure', clubs: 'Verdant', diamonds: 'Gold', white: 'Pearl', black: 'Onyx' };
/** A number as the page shows it (149.3K), without commas. */
const short = (n: number): string => big(n).replaceAll(',', '');
/** Special cards have other names in every theme. */
export const cardWord = (c: Card): string => (c.kind !== 'number' ? 'special' : isCrown(c) ? `The Crown (${SUITS[c.suit]})` : `${SUITS[c.suit]} ${c.rank}`);

const keeps = (run: Run, marks: { beads: number; burnt: number; ashes?: number }, asleep: KeepsakeId | null, table: boolean, thunder = false): string[] =>
  [...new Set(run.kit)].filter((id) => !table || !keepsake(id).use || keepsake(id).use === 'afterRound').map((id) => {
    const many = howMany(run.kit, id);
    const left = many - marks.burnt;
    const { beads } = marks;
    // What stands at its corner, and the same in words for whoever hears the page.
    const mark = id === asleep ? 'zzz (does nothing in this round)' : id === 'beads' && beads ? `${beads} (${beads} on the string)`
      : id === 'drum' && beads ? `${beads} (${beads} ${beads === 1 ? 'bid' : 'bids'} in a row)` : id === 'jar' && thunder ? 'now! (thunder in this round)' : id === 'feather' && marks.ashes ? 'ash (burnt in this fight)'
      : id === 'candle' && marks.burnt ? (left ? `${left} left (${left} left)` : 'out (burnt down)') : '';
    return `${id}${many > 1 ? ` ×${many}` : ''}${mark ? ` ${mark}` : ''}`;
  });

export function expected(w: Walk): Looks {
  const place = w.place();
  const { run, best } = w.saved;
  if (place === 'start') return { place, best: ROAD_LEVELS.map((d) => (d !== 'endless' && best[d] ? `${scoreText(best[d], d)}, ${roadStars(d, best[d].points)} of 3 stars` : '')) };
  if (place === 'choose') {
    const rest = Math.min(50, lifeWith(run!.kit, run!.bosses) - run!.life);
    return { place, offers: offerOf(run!), life: `${run!.life} of ${lifeWith(run!.kit, run!.bosses)} life`, beaten: run!.level === 'endless' ? run!.bosses % LAP : run!.bosses, bosses: Math.min(LAP, lengthOf(run!.level)), rest: rest > 0 && run!.bosses ? rest : null, keeps: keeps(run!, run!, null, false) };
  }
  if (place === 'meet') return { place, life: `${short(run!.life)} of ${short(lifeWith(run!.kit, run!.bosses))}, ${short(bossOf(run!)!.life.boss)}`, beaten: run!.level === 'endless' ? run!.bosses % LAP : run!.bosses, bosses: Math.min(LAP, lengthOf(run!.level)), keeps: keeps(run!, run!, null, false) };

  const f = w.fight!;
  const { game } = f;
  const b = battleOf(f);
  const v: PlayerView = roadView(getPlayerView(game, YOU_ID), game, f.run.kit, f.spied);
  const mine = v.currentPlayer === YOU_ID;
  const table: Looks = {
    place, round: game.round,
    you: [b.you, b.max.you], boss: [b.boss, b.max.boss],
    seats: v.players.map((p) => `${p.id}: bid ${(p.holdsHandOf ? p.playBid : p.bid) ?? '-'}, won ${p.tricksWon}${p.id === YOU_ID ? `, ${p.score} points` : ''}${v.othersHidden[p.id]?.length ? `, holds ${v.othersHidden[p.id]!.map(cardWord).join(' + ')}` : ''}`),
    keeps: keeps(f.run, b, b.winner ? null : sleeping(f), true, !b.winner && f.rounds.filter((x) => !x.undone).length % 2 === (game.phase === 'roundOver' ? 0 : 1)),
    powers: [...new Set(f.run.kit)].filter((id) => keepsake(id).use && keepsake(id).use !== 'afterRound').map((id) => { const left = usesLeft(f, id); return `${id}${left > 1 ? ` ×${left}` : ''}${canUse(f, id) ? '' : ' (off)'}`; }),
  };
  if (place === 'turn') return {
    ...table, phase: game.phase,
    trump: v.trump.suit ? SUITS[v.trump.suit] : 'none',
    hand: sortHand(v.hand).map((c) => c.id), hidden: v.hiddenCount,
    // (Behind the coin the last trick may still lie there: nobody sees it.)
    ...(game.phase === 'duel' ? {} : { trick: v.currentTrick.map((c) => cardWord(c.card)) }),
    can: game.phase === 'playing' && mine ? sortHand(v.hand).map((c) => c.id).filter((id) => v.legalCardIds.includes(id))
      : game.phase === 'bidding' ? Array.from({ length: v.handSize + 1 }, (_, bid) => bid).filter((bid) => yourMove(f, { type: 'bid', bid }).ok).map(String) : [],
  };
  const last = b.blows.at(-1)!;
  const both = b.blows.filter((x) => x.round === last.round);
  const result = {
    // Only your own points are to be seen in a fight (D-197).
    bids: { [YOU_ID]: game.history.at(-1)!.scoreDelta[YOU_ID]! },
    after: last.after === 'undone' ? 'undone' : both.find((x) => x.after)?.after ?? null,
  };
  if (place === 'round') return { ...table, result, buttons: [...b.can, b.lastChance ? 'take' : 'deal'] };
  const score = scoreOf(f);
  const won = b.winner === 'you';
  return { ...table, result, says: won && run ? `So far: ${scoreText(score, f.run.level)}. You go on with ${big(run.life)} life${run.life > b.you ? ` (+${big(run.life - b.you)} for the win)` : ''}.` : `${won ? 'You have walked the whole Road' : 'Your road ends here'}: ${scoreText(score, f.run.level)}, ${roadStars(f.run.level, score.points)} of 3 stars` };
}
/** The order of the seats, for whoever has to find a name. */
export const seatsOf = (f: Fight): string[] => battlePlayers(bossOf(f.run)!, 'You').map((p) => p.id);
export const orderOf = (run: Run): BossId[] => roadOrder(run.seed, run.level);
export { YOU_ID, currentPlayerId };
