// What a screen reader says at the table (D-144): everything that happens, once and in few words, and what you may do when
// it is your turn. Pure text, from one player's view and the one before it; narrator.tsx says it at the right moment.
import { ledSuit, sortHand, trickWinnerIndex } from '@wizard/game-engine';
import type { Card, CompletedTrick, ExtremeView, PlayedCard, PlayerView, SealSet, Suit, WildRule } from '@wizard/game-engine';

/** Names as the look on the screen has them. */
export type Names = {
  suit: Record<Suit, string>;
  special: Record<'wizard' | 'jester', string>;
  wild: Record<WildRule, { name: string; short: string }>;
};

type Table = { you: string | null; players: readonly { id: string; name: string }[]; currentTrick: PlayedCard[]; lastTrick: CompletedTrick | null };

const cards = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;
const points = (n: number) => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;
const and = (all: readonly string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
const who = (t: Table, id: string | null) => (id !== null && id === t.you ? 'You' : (t.players.find((p) => p.id === id)?.name ?? ''));
/** The same in the middle of a sentence. */
const within = (t: Table, id: string): string => (id === t.you ? 'you' : who(t, id));
/** Somebody who is called "You" is talked to as well. */
const verb = (name: string, one: string, you: string) => (name === 'You' ? you : one);

export const cardWord = (c: Card, n: Names): string => (c.kind === 'number' ? `${n.suit[c.suit]} ${c.rank}` : n.special[c.kind]);
/** "Crimson 2, 5; Azure 3; Jester": each colour is said once. */
export function handWords(hand: readonly Card[], n: Names): string {
  const groups: { suit: Suit | null; words: string[] }[] = [];
  for (const c of sortHand([...hand])) {
    const suit = c.kind === 'number' ? c.suit : null;
    const last = groups.at(-1);
    if (suit && last?.suit === suit) last.words.push(String((c as { rank: number }).rank));
    else groups.push({ suit, words: [cardWord(c, n)] });
  }
  return groups.map((g) => g.words.join(', ')).join('; ');
}

const trickKey = (t: CompletedTrick | null) => t?.cards.map((c) => c.card.id).join() ?? '';
/** The cards that the others played since `a`, and who won a trick. Your own card you have just chosen, so nobody repeats it. */
function plays(a: Table | null, b: Table, n: Names, won: (id: string) => string, own = false): string[] {
  const out: string[] = [];
  const say = (all: readonly PlayedCard[]) => { for (const c of all) if (own || c.playerId !== b.you) out.push(`${who(b, c.playerId)}: ${cardWord(c.card, n)}.`); };
  if (a && b.lastTrick && trickKey(a.lastTrick) !== trickKey(b.lastTrick)) {
    say(b.lastTrick.cards.slice(a.currentTrick.length));
    out.push(won(b.lastTrick.winner));
    say(b.currentTrick);
  } else say(b.currentTrick.slice(a?.currentTrick.length ?? 0));
  return out;
}

/** What has happened between two views; without one before (a new game, or the page was loaded again), how things stand. `draw`: a battle has no first place. */
export function happened(a: PlayerView | null, b: PlayerView, n: Names, own = false, draw = ''): string {
  const out: string[] = [];
  const old = a?.round === b.round ? a : null;
  const trump = b.trump.eachTrickLead ? "Each trick's first colour is trump." : b.trump.suit ? `Trump: ${n.suit[b.trump.suit]}.` : 'No trump.';
  if (b.phase === 'roundOver' || b.phase === 'gameOver' || b.phase === 'duel') {
    if (old) out.push(...plays(old, b, n, trickWon(b)));
    if (b.duel && (b.phase === 'duel' || old?.phase === 'duel')) {
      const verbs = (ids: string[]) => (ids.length > 1 || ids[0] === b.you ? 'are' : 'is');
      if (old?.phase !== 'duel') {
        const all = and(b.duel.players.map((id) => within(b, id)));
        out.push(draw ? `${draw} between ${all}.` : `A tie for first place between ${all}: the coin decides.`);
      }
      else for (const t of b.duel.tosses.slice(old.duel!.tosses.length)) {
        const lost = t.call === t.result ? t.others : t.callers;
        out.push(`${who(b, t.callers[0]!)} ${verb(who(b, t.callers[0]!), 'calls', 'call')} ${t.call}, and it is ${t.result}: ${and(lost.map((id) => within(b, id)))} ${verbs(lost)} out.`);
      }
    }
    return out.join(' ');
  }
  if (!old) {
    out.push(`Round ${b.round} of ${b.config.rounds}, ${cards(b.handSize)} each${b.tricks !== undefined && b.tricks !== b.handSize ? `, and ${b.tricks} ${b.tricks === 1 ? 'trick' : 'tricks'}` : ''}.`);
    if (b.wild) out.push(`Special rule: ${n.wild[b.wild].name}, ${n.wild[b.wild].short}.`);
    if (b.phase !== 'chooseTrump') out.push(trump);
    if (b.hand.length) out.push(`Your cards: ${handWords(b.hand, n)}.`);
    if (b.hiddenCount) out.push(`${b.hiddenCount} face down.`);
  } else if (old.phase === 'chooseTrump' && b.phase !== 'chooseTrump') out.push(trump);
  let bids = 0;
  for (const p of b.players) {
    if (p.bid === null || (old && old.players.find((x) => x.id === p.id)?.bid !== null)) continue;
    bids++;
    if (p.id !== b.you) out.push(`${p.name} bids ${p.bid}.`);
  }
  if (bids && b.players.every((p) => p.bid !== null)) out.push(`All bids together: ${b.players.reduce((sum, p) => sum + p.bid!, 0)} for ${b.tricks ?? b.handSize}.`);
  for (const c of b.adjust?.changes.slice(old?.adjust?.changes.length ?? 0) ?? []) {
    const sign = (d: number) => (d > 0 ? `plus ${d}` : `minus ${-d}`);
    if (c.by !== b.you) out.push(`${who(b, c.by)} changes ${c.target === b.you ? 'your bid' : `the bid of ${who(b, c.target)}`} by ${sign(c.delta)}, and their own by ${sign(2 * c.delta)}.`);
  }
  const me = b.players.find((p) => p.id === b.you);
  if (old && me?.holdsHandOf && !old.players.some((p) => p.holdsHandOf)) {
    out.push(`Every hand passes to the left. You play for the bid of ${who(b, me.holdsHandOf)}, ${me.playBid}. Your cards: ${handWords(b.hand, n)}.`);
  } else if (old?.hiddenCount && !b.hiddenCount) {
    out.push(`Your face-down cards: ${handWords(b.hand.filter((c) => !old.hand.some((x) => x.id === c.id)), n)}.`);
  }
  if (b.phase === 'playing') out.push(...plays(old, b, n, trickWon(b), own));
  return out.join(' ');
}
const trickWon = (v: PlayerView) => (id: string): string => {
  const p = v.players.find((x) => x.id === id);
  if (id !== v.you) return `${p?.name ?? ''} wins the trick.`;
  return `You win the trick: you have ${p!.tricksWon} and bid ${p!.playBid}.`;
};

/** Your turn, and what you may do. `notBid`: the bid that isn't allowed, or null. */
export function yourTurn(v: PlayerView, n: Names, notBid: number | null): string {
  switch (v.phase) {
    case 'chooseTrump': return 'Your turn: choose trump.';
    case 'bidding': {
      const before = v.players.filter((p) => p.bid !== null);
      return `Your turn: ${before.length ? '' : 'you go first. '}${before.length ? 'how' : 'How'} many tricks, 0 to ${v.tricks ?? v.handSize}?${before.length ? ` The others bid ${before.reduce((sum, p) => sum + p.bid!, 0)} so far.` : ''}${notBid !== null && notBid >= 0 && notBid <= (v.tricks ?? v.handSize) ? ` ${notBid} is not allowed.` : ''}`;
    }
    case 'adjustBids': return `Your turn: change another player's bid, or decline. Your bid: ${v.players.find((p) => p.id === v.you)?.bid}.`;
    case 'duel': return 'Your turn: call the coin, crown or cap.';
    default: return mayPlay(v, v.trump.suit, ledSuit(v.currentTrick, v.config.colourAfterWizardLead ?? true), n);
  }
}
function mayPlay(v: Table & { hand: Card[]; legalCardIds: string[] }, trump: Suit | null, led: Suit | null, n: Names): string {
  const legal = v.hand.filter((c) => v.legalCardIds.includes(c.id));
  const best = v.currentTrick.length ? v.currentTrick[trickWinnerIndex(v.currentTrick, trump)]! : null;
  const follows = !led || v.hand.some((c) => c.kind === 'number' && c.suit === led);
  return [
    best ? `Your turn: play a card. ${who(v, best.playerId)} would win with ${cardWord(best.card, n)}.` : 'Your turn: you play first.',
    led ? (follows ? `Follow ${n.suit[led]}.` : `You have no ${n.suit[led]}.`) : '',
    // All of them were said when they were dealt, and the hand is there to be read: only what is left of a choice is listed.
    v.hand.length === 1 ? `Your last card: ${handWords(legal, n)}.` : legal.length === v.hand.length ? 'You may play any card.' : `You may play: ${handWords(legal, n)}.`,
  ].filter(Boolean).join(' ');
}

/** A round or the game is over. `verdict`: how a boss battle ended, which points don't decide. `fight`: nobody's points but yours. */
export function result(v: PlayerView, verdict?: { title: string; sub: string } | null, fight = false): string {
  const last = v.history.at(-1);
  if (!last) return '';
  const over = v.phase === 'gameOver';
  const out: string[] = [];
  if (over && verdict) out.push(`${verdict.title} ${verdict.sub}.`);
  else if (over) {
    const name = who(v, v.winner);
    out.push(`Game over. ${v.winnerTeam !== null ? `Team ${'ABCDEF'[v.winnerTeam]} (${and(v.players.filter((p) => p.team === v.winnerTeam).map((p) => who(v, p.id)))}) wins` : `${name} ${verb(name, 'wins', 'win')}`}.`);
  } else out.push(`Round ${v.round} is over.`);
  const delta = v.you ? last.scoreDelta[v.you] : undefined;
  if (v.you && delta !== undefined) {
    const [bid, won] = [last.bids[v.you], last.tricksWon[v.you] || 'none'];
    out.push(`${last.chaos ? '' : `You bid ${bid} and won ${won}: `}${delta >= 0 ? 'plus' : 'minus'} ${points(Math.abs(delta))}${last.chaos ? ' for you' : ''}.`);
  }
  if (fight) return out.join(' ');
  if (v.teamScores) out.push(`${v.teamScores.map((s, i) => `Team ${'ABCDEF'[i]}: ${s}`).join(', ')}.`);
  const all = [...v.players].sort((a, b) => b.score - a.score || Number(b.id === v.winner) - Number(a.id === v.winner));
  out.push(`Totals: ${all.map((p) => `${who(v, p.id)} ${p.score}`).join(', ')}.`);
  return out.join(' ');
}

/** For somebody who takes long (a person, not a bot). */
export function waitingFor(v: PlayerView | ExtremeView): string {
  const does: Record<string, string> = { chooseTrump: 'choose trump', bidding: 'bid', duel: 'call the coin', adjustBids: 'decide on the double-edged sword', predict: 'predict', returnSeal: 'give back a seal' };
  return v.currentPlayer ? `Waiting for ${who(v, v.currentPlayer)} to ${does[v.phase] ?? 'play'}.` : '';
}

// ---- Sealed Fate -------------------------------------------------------------------------------------

function sealWords(s: SealSet, n: Names): string {
  const some = (k: number, name: string) => `${k} ${name}`;
  const all = [
    ...Object.entries(s.colours).filter(([, k]) => k > 0).map(([c, k]) => some(k, n.suit[c as Suit])),
    ...(s.white ? [some(s.white, 'white')] : []), ...(s.black ? [some(s.black, 'black')] : []),
  ];
  return all.length ? and(all) : 'no seals';
}
const count = (s: SealSet) => Object.values(s.colours).reduce((a, b) => a + b, 0) + s.white + s.black;

export function sealsHappened(a: ExtremeView | null, b: ExtremeView, n: Names): string {
  const old = a?.round === b.round ? a : null;
  const won = (id: string) => (id === b.you ? 'You win the trick.' : `${who(b, id)} wins the trick.`);
  if (b.phase === 'roundOver' || b.phase === 'gameOver') return old ? plays(old, b, n, won).join(' ') : '';
  const out: string[] = [];
  if (!old) out.push(`Round ${b.round} of ${b.config.rounds}. Trump: ${n.suit.hearts}. Your cards: ${handWords(b.hand, n)}.`);
  for (const p of b.players) {
    const was = old?.players.find((x) => x.id === p.id);
    if (!p.predicted || was?.predicted || p.id === b.you) continue;
    out.push(b.magician === p.id ? `${p.name} is the doomsayer.` : `${p.name} takes ${sealWords(p.seals, n)}.`);
  }
  out.push(...plays(old, b, n, won));
  for (const p of b.players) {
    const was = old?.players.find((x) => x.id === p.id);
    if (!was?.predicted || b.magician === p.id || count(was.seals) === count(p.seals)) continue;
    out.push(`${who(b, p.id)} ${p.id === b.you ? 'have' : 'has'} ${sealWords(p.seals, n)} left.`);
  }
  return out.join(' ');
}
export function yourTurnWithSeals(v: ExtremeView, n: Names): string {
  if (v.phase === 'predict') return `Your turn: which tricks will you win? Left in the pool: ${sealWords({ colours: v.pool, white: 0, black: 0 }, n)}.`;
  if (v.phase === 'returnSeal') return 'You won the trick: which seal do you give back?';
  return mayPlay(v, 'hearts', ledSuit(v.currentTrick), n);
}
export function sealResult(v: ExtremeView): string {
  const last = v.history.at(-1);
  if (!last) return '';
  const winners = v.winners.map((id) => who(v, id));
  return [
    v.phase === 'gameOver' ? `Game over. ${and(winners)} ${winners.length > 1 || winners[0] === 'You' ? 'win' : 'wins'}.` : `Round ${v.round} is over.`,
    v.you ? `This round: ${points(last.penalty[v.you] ?? 0)} for you.` : '',
    `Totals, the fewest win: ${[...v.players].sort((a, b) => a.penalty - b.penalty).map((p) => `${who(v, p.id)} ${p.penalty}`).join(', ')}.`,
  ].filter(Boolean).join(' ');
}
