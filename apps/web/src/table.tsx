// The game table, driven only by a PlayerView. Used by the online game and by solo mode.
import { ruleBadges, rulesInPlay } from './ruletips.tsx';
import type { Badge, RuleTip } from './ruletips.tsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { DUEL_DIE, deckSuits, ledSuit, sortHand, trickWinnerIndex } from '@wizard/game-engine';
import type { BidState, Card, CompletedTrick, LessonMove, Look, PlayedCard, PlayerView, RoundResult, SideBet, SideBetResult, Suit, WildRule } from '@wizard/game-engine';
import { ROUND_BREAK_MS, STAND_IN_AFTER_MS } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { DealerCoin, ScoreShield, Sprite, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { D20 } from './art/data.ts';
import { cardURL } from './art/cardart.ts';
import { say } from './art/theme.ts';
import { CardBack, MiniCard, PixelCard, cardName } from './art/PixelCard.tsx';
import { reducedMotion, useCountUp, usePulse, useTimers } from './art/motion.ts';
import { play } from './fx/audio.ts';
import { scoreTone } from './fx/synth.ts';
import { crackURL } from './art/crack.ts';
import { hitMs, showMs } from './art/moves.ts';
import { Ribbon, bidVerdict, useStakes } from './stakes.tsx';
import { warmUp } from './fx/cardsounds.ts';
import { quake, scoreEffect, shake } from './fx/cardfx.ts';
import { GameMenu } from './menu.tsx';
import { choose, useKeys, usingKeyboard } from './keys.ts';
import { Sheet } from './scores.tsx';
import { Spoken } from './spoken.tsx';
import { useTableKeys } from './tablekeys.ts';
import { TurnWheel } from './turnwheel.tsx';
import { useTrumpReveal } from './trumpreveal.tsx';
import { TableScene } from './tablescene.tsx';
import { atTable, BidPips, BotBadge, CARD_LAND_MS, TRICK_SAID_MS, TableOverlay, TopBar, TrickCards, TrumpChip, seatSpots, seatVars, useActiveChipInView, useCompactLayout, useGameScreen, useTurnTitle, useBarOverflow, useSeating, useShortScreen, leadsAfter } from './shell.tsx';
import type { MenuOptions } from './menu.tsx';

type Props = {
  view: PlayerView;
  onAction: (a: ClientAction) => void;
  /** Player ids currently offline (online games only). */
  offline?: Set<string>;
  /** One-screen play: the viewer is always whoever must act (not used by any screen at the moment). */
  hotseat?: boolean;
  disabled?: boolean;
  /** What the Menu offers (Resume, New game, Main menu…). */
  menu: MenuOptions;
  gameOverExtra?: ReactNode;
  error?: string | null;
  /** Local time at which the next round is dealt automatically (round break), if known. */
  nextRoundAt?: number | null;
  /** Shown at the end of a round instead of the automatic countdown (solo: a "Next round" button). */
  roundOverExtra?: ReactNode;
  /** Small label under a player's name, e.g. "BOT · HARD" or "BOT PLAYING". */
  seatTags?: Record<string, string>;
  /** Boss battles: a strip under the top bar. `settled` is false while the round's last trick is still on the table. */
  banner?: (settled: boolean) => ReactNode;
  /** Boss battles: how it ended, instead of the winner on points. */
  verdict?: { title: string; sub: string; won: boolean };
  /** Boss battles: the boss's own rules, as chips in the top bar, and what comes first in the Rules pop-up. */
  house?: readonly Badge[];
  first?: readonly RuleTip[];
  /** Boss battles: why there is a dice duel, instead of the tie on points. */
  drawText?: string;
  /** The tutorial: the Jester speaks in the action bar, instead of the usual prompt. */
  coach?: Coach;
  /** Online: say "Your turn" in the tab title while the tab is in the background. */
  turnTitle?: boolean;
};

export type Coach = {
  /** Changes with everything he says (the hand unlocks again after a move he didn't accept). */
  id: string;
  /** Empty: he is about to speak. */
  text: string;
  /** He explains something: go on with this button. The table waits, and a finished trick stays on it. */
  button?: { label: string; go: () => void };
  /** He holds the table (a word is coming, or being said). */
  holds: boolean;
  /** The move he points at: the table finds the button for it, one after the other where it takes several. */
  point?: LessonMove;
  /** What he points at while he explains: a place at the table, or the plates of these players. */
  look?: Look;
  /** He says no: the bubble shakes. */
  no?: boolean;
  /** "Lesson 2 / 7", in place of the round. Short, so that the top bar keeps its lines on phones; the badge names the mode. */
  label: string;
  /** The Jester lets you play: the turn wheel and the colour to follow are there as in a real game. */
  loose?: boolean;
};

const JESTER: Card = { id: 'coach', kind: 'jester' };

/**
 * The Jester's face, what he says word by word (D-099), and the button to go on, once he has finished. A click on his
 * words, or Space where he only explains, and all of them are there.
 */
export function CoachWords({ coach }: { coach: Coach }) {
  const [all, setAll] = useState(false);
  const [said, setSaid] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const button = coach.button;
  const hurry = () => setAll(true);
  useKeys({ Space: hurry, Enter: hurry }, { on: !!button && !said });
  useEffect(() => { if (said && usingKeyboard()) choose(next.current); }, [said]);
  return (
    <div className={`coach ${coach.no ? 'no' : ''}`}>
      <span className="coach-face" aria-hidden="true"><img src={cardURL(JESTER, 'medieval')} alt="" draggable={false} /></span>
      <p className={`coach-say ${said ? '' : 'saying'}`} onClick={hurry}>{coach.text ? <Spoken text={coach.text} all={all} onSaid={() => setSaid(true)} /> : <span className="thinking" aria-hidden="true"><i /><i /><i /></span>}</p>
      {button && <button className={`primary coach-next ${said ? '' : 'later'}`} ref={next} disabled={!said} onClick={button.go}>{button.label}</button>}
    </div>
  );
}
/** Classes for the table: with a coach the words have a row of their own, and `look-…` marks what he explains. */
export function coachClass(coach: Coach | undefined, atEnd: boolean): string {
  return coach ? `has-coach ${coach.loose ? '' : 'no-wheel'} ${atEnd ? 'coach-end' : ''} ${typeof coach.look === 'string' ? `look-${coach.look}` : ''}` : '';
}
/** Is this player's plate one of those he explains? */
export const coachShows = (coach: Coach | undefined, id: string): boolean => Array.isArray(coach?.look) && coach.look.includes(id);

/** How long a finished trick stays on the table before it is swept to its winner. */
const TRICK_HOLD_MS = 1500;
const TRICK_SWEEP_MS = 450;
/** The round's last trick stays this long before it is swept and the round summary shows. */
export const END_HOLD_MS = 1200;
/** …but never less than the last card needs to land, play its show and be back in its card (up to 2.3 s, D-067). */
export function holdFor(trick: CompletedTrick, least: number): number {
  const last = trick.cards.at(-1);
  return last && !reducedMotion() ? Math.max(least, CARD_LAND_MS - 60 + showMs(last.card) + 80) : least;
}

/** Why this trick is won, in a few words (D-096): most of all when two Wizards were played, or the bid was reached already. */
function whyWon(trick: readonly PlayedCard[], trump: Suit | null): string {
  const best = trick[trickWinnerIndex(trick, trump)]!.card;
  const same = trick.filter((p) => p.card.kind === best.kind).length;
  if (best.kind === 'wizard') return say(same > 1 ? 'The first Wizard wins' : 'A Wizard always wins');
  if (best.kind === 'jester') return say('Only Jesters: the first one wins');
  const colour = trick.filter((p) => p.card.kind === 'number' && p.card.suit === best.suit).length;
  if (best.suit === trump) return colour > 1 ? 'The highest trump wins' : `The only trump wins`;
  return colour > 1 ? `The highest ${SUIT_NAME[best.suit]} wins` : `Nobody else played ${SUIT_NAME[best.suit]}`;
}

/** What the Jester's wheel (EX9) can land on. */
export const WILD_INFO: Record<WildRule, { name: string; short: string }> = {
  halfBlind: { name: 'Half-blind', short: 'some of your cards are face down' },
  sideBets: { name: 'Side bets', short: "bet 10 on someone else's tricks" },
  doubleEdge: { name: 'Sword', short: "change a bid, but yours moves twice as far" },
  chaos: { name: 'Chaos', short: 'bid, then every hand moves on' },
  doublePoints: { name: 'Double points', short: 'everything counts twice' },
};

/** Teams (EX6): a letter and a colour per team. */
const TEAMS = [
  { name: 'A', colour: '#7e1d18' },
  { name: 'B', colour: '#1b3f80' },
  { name: 'C', colour: '#2f6b2f' },
  { name: 'D', colour: '#6a4699' },
  { name: 'E', colour: '#8a5a12' },
  { name: 'F', colour: '#2a6f73' },
];
function TeamBadge({ team }: { team: number }) {
  const t = TEAMS[team] ?? { name: String(team + 1), colour: '#3b2a1c' };
  return <span className="team-badge" style={{ '--team': t.colour } as CSSProperties}>Team {t.name}</span>;
}
/** "Team A (Ana & Cy)" */
function teamLabel(view: PlayerView, team: number): string {
  const names = view.players.filter((p) => p.team === team).map((p) => p.name);
  return `Team ${TEAMS[team]?.name ?? team + 1} (${names.join(' & ')})`;
}

export function GameTable({ view, onAction, offline, hotseat, disabled, menu, gameOverExtra, error, nextRoundAt, seatTags, roundOverExtra, turnTitle, banner, verdict, house, first, drawText, coach }: Props) {
  useGameScreen();
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '';
  const actor = view.currentPlayer;
  const myTurn = actor !== null && actor === view.you && !disabled;
  const who = hotseat ? nameOf(actor) : 'Your turn';
  // During a dice duel the last round's scores stay on screen, as at the end of any round.
  const roundOver = view.phase === 'roundOver' || view.phase === 'gameOver' || view.phase === 'duel';
  const last = view.history.at(-1);

  let prompt: string;
  let hint = '';
  if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (view.phase === 'gameOver') prompt = 'Game over';
  else if (!myTurn) {
    const verb = view.phase === 'chooseTrump' ? 'choose trump' : view.phase === 'bidding' ? 'bid' : view.phase === 'duel' ? 'guess'
      : view.phase === 'adjustBids' ? 'decide on the double-edged sword' : 'play';
    prompt = `Waiting for ${nameOf(actor)} to ${verb}…`;
    if (actor && offline?.has(actor)) hint = `They are offline. If they don't come back within ${STAND_IN_AFTER_MS / 1000} s, a bot plays for them.`;
  } else if (view.phase === 'chooseTrump') prompt = `${who}: ${say('a Wizard')} was turned up, choose trump`;
  else if (view.phase === 'bidding') prompt = `${who}: how many tricks?`;
  else if (view.phase === 'duel') prompt = `${who}: pick a number for the die`;
  else if (view.phase === 'adjustBids') prompt = `${who}: change another player's bid?`;
  else prompt = `${who}: play a card`;

  // Option: the last bidder may not make the bids add up to the hand size.
  const placed = view.players.filter((p) => p.bid !== null);
  const isLastBidder = placed.length === view.players.length - 1;
  const forbiddenBid =
    view.config.forbidBidSumEqualsHandSize && isLastBidder
      ? view.round - placed.reduce((a, p) => a + (p.bid ?? 0), 0)
      : null;

  // ---- finished trick: hold it on the table, then sweep it away ------------------------
  const lastKey = view.lastTrick ? `${view.round}:${view.lastTrick.cards.map((c) => c.card.id).join(',')}` : '';
  const [held, setHeld] = useState<{ key: string; trick: CompletedTrick; sweeping: boolean } | null>(null);
  const prevLastKey = useRef(lastKey);
  const coachHolds = useRef(false);
  coachHolds.current = !!coach?.holds;
  const later = useTimers();
  useEffect(() => {
    if (lastKey === prevLastKey.current) return;
    prevLastKey.current = lastKey;
    if (!view.lastTrick || view.phase !== 'playing') {
      setHeld(null);
      return;
    }
    const key = lastKey;
    const hold = holdFor(view.lastTrick, TRICK_HOLD_MS);
    setHeld({ key, trick: view.lastTrick, sweeping: false });
    if (!hotseat && view.lastTrick.winner === view.you) play('trick-won', { delay: hold - 300 }); // as the last character goes back in
    const sweep = () => {
      if (coachHolds.current) return later(sweep, 150);
      setHeld((h) => (h?.key === key ? { ...h, sweeping: !reducedMotion() } : h));
      play('sweep', { volume: 0.7 });
      later(() => setHeld((h) => (h?.key === key ? null : h)), TRICK_SWEEP_MS);
    };
    later(sweep, hold);
  }, [lastKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- end of a round: the last trick is held and swept like any other, then the summary shows ----
  // (only when the round ends while you watch; after a reload the summary shows at once)
  const [endHold, setEndHold] = useState<'hold' | 'sweep' | 'done' | null>(null);
  const prevPhase = useRef(view.phase);
  /** How long the round's last trick is held (0: the round was already over): the score sounds and coins wait for it. */
  const endHoldMs = useRef(0);
  // A layout effect: the summary must not flash for one frame before the hold starts.
  useLayoutEffect(() => {
    const was = prevPhase.current;
    prevPhase.current = view.phase;
    const ended = view.phase === 'roundOver' || view.phase === 'gameOver' || view.phase === 'duel';
    if (was === 'playing' && ended && view.lastTrick) {
      setEndHold('hold');
      const hold = holdFor(view.lastTrick, END_HOLD_MS);
      endHoldMs.current = hold;
      later(() => setEndHold(reducedMotion() ? 'done' : 'sweep'), hold);
      later(() => setEndHold('done'), hold + TRICK_SWEEP_MS);
    } else {
      endHoldMs.current = 0;
      if (!ended) setEndHold(null);
    }
  }, [view.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // The round has ended just now and the layout effect above hasn't run yet: already holding. (Without this the results
  // were there for one render and gone again, and in boss battles the last round's blow was shown a second time.)
  const justEnded = roundOver && endHold === null && prevPhase.current === 'playing' && !!view.lastTrick;
  const endHolding = roundOver && (justEnded || endHold === 'hold' || endHold === 'sweep');

  let trickCards = view.currentTrick;
  let trickMode: 'current' | 'held' | 'last' | 'none' = 'current';
  let winner: string | null = null;
  if (view.currentTrick.length === 0) {
    if (held && view.phase === 'playing') {
      trickCards = held.trick.cards;
      trickMode = 'held';
      winner = held.trick.winner;
    } else if (view.phase === 'playing' && view.lastTrick && lastKey !== prevLastKey.current) {
      // Just finished, and not held yet (the effect above runs after this render). Without this the cards would be
      // gone for a moment and come back as new ones, and every character would play its show again.
      trickCards = view.lastTrick.cards;
      trickMode = 'held';
      winner = view.lastTrick.winner;
    } else if (roundOver && view.lastTrick && endHold !== 'done') {
      trickCards = view.lastTrick.cards;
      trickMode = 'last';
      winner = view.lastTrick.winner;
    } else trickMode = 'none';
  }

  // A finished trick: who won it is shown and said once its last card lies on the table, not while it is in the air. (The
  // words used to come first, and the gold tag was still on somebody else's card.)
  const doneKey = winner ? lastKey : '';
  const [saidKey, setSaidKey] = useState('');
  useEffect(() => {
    if (!doneKey) return;
    const t = setTimeout(() => setSaidKey(doneKey), TRICK_SAID_MS);
    return () => clearTimeout(t);
  }, [doneKey]);
  const said = saidKey === doneKey;
  /** The tricks as the table shows them: the last one counts once it has been said who won it. */
  const shownWon = (p: { id: string; tricksWon: number }) => p.tricksWon - (winner === p.id && !said && !(roundOver && !endHolding) ? 1 : 0);

  // ---- round-start banner (round end/game over: the prompt itself becomes a ribbon) ----------
  const [herald, setHerald] = useState<{ id: number; title: string; sub: string; wheel?: boolean } | null>(null);
  const heraldId = useRef(0);
  // Double-edged sword: a seat's bid before the changes (null when unchanged).
  const bidWas = (id: string): number | null => {
    const was = view.originalBids[id];
    const now = view.players.find((p) => p.id === id)?.bid;
    return was !== undefined && now !== null && now !== undefined && was !== now ? was : null;
  };
  const me = view.players.find((p) => p.id === (hotseat ? actor : view.you));
  /** "Ana's" or, for you, "Your" (chaos labels). */
  const whose = (id: string) => (!hotseat && id === view.you ? 'Your' : `${nameOf(id)}'s`);
  // Chaos: a banner when the hands pass to the left.
  const passed = view.phase === 'playing' && view.players.some((p) => p.holdsHandOf);
  useEffect(() => {
    if (!passed) return;
    const id = ++heraldId.current;
    setHerald({ id, title: 'Chaos!', sub: 'Every hand passes to the left' });
    play('shuffle');
    later(() => setHerald((h) => (h?.id === id ? null : h)), 2300);
  }, [passed, view.round]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (roundOver) return;
    const id = ++heraldId.current;
    const rule = view.wild ? WILD_INFO[view.wild] : null;
    setHerald(rule
      ? { id, wheel: true, title: `${rule.name}!`, sub: `Round ${view.round} · ${rule.short}` }
      : { id, title: `Round ${view.round}`, sub: `${view.round} ${view.round === 1 ? 'card' : 'cards'} each` });
    later(() => setHerald((h) => (h?.id === id ? null : h)), rule ? 3000 : 1700);
  }, [view.round]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = view.players.find((p) => p.id === view.winner);
  const winnerText = !top
    ? ''
    : view.winnerTeam !== null && view.teamScores
      ? `${teamLabel(view, view.winnerTeam)} wins with ${view.teamScores[view.winnerTeam]} points`
      : `${top.name} wins with ${top.score} points`;

  const dealing = usePulse(view.round, 1600, true);

  // ---- sound + particles -------------------------------------------------------------------
  // At the table the calmer "thinking" music plays; leaving the table goes back to the menu music.
  useEffect(() => {
    warmUp();
    return atTable();
  }, []);
  const tableRef = useRef<HTMLDivElement>(null);
  // A card that newly appears on the table: its sound, its rank's voice and its particle effect.
  const trickIds = trickCards.map((pc) => pc.card.id).join(',');
  const seenIds = useRef(new Set(trickCards.map((pc) => pc.card.id)));
  useEffect(() => {
    const fresh = trickCards.filter((pc) => !seenIds.current.has(pc.card.id));
    seenIds.current = new Set(trickCards.map((pc) => pc.card.id));
    fresh.forEach((pc, i) => {
      later(() => play('play', { land: CARD_LAND_MS }), i * 200);
      // It lands, and its character comes out with its effects and its sound (LivingCard); the table shakes at the blow.
      const force = quake(pc.card);
      if (force) later(() => shake(tableRef.current, force === 2), CARD_LAND_MS - 60 + hitMs(pc.card));
    });
  }, [trickIds]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new round: shuffle, then a few cards slide out.
  useEffect(() => {
    if (roundOver) return;
    if (view.round === 1) play('round-start', { delay: 1200 });
    play('shuffle');
    for (let i = 0; i < Math.min(view.round, 6); i++) play('deal', { delay: 650 + i * 110, rate: 0.95 + Math.random() * 0.1 });
  }, [view.round]); // eslint-disable-line react-hooks/exhaustive-deps

  // Round end: a jingle, coins or a sad slide, and coins/smoke over every shield.
  useEffect(() => {
    if (!roundOver || !last) return;
    // A duel just ended: the round's coins were already shown when it began.
    if (view.phase === 'gameOver' && view.duel) return void play('game-over', { delay: 2200 });
    const wait = Math.max(0, endHoldMs.current - 300);
    const mine = hotseat || !view.you ? null : (last.scoreDelta[view.you] ?? null);
    if (view.phase === 'gameOver') play(verdict && !verdict.won ? 'round-bad' : 'game-over', { delay: 300 + wait });
    else play(mine === null || mine >= 0 ? 'round-good' : 'round-bad', { delay: 300 + wait });
    if (mine === null || mine >= 0) {
      play('coins', { delay: 700 + wait });
      scoreTone(true, wait);
    } else scoreTone(false, wait);
    view.players.forEach((p, i) => {
      const d = last.scoreDelta[p.id] ?? 0;
      later(() => {
        // Compact seats (many players on a phone) have no shield: the coins rise from the score.
        const el = tableRef.current?.querySelector(`[data-seat="${p.id}"] .shield-frame`);
        const box = el?.getBoundingClientRect().width ? el : tableRef.current?.querySelector(`[data-seat="${p.id}"] .seat-score`);
        if (!box) return;
        const r = box.getBoundingClientRect();
        scoreEffect(r.left + r.width / 2, r.top + r.height * 0.4, d >= 0);
        if (d > 0) play('chip', { volume: 0.5, rate: 0.9 + i * 0.05 });
      }, 500 + wait + i * 120);
    });
  }, [roundOver, view.phase, last?.round]); // eslint-disable-line react-hooks/exhaustive-deps

  // Your turn (online): a soft pluck.
  useEffect(() => {
    if (myTurn && !hotseat && view.phase !== 'roundOver' && view.phase !== 'gameOver') play('turn');
  }, [myTurn, view.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (error) play('error');
  }, [error]);
  const hand = sortHand(view.hand);

  // ---- input locks against misclicks --------------------------------------------------------
  // 1. While a finished trick is still on the table (held, then swept), nobody can play yet.
  const holding = trickMode === 'held';
  // 2. After you send a move, the hand stays locked until the table updates (or 1.2 s pass).
  const duelKey = view.duel ? `${view.duel.rolls.length}:${Object.keys(view.duel.guesses).length}` : '';
  const tableKey = `${view.round}|${view.phase}|${view.currentPlayer}|${view.currentTrick.length}|${lastKey}|${duelKey}|${coach?.id ?? ''}`;
  const [sentAt, setSentAt] = useState<string | null>(null);
  const sending = sentAt === tableKey;
  const send = (a: ClientAction) => {
    if (sending) return;
    setSentAt(tableKey);
    later(() => setSentAt((k) => (k === tableKey ? null : k)), 1200);
    onAction(a);
  };
  // 3. Bids wait until the cards have been dealt.
  const bidLocked = dealing || sending;

  // ---- side bets (EX5): chosen in the bid panel, sent with the bid; reset for every new bidder ----
  const [bet, setBet] = useState<{ target: string; tricks: number | null } | null>(null);
  useEffect(() => setBet(null), [view.round, actor]);
  const betIncomplete = bet !== null && bet.tricks === null;
  /** The tutorial: the move he points at. A side bet comes before the bid. */
  const goal = coach?.point;
  const goalBid = goal && 'bid' in goal ? goal : null;
  const betReady = !goalBid || (goalBid.bet?.target === bet?.target && goalBid.bet?.tricks === (bet?.tricks ?? undefined));

  // ---- half-blind: the face-down cards flip over when the last bid is in -----------------------
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const before = useRef({ hidden: view.hiddenCount, ids: view.hand.map((c) => c.id), round: view.round });
  useEffect(() => {
    const prev = before.current;
    before.current = { hidden: view.hiddenCount, ids: view.hand.map((c) => c.id), round: view.round };
    if (prev.round !== view.round || prev.hidden === 0 || view.hiddenCount > 0) return;
    const fresh = new Set(view.hand.map((c) => c.id).filter((id) => !prev.ids.includes(id)));
    if (fresh.size === 0) return;
    setRevealed(fresh);
    play('page');
    later(() => setRevealed(new Set()), 900);
  }, [view.hiddenCount, view.round]); // eslint-disable-line react-hooks/exhaustive-deps

  useTableKeys(tableRef, myTurn);

  // ---- layout: seats around the table, the trick between them ------------------------------------
  const n = view.players.length;
  const spots = seatSpots(view.players.map((p) => p.id), hotseat ? actor : view.you);
  const seatsRef = useRef<HTMLElement>(null);
  useActiveChipInView(seatsRef, Array.isArray(coach?.look) ? coach.look[0]! : actor);
  const turnPhase = ['bidding', 'playing', 'chooseTrump', 'adjustBids'].includes(view.phase);
  const yourMove = myTurn && turnPhase && !holding;

  useTurnTitle(myTurn && turnPhase, !!turnTitle && !hotseat);
  const handCount = hand.length + view.hiddenCount;
  // Trump comes up in the middle and flies to its chip, before the first bid of every round.
  const noBids = view.players.every((p) => p.bid === null);
  const reveal = useTrumpReveal(view, coach ? coach.look === 'trump' : noBids && (view.phase === 'bidding' || view.phase === 'chooseTrump'), view.currentTrick.length > 0);
  const stakes = useStakes({
    on: view.phase === 'playing' || roundOver,
    round: view.round,
    players: view.players.map((p) => ({ id: p.id, bid: p.playBid, won: shownWon(p) })),
    you: hotseat ? null : view.you,
    leading: trickCards.length > 0 && !(winner && said) ? (trickCards[trickWinnerIndex(trickCards, view.trump.suit)]?.playerId ?? null) : null,
    cards: trickCards.length,
    landMs: leadsAfter(trickCards.length),
    table: tableRef,
  });
  const compact = useCompactLayout();
  const arenaRef = useRef<HTMLElement>(null);
  const wheel = !hotseat && turnPhase && (!coach || coach.loose) ? (
    <TurnWheel players={view.players} actor={actor} you={view.you} wait={dealing || holding || herald !== null || reveal.busy} />
  ) : null;
  // The size of your cards goes by how many you were dealt, so that they (and the table) don't grow with every card you play.
  const dealt = useRef({ round: 0, cards: 0 });
  if (dealt.current.round !== view.round || dealt.current.cards < handCount) dealt.current = { round: view.round, cards: handCount };
  const handBoost = compact && !hotseat ? phoneHandBoost(dealt.current.cards) : 1;
  const barRef = useRef<HTMLElement>(null);
  useBarOverflow(barRef);
  /** At the end of a round the sign says how your bid went; at the end of the game, who won. */
  const bidWords = view.phase === 'roundOver' && !hotseat ? bidVerdict(last, view.you) : null;
  /** Nothing to do or to read in the action bar: the round's results lie over it. */
  const idle = roundOver && !endHolding && view.phase !== 'duel' && !error && !hint && !coach;
  // The words lie on the table, except where they need more room than it has, or where the results lie over it.
  const short = useShortScreen();
  const apart = short || !!coach || (roundOver && !endHolding && !idle);
  const m = view.config.modifiers;
  // These have a line to say in the action bar in every round: it gets the room from the start.
  const blind = m?.halfBlind || view.wild === 'halfBlind';
  const chaos = m?.chaos || view.wild === 'chaos';
  const marked = m?.sideBets || m?.doubleEdge || view.wild === 'sideBets' || view.wild === 'doubleEdge';
  const extraLine = view.config.forbidBidSumEqualsHandSize || !!(m?.halfBlind || m?.chaos || m?.wild);
  // Plates that have a marker while cards are played have the room for it from the start (face-down cards are gone by then).
  const more = chaos || marked || view.teamScores ? 22 : 0;
  const seating = useSeating(arenaRef, spots, compact, apart, { ...(n > 6 ? { w: 158, h: 54 + more } : { w: 212, h: 64 + more }), phone: 48 + (more && 20) });
  return (
    <div className={`table game ${n > 6 ? 'many-players' : n === 6 ? 'six-players' : ''} ${banner ? 'has-banner' : ''} ${extraLine ? 'extra-line' : ''} ${chaos ? 'seats-chaos' : blind ? 'seats-blind' : marked ? 'seats-marked' : ''} ${coachClass(coach, roundOver && !endHolding)} ${view.phase === 'duel' ? 'has-duel' : ''} ${apart ? 'apart' : ''} ${view.phase !== 'playing' && !holding ? 'no-trick' : ''}`} ref={tableRef}
      style={{ ...seating.vars, ...(handBoost !== 1 ? { '--hand-boost': handBoost } : {}) } as CSSProperties}>
      <TopBar
        round={view.round}
        rounds={view.config.rounds}
        {...(coach ? { title: coach.label } : {})}
        badges={[...(house ?? []), ...ruleBadges(view)]}
        menu={<GameMenu options={menu} rules={rulesInPlay(view, first)} scoreboard={view.history.length > 0 ? <ScoreSheet view={view} hotseat={hotseat ?? false} /> : null} />}
      >
        <span className={`trump-spot ${reveal.chip} ${coach?.look === 'trump' && !reveal.busy ? 'pointed' : ''}`}><ClassicTrump view={view} /></span>
        <BidMeter view={view} />
        {view.teamScores && (
          <section className="team-strip" aria-label="Team scores">
            {view.teamScores.map((score, team) => (
              <span key={team} className={`team-score ${view.winnerTeam === team ? 'won' : ''}`}>
                <TeamBadge team={team} />
                <span className="team-members">{view.players.filter((p) => p.team === team).map((p) => p.name).join(' & ')}</span>
                <b>{score}</b>
              </span>
            ))}
          </section>
        )}
      </TopBar>
      {banner?.(!endHolding)}

      <TableScene table={seating.table} arena={arenaRef} />
      <section className={`arena ${seating.places ? 'ring' : 'strip'}`} ref={arenaRef} data-table={seating.table ? Object.values(seating.table).map(Math.round).join(' ') : undefined}>
        {/* Desktop: plaques around the oval. Phones (and 7–12 players on phones, X02): a strip of chips. */}
        <section className="shields seats" aria-label="Scoreboard" ref={seatsRef}>
          {view.players.map((p) => (
            <Seat
              key={p.id}
              id={p.id}
              name={p.name}
              score={p.score}
              bid={p.holdsHandOf ? p.playBid : p.bid}
              won={shownWon(p)}
              stands={stakes.of(p.id)}
              danger={stakes.danger && p.id === view.you}
              word={!hotseat && p.id === view.you ? stakes.word : null}
              dealer={p.isDealer}
              active={p.id === actor && turnPhase}
              away={offline?.has(p.id) ?? false}
              you={!hotseat && p.id === view.you}
              pointed={coachShows(coach, p.id)}
              delta={roundOver && last && endHold !== 'hold' ? (last.scoreDelta[p.id] ?? null) : null}
              deltaKey={last?.round ?? 0}
              tag={seatTags?.[p.id] ?? null}
              team={p.team}
              style={seatVars(spots.get(p.id), n, seating.places?.get(p.id))}
              extra={
                p.team !== null || view.othersHidden[p.id]?.length || view.mySideBet?.target === p.id || p.holdsHandOf || bidWas(p.id) !== null ? (
                  <>
                    {p.team !== null && <TeamBadge team={p.team} />}
                    {p.holdsHandOf && (
                      <span className="chaos-marker" title={`Plays ${whose(p.holdsHandOf).toLowerCase()} cards and bid`}>
                        {whose(p.holdsHandOf)} cards
                      </span>
                    )}
                    {bidWas(p.id) !== null && (
                      <span className="de-marker" title="Changed by the double-edged sword">
                        {p.holdsHandOf ? 'own bid ' : ''}was {bidWas(p.id)}
                      </span>
                    )}
                    {view.mySideBet?.target === p.id && (
                      <span className="sb-marker" title="Your secret side bet on this player">
                        your bet: {view.mySideBet.tricks}
                      </span>
                    )}
                    {view.othersHidden[p.id]?.length ? (
                      <span className="seat-hidden" aria-label={`${p.name} can't see:`}>
                        <span className="seat-hidden-label" aria-hidden="true">can't see</span>
                        {view.othersHidden[p.id]!.map((c) => <MiniCard key={c.id} card={c} />)}
                      </span>
                    ) : null}
                  </>
                ) : null
              }
            />
          ))}
        </section>

        <section className="trick"
          aria-label={trickMode === 'current' ? 'Current trick' : 'Last trick'}>
          {trickMode === 'none' && view.lastTrick && view.phase === 'playing' && (
            <p className="table-note">Last trick won by {nameOf(view.lastTrick.winner)}</p>
          )}
          {trickMode === 'none' && !view.lastTrick && view.phase === 'playing' && (
            <p className="table-note">{!hotseat && actor === view.you ? 'You lead' : `${nameOf(actor)} leads`} the first trick</p>
          )}
          {trickCards.length > 0 && (
            <TrickCards cards={trickCards} places={seating.cards} you={view.you} winner={said ? winner : null} leading={trickCards[trickWinnerIndex(trickCards, view.trump.suit)]?.playerId ?? null}
              sweeping={(!!held?.sweeping && trickMode === 'held') || (endHold === 'sweep' && trickMode === 'last')} nameOf={nameOf} />
          )}
        </section>

        {reveal.card}
        {herald && (
          <div className={`herald ${herald.wheel ? 'wheel' : herald.title.startsWith('Round') ? 'brief' : ''}`} key={herald.id} aria-hidden="true">
            <span className="herald-title">{herald.title}</span>
            {herald.sub && <span className="herald-sub">{herald.sub}</span>}
          </div>
        )}
      </section>
      {roundOver && last && !endHolding && (
        <TableOverlay label={view.phase === 'gameOver' ? 'Game over' : `Round ${view.round} results`} whole={idle}>
          {view.phase !== 'duel' && (
            <Ribbon key={`${view.round}-${view.phase}`} title={verdict ? verdict.title : bidWords ? bidWords.title : prompt}
              sub={verdict ? verdict.sub : bidWords ? bidWords.sub : view.phase === 'gameOver' && top ? `${winnerText}${view.duel ? ', after a dice duel' : ''}` : 'Scores are in'}
              look={bidWords?.made ? 'made' : ''} party={!!bidWords?.made && endHoldMs.current > 0} />
          )}
          <RoundSummary view={view} plain={!!verdict}>
            {view.phase === 'duel'
              ? null
              : view.phase === 'roundOver'
              ? (roundOverExtra ?? <NextRoundCountdown round={view.round + 1} at={nextRoundAt ?? null} />)
              : gameOverExtra}
          </RoundSummary>
          {/* The full score sheet is behind its button in the top bar; when the game ends it is also shown here. */}
          {view.phase === 'gameOver' && !verdict && view.history.length > 0 && <ScoreSheet view={view} hotseat={hotseat ?? false} />}
        </TableOverlay>
      )}

      <section className={`prompt actionbar ${yourMove ? 'your-move' : ''} ${idle ? 'idle' : ''} ${coach ? 'coached' : ''}`} aria-live="polite" ref={barRef}>
        {/* Whose turn, before and after: turns up when the turn passes, then fades (not in one-screen play).
            It has its place above the prompt, and is there only while someone has to move. */}
        {wheel && <div className="wheel-slot" aria-hidden="true">{wheel}</div>}
        <div className="action-main">
          {coach && <CoachWords key={coach.id} coach={coach} />}
          {coach ? null : (holding || endHolding) && winner ? (
            <>
              <h2 className={`trick-note ${said ? '' : 'unsaid'}`}>{!hotseat && winner === view.you ? 'You win the trick' : `${nameOf(winner)} wins the trick`}</h2>
              <p className={`muted next-trick ${said ? '' : 'unsaid'}`}>
                {whyWon(trickCards, view.trump.suit)}
                {!hotseat && winner === view.you && me && me.playBid !== null && me.tricksWon >= me.playBid ? (me.tricksWon === me.playBid ? ', exactly your bid' : `, but you bid ${me.playBid}`) : ''}
              </p>
            </>
          ) : !(roundOver && view.phase !== 'duel') && <h2>{prompt}</h2>}
          {trickMode === 'current' && view.phase === 'playing' && view.currentTrick.length > 0 && (!coach || coach.loose) && (
            <FollowNote trick={view.currentTrick} afterWizard={view.config.colourAfterWizardLead ?? true} />
          )}
          {hint && <p className="muted">{hint}</p>}
          {view.hiddenCount > 0 && view.phase === 'bidding' && (
            <p className="mod-hint">
              Half-blind: {view.hiddenCount === 1 ? '1 of your cards stays' : `${view.hiddenCount} of your cards stay`} face down until every bid is in.
            </p>
          )}
          {error && <p className="error">{error}</p>}

          {myTurn && view.phase === 'chooseTrump' && (
            <div className="row center">
              {deckSuits(view.config.deck).map((s) => (
                <button key={s} className="suit-btn" style={suitVars(s)} onClick={() => {
                  play('select');
                  send({ type: 'chooseTrump', suit: s });
                }}>
                  <SuitIcon suit={s} size={22} /> {SUIT_NAME[s]}
                </button>
              ))}
            </div>
          )}

          {myTurn && view.phase === 'bidding' && view.config.modifiers?.sideBets && (
            <SideBetPicker view={view} actor={actor} bet={bet} setBet={setBet} goal={goalBid ? (goalBid.bet ?? null) : undefined} />
          )}
          {myTurn && view.phase === 'bidding' && (
            <div className={`row center bids ${view.round > 14 ? 'many' : ''}`}>
              {coach && view.config.modifiers?.sideBets && <span className="sb-q">Your bid</span>}
              {Array.from({ length: view.round + 1 }, (_, b) => (
                <button
                  key={b}
                  data-n={b}
                  className={b === forbiddenBid ? 'bid forbidden' : goalBid?.bid === b && betReady ? 'bid pointed' : 'bid'}
                  disabled={b === forbiddenBid || bidLocked || betIncomplete}
                  aria-describedby={b === forbiddenBid ? 'forbidden-bid-note' : undefined}
                  title={b === forbiddenBid ? 'Bids may not add up to the hand size' : betIncomplete ? 'Pick a number for your side bet, or "No bet"' : undefined}
                  onClick={() => {
                    play('select');
                    send({ type: 'bid', bid: b, ...(bet && bet.tricks !== null ? { sideBet: { target: bet.target, tricks: bet.tricks } } : {}) });
                  }}
                >
                  {b}
                </button>
              ))}
            </div>
          )}
          {myTurn && view.phase === 'bidding' && forbiddenBid !== null && forbiddenBid >= 0 && forbiddenBid <= view.round && (
            <p className="muted small forbid-note" id="forbidden-bid-note">
              {forbiddenBid} is not allowed: the bids may not add up to {view.round}.
            </p>
          )}

          {view.phase === 'adjustBids' && view.adjust && (
            <DoubleEdgePanel view={view} actor={actor} myTurn={myTurn && !sending} nameOf={nameOf} goal={goal} onAction={(a) => {
              play('select');
              send(a);
            }} />
          )}
          {view.phase === 'playing' && me?.holdsHandOf && (
            <p className="mod-hint">
              Chaos: {hotseat ? `${me.name} plays` : "you're playing"} {whose(me.holdsHandOf).replace(/^Your$/, 'your')} cards, for that bid of {me.playBid}.
            </p>
          )}

          {view.duel && (
            <DiceDuel view={view} {...(drawText ? { why: drawText } : {})} hotseat={hotseat ?? false} myTurn={myTurn} locked={sending} nameOf={nameOf}
              onGuess={(guess) => {
                play('select');
                send({ type: 'duelGuess', guess });
              }} />
          )}
        </div>
      </section>

      <section
        className={`hand dock ${handCount > 7 ? 'many' : ''} ${dealing ? 'dealing' : ''} ${yourMove ? 'your-turn' : ''}`}
        style={{ '--n': Math.max(1, handCount) } as CSSProperties}
        aria-label={hotseat ? `${nameOf(actor)}'s hand` : 'Your hand'}
      >
        {hand.map((c, i) => {
          const playing = myTurn && view.phase === 'playing' && !holding && !sending;
          const legal = playing && view.legalCardIds.includes(c.id);
          return (
            <button
              key={c.id}
              className={`cardbtn ${legal ? 'legal' : ''} ${playing && !legal ? 'illegal' : ''} ${revealed.has(c.id) ? 'revealed' : ''} ${goal && 'play' in goal && goal.play === c.id ? 'pointed' : ''}`}
              style={{ '--i': i } as CSSProperties}
              disabled={!legal}
              onClick={() => send({ type: 'play', cardId: c.id })}
              aria-label={cardName(c) + (playing && !legal ? ' (cannot be played now)' : '')}
            >
              <PixelCard card={c} />
            </button>
          );
        })}
        {/* Half-blind: your hidden cards lie face down on the right, unsorted, until the last bid. */}
        {Array.from({ length: view.hiddenCount }, (_, i) => (
          <span key={`hidden-${i}`} className="cardbtn facedown" style={{ '--i': hand.length + i } as CSSProperties}
            role="img" aria-label="Face-down card: you'll see it once every bid is in">
            <CardBack />
          </span>
        ))}
      </section>
    </div>
  );
}

/**
 * Phones: with only a few cards in your hand they are shown bigger (up to 1.6x), as long as the row
 * fits the screen's width; the table gives up the height. Short screens grow them less.
 */
export function phoneHandBoost(cards: number): number {
  if (cards <= 0 || cards > 5) return 1;
  const byCount = [1.6, 1.6, 1.5, 1.35, 1.22, 1.1][cards]!;
  const base = window.innerWidth <= 360 ? 0.43 : 0.44;
  const fits = (window.innerWidth - 40) / (cards * 150 * base);
  const tall = window.innerHeight >= 720 ? 1.6 : 1.3;
  return Math.round(Math.max(1, Math.min(byCount, fits, tall)) * 100) / 100;
}

function Seat(props: {
  id: string;
  name: string;
  score: number;
  bid: number | null;
  won: number;
  /** How the bid stands (stakes.tsx); `danger`: your card is about to win one too many; `word`: what has just happened to it. */
  stands: BidState | null;
  danger: boolean;
  word: string | null;
  dealer: boolean;
  active: boolean;
  away: boolean;
  you: boolean;
  /** The tutorial: the Jester explains this plate. */
  pointed: boolean;
  delta: number | null;
  deltaKey: number;
  tag: string | null;
  team: number | null;
  style: CSSProperties;
  /** Mode-specific extras under the seat (half-blind: the cards this player can't see). */
  extra?: ReactNode;
}) {
  const { tag, id, name, score, bid, won, stands, danger, word, dealer, active, away, you, pointed, delta, deltaKey, extra, team, style } = props;
  const shown = useCountUp(score, 1100);
  const counting = shown !== score;
  const teamColour = team !== null ? (TEAMS[team]?.colour ?? '#3b2a1c') : null;
  return (
    <div className={`seat ${active ? 'active' : ''} ${away ? 'away' : ''} ${you ? 'me' : ''} ${pointed ? 'pointed' : ''} ${teamColour ? 'teamed' : ''} ${stands ? `stake-${stands}` : ''} ${danger ? 'stake-danger' : ''}`} data-seat={id}
      style={teamColour ? ({ ...style, '--team': teamColour } as CSSProperties) : style}>
      {stands && <span className="stake" aria-hidden="true" style={stands === 'over' || stands === 'short' ? { backgroundImage: `url(${crackURL()})` } : undefined} />}
      {word && <span className="stake-word" key={word} aria-hidden="true">{word}</span>}
      <span className="turn-flag">{active ? (you ? 'YOUR TURN' : 'TURN') : ''}</span>
      <span className={`shield-frame ${counting ? 'counting' : ''}`}>
        {delta !== null && (
          <span key={deltaKey} className={`delta ${delta >= 0 ? 'pos' : 'neg'}`}>
            {delta >= 0 ? `+${delta}` : delta}
          </span>
        )}
        <ScoreShield score={shown} offline={away} label={`${name}: ${score} points`} />
      </span>
      <span className="seat-name" title={name}>
        <span className="seat-name-text">
          {name}
          {you && name.toLowerCase() !== 'you' && <span className="you"> (you)</span>}
        </span>
        {dealer && <DealerCoin />}
        {tag && <BotBadge tag={tag} />}
      </span>
      <span className="seat-score">{shown}<span className="sr-only"> points</span></span>
      <span className="seat-stats">
        {away ? <span className="seat-away">offline</span> : <BidPips bid={bid} won={won} />}
      </span>
      {extra && <span className="seat-extra">{extra}</span>}
    </div>
  );
}

/** Which colour this trick must follow (or that anything goes), so the rule is visible. */
function FollowNote({ trick, afterWizard }: { trick: PlayerView['currentTrick']; afterWizard: boolean }) {
  const suit = ledSuit(trick, afterWizard);
  const free = trick.some((p) => p.card.kind === 'wizard') && !afterWizard && !suit;
  return (
    <p className="follow-note" style={suit ? suitVars(suit) : undefined}>
      {suit ? (
        <>
          Follow <SuitIcon suit={suit} size={16} /> <b>{SUIT_NAME[suit]}</b>
        </>
      ) : free ? (
        say('Wizard led: play any card')
      ) : (
        'No colour yet: the first coloured card sets it'
      )}
    </p>
  );
}

/** "Round 5 in 6…" with a draining bar; the next round is dealt automatically. */
function NextRoundCountdown({ round, at }: { round: number; at: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [at]);
  const left = at === null ? null : Math.min(ROUND_BREAK_MS, Math.max(0, at - now));
  const secs = left === null ? null : Math.ceil(left / 1000);
  const frac = left === null ? 1 : Math.min(1, left / ROUND_BREAK_MS);
  return (
    <div className="next-round" role="status">
      <span>
        {secs === null ? `Round ${round} is coming…` : secs > 0 ? `Round ${round} in ${secs}…` : `Dealing round ${round}…`}
      </span>
      <span className="next-round-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(frac * 100)}%` }} />
      </span>
    </div>
  );
}

/** Trump in the top bar: a chip with the turned-up card; the full card on hover, focus or tap. */
function ClassicTrump({ view }: { view: PlayerView }) {
  const t = view.trump;
  const why =
    t.card?.kind === 'wizard' ? say(t.suit ? 'Wizard turned up · dealer chose' : 'Wizard turned up')
    : t.card?.kind === 'jester' ? say('Jester turned up')
    : !t.card ? 'Last round · no card turned up'
    : null;
  return (
    <TrumpChip suit={t.suit} card={t.card} label={t.eachTrickLead ? 'Lead colour' : 'No trump'}
      why={t.eachTrickLead ? `${why ? `${why} · ` : ''}each trick's lead colour is trump` : why} roundKey={view.round} />
  );
}

/**
 * "Bids 3 · Cards 4 · 1 under": the sum of the bids against the cards in hand (a standard Wizard
 * aid). Under: tricks nobody wants; over: a fight for tricks; even: everyone can make it.
 */
function BidMeter({ view }: { view: PlayerView }) {
  const bids = view.players.map((p) => p.bid).filter((b): b is number => b !== null);
  const sum = bids.reduce((a, b) => a + b, 0);
  const diff = sum - view.round;
  const all = bids.length === view.players.length;
  const verdict = bids.length === 0 ? 'no bids' : diff === 0 ? 'even' : diff < 0 ? `${-diff} under` : `${diff} over`;
  const kind = bids.length === 0 ? 'none' : diff === 0 ? 'even' : diff < 0 ? 'under' : 'over';
  const title = `${sum} tricks bid for ${view.round} ${view.round === 1 ? 'card' : 'cards'} each` +
    (all ? '' : ` (${view.players.length - bids.length} still to bid)`);
  return (
    <span className={`bid-meter ${kind} ${all ? '' : 'partial'}`} title={title} role="status" aria-label={`Bids ${sum}, cards ${view.round}, ${verdict}${all ? '' : ' so far'}`}>
      <span>Bids <b>{sum}</b></span>
      <span className="sep" aria-hidden="true">·</span>
      <span>Cards <b>{view.round}</b></span>
      <span className="sep" aria-hidden="true">·</span>
      <span className="bid-verdict">{verdict}</span>
    </span>
  );
}

const ROLL_MS = 1400;

const D20_PALETTE = { K: '#1d1622', V: '#ffe9a0', F: '#ffe27a', Y: '#f4c542', y: '#b8862b', u: '#8a5f14' };

/**
 * Tie for first place (RULES.md §8): the tied players guess a number in turn, then the server rolls
 * a d20. The newest roll tumbles for a moment before its number shows, and guessing waits for it.
 */
function DiceDuel({ view, why, hotseat, myTurn, locked, nameOf, onGuess }: {
  view: PlayerView;
  why?: string;
  hotseat: boolean;
  myTurn: boolean;
  locked: boolean;
  nameOf: (id: string | null) => string;
  onGuess: (guess: number) => void;
}) {
  const duel = view.duel!;
  const lastRoll = duel.rolls.at(-1) ?? null;
  const rollMs = reducedMotion() ? 300 : ROLL_MS;
  const rolling = usePulse(duel.rolls.length, rollMs, false) && lastRoll !== null;
  const [face, setFace] = useState(1);
  useEffect(() => {
    if (!rolling) return;
    play('dice-shake');
    const t = setInterval(() => setFace(1 + Math.floor(Math.random() * DUEL_DIE)), 80);
    return () => clearInterval(t);
  }, [rolling]);
  const later = useTimers();
  useEffect(() => {
    if (!lastRoll) return;
    later(() => {
      play('dice');
      play(lastRoll.winner ? 'round-good' : 'chip', { volume: lastRoll.winner ? 1 : 0.6, delay: 150 });
    }, rollMs);
  }, [duel.rolls.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the die tumbles (and at the end), show the guesses it was rolled for.
  const showLast = rolling || view.phase === 'gameOver';
  const guesses = showLast ? (lastRoll?.guesses ?? {}) : duel.guesses;
  const taken = new Set(Object.values(duel.guesses));
  const first = view.players.find((p) => p.id === duel.players[0]);
  const teamTie = view.teamScores !== null && first?.team != null;
  const score = teamTie ? view.teamScores![first!.team!]! : (first?.score ?? 0);
  const label = (id: string) => (!hotseat && id === view.you ? 'You' : nameOf(id));
  const names = duel.players.map(label);

  let news = why ?? (teamTie
    ? `Teams tied at ${score} points! Every player of the tied teams picks a different number; the d20 decides which team wins.`
    : `Tie for first at ${score} points! Everyone picks a different number, and the d20 decides.`);
  if (rolling) news = 'Rolling the d20…';
  else if (lastRoll?.winner) news = `Roll ${duel.rolls.length}: ${lastRoll.result}! ${label(lastRoll.winner)} ${label(lastRoll.winner) === 'You' ? 'win' : 'wins'} the ${why ? 'battle' : 'game'}.`;
  else if (lastRoll) news = `Roll ${duel.rolls.length}: ${lastRoll.result}, nobody had it. Guess again!`;
  const misses = duel.rolls.slice(0, rolling ? -1 : undefined).filter((r) => !r.winner).map((r) => r.result);

  return (
    <section className="duel" aria-label="Dice duel">
      <h3 className="duel-title">Dice duel</h3>
      <p className="duel-who">{names.slice(0, -1).join(', ')} and {names.at(-1)}</p>
      <div className="duel-row">
        <div className={`d20 ${rolling ? 'rolling' : ''} ${lastRoll?.winner && !rolling ? 'hit' : ''}`} aria-hidden="true">
          <Sprite rows={D20} palette={D20_PALETTE} smooth />
          <span>{rolling ? face : (lastRoll?.result ?? '?')}</span>
        </div>
        <ul className="duel-guesses">
          {(showLast ? duel.players : duel.order).map((id) => (
            <li key={id} className={`${id === view.currentPlayer && !rolling ? 'active' : ''} ${!rolling && lastRoll?.winner === id ? 'won' : ''}`}>
              <span className="duel-name">{label(id)}</span>
              <span className="duel-guess">{guesses[id] ?? '…'}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="duel-news" aria-live="polite">{news}</p>
      {myTurn && view.phase === 'duel' && (
        <div className="duel-picks" role="group" aria-label="Pick a number">
          {Array.from({ length: DUEL_DIE }, (_, i) => i + 1).map((n) => (
            <button key={n} data-n={n} className="bid" disabled={taken.has(n) || rolling || locked} onClick={() => onGuess(n)}
              title={taken.has(n) ? 'Already taken this roll' : undefined}>
              {n}
            </button>
          ))}
        </div>
      )}
      {misses.length > 0 && <p className="muted duel-past">Missed so far: {misses.join(', ')}</p>}
    </section>
  );
}

const fmt = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * Double-edged sword (EX7): on your turn pick a player, then one of the changes that keeps both bids
 * within 0 … hand size (you move twice as far, same direction), or decline. Everyone sees the changes.
 */
function DoubleEdgePanel({ view, actor, myTurn, nameOf, goal, onAction }: {
  view: PlayerView;
  actor: string | null;
  myTurn: boolean;
  nameOf: (id: string | null) => string;
  /** The tutorial: the move to point at. */
  goal: LessonMove | undefined;
  onAction: (a: ClientAction) => void;
}) {
  const push = goal && 'push' in goal ? goal : null;
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => setTarget(null), [actor, view.adjust?.index]);
  const bidOf = (id: string | null) => view.players.find((p) => p.id === id)?.bid ?? 0;
  const mine = bidOf(actor);
  const once = view.config.modifiers?.doubleEdgeOnce ?? false;
  const changes = view.adjust?.changes ?? [];
  const deltas = (id: string) =>
    once && changes.some((c) => c.target === id)
      ? []
      : Array.from({ length: 2 * view.round + 1 }, (_, i) => i - view.round).filter((d) => {
          if (d === 0) return false;
          const t = bidOf(id) + d;
          const m = mine + 2 * d;
          return t >= 0 && t <= view.round && m >= 0 && m <= view.round;
        });
  const others = view.players.filter((p) => p.id !== actor);
  return (
    <div className="de-panel" role="group" aria-label="Double-edged sword">
      <p className="de-title">Double-edged sword</p>
      {changes.length > 0 && (
        <ul className="de-log">
          {changes.map((c, i) => (
            <li key={i}>{nameOf(c.by)} gave {nameOf(c.target)} {fmt(c.delta)} (own bid {fmt(2 * c.delta)})</li>
          ))}
        </ul>
      )}
      {myTurn ? (
        <>
          <p className="muted de-help">Change one player's bid by any amount: yours moves twice as far in the same direction. Your bid: {mine}.</p>
          <div className="sb-row">
            {others.map((p) => (
              <button key={p.id} className={`sb-btn ${target === p.id ? 'on' : push?.push === p.id ? 'pointed' : ''}`} aria-pressed={target === p.id}
                disabled={deltas(p.id).length === 0} onClick={() => setTarget(p.id)}
                title={deltas(p.id).length === 0 ? 'No change possible for this player' : undefined}>
                {p.name} ({p.bid})
              </button>
            ))}
            <button className={`sb-btn ${goal && 'decline' in goal ? 'pointed' : ''}`} onClick={() => onAction({ type: 'skipAdjust' })}>Decline</button>
          </div>
          {target && (
            <div className="sb-row">
              {deltas(target).map((d) => (
                <button key={d} className={`sb-btn num ${push?.push === target && push.by === d ? 'pointed' : ''}`} onClick={() => onAction({ type: 'adjustBid', target, delta: d })}>
                  {fmt(d)} <span className="de-result">→ {nameOf(target)} {bidOf(target) + d}, you {mine + 2 * d}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="muted de-help">Each player may change one bid or decline, last bidder first.</p>
      )}
    </div>
  );
}

/** Side bets (EX5): optional, after "No bet" pick a player, then how many tricks they win. */
function SideBetPicker({ view, actor, bet, setBet, goal }: {
  view: PlayerView;
  actor: string | null;
  bet: { target: string; tricks: number | null } | null;
  setBet: (b: { target: string; tricks: number | null } | null) => void;
  /** The tutorial: the bet to point at (null: "No bet"). */
  goal?: SideBet | null | undefined;
}) {
  const others = view.players.filter((p) => p.id !== actor);
  const target = others.find((p) => p.id === bet?.target);
  return (
    <div className="side-bet" role="group" aria-label="Side bet">
      <p className="sb-title">Side bet <span className="muted">(optional, secret until the round ends)</span></p>
      <div className="sb-row">
        <button className={`sb-btn ${bet ? (goal === null ? 'pointed' : '') : 'on'}`} aria-pressed={!bet} onClick={() => setBet(null)}>No bet</button>
        {others.map((p) => (
          <button key={p.id} className={`sb-btn ${bet?.target === p.id ? 'on' : goal?.target === p.id ? 'pointed' : ''}`} aria-pressed={bet?.target === p.id}
            onClick={() => setBet({ target: p.id, tricks: null })}>
            {p.name}
          </button>
        ))}
      </div>
      {target && (
        <div className="sb-row">
          <span className="sb-q">{target.name} wins</span>
          {Array.from({ length: view.round + 1 }, (_, t) => (
            <button key={t} className={`sb-btn num ${bet?.tricks === t ? 'on' : goal?.target === target.id && goal.tricks === t ? 'pointed' : ''}`} aria-pressed={bet?.tricks === t}
              onClick={() => setBet({ target: target.id, tricks: t })}>
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Ben 1 +10": the side bet and what it won or lost. */
function SideBetCell({ bet, view }: { bet: SideBetResult; view: PlayerView }) {
  const name = view.players.find((p) => p.id === bet.target)?.name ?? '?';
  return (
    <span title={`Bet: ${name} wins ${bet.tricks}`}>
      {name} {bet.tricks} <span className={bet.points >= 0 ? 'pos' : 'neg'}>{bet.points >= 0 ? `+${bet.points}` : bet.points}</span>
    </span>
  );
}

/** Every finished round: the running total, each player's bid / tricks won and the points it scored. */
function ScoreSheet({ view, hotseat }: { view: PlayerView; hotseat: boolean }) {
  const of = (round: number) => view.history.find((r) => r.round === round)!;
  return (
    <Sheet
      rounds={view.history.map((r) => ({
        round: r.round,
        mark: r.trumpSuit ? <SuitIcon suit={r.trumpSuit} size={14} label={`trump ${SUIT_NAME[r.trumpSuit]}`} /> : <span className="sheet-notrump" title="No trump">–</span>,
      }))}
      players={[...view.players].sort((a, b) => b.score - a.score || Number(b.id === view.winner) - Number(a.id === view.winner))}
      you={hotseat ? null : view.you}
      cell={(round, id) => {
        const r = of(round);
        const d = r.scoreDelta[id] ?? 0;
        return { total: r.totals[id] ?? 0, detail: <>{r.bids[id]}/{r.tricksWon[id]} <span className={d >= 0 ? 'pos' : 'neg'}>{d >= 0 ? `+${d}` : d}</span></> };
      }}
      about="Best first. In each round: the total, then bid / won and the points."
    />
  );
}

/** Chaos: everybody scores twice, so each half says what it is for: the own bid (somebody else played it) and the hand played (with somebody else's bid). */
function ChaosCells({ view, last, id }: { view: PlayerView; last: RoundResult; id: string }) {
  const name = (p: string) => (p === view.you ? 'you' : (view.players.find((x) => x.id === p)?.name ?? ''));
  const from = last.handFrom?.[id] ?? id;
  const holder = Object.entries(last.handFrom ?? {}).find(([, bidder]) => bidder === id)?.[0] ?? id;
  const { asBidder, asHolder } = last.chaos![id]!;
  const was = last.originalBids?.[id] ?? last.bids[id];
  const half = (points: number, why: string) => (
    <td className="chaos-cell"><span className={points > 0 ? 'pos' : points < 0 ? 'neg' : ''}>{fmt(points)}</span><small>{why}</small></td>
  );
  return (
    <>
      {half(asBidder, `bid ${last.bids[id]}${was !== last.bids[id] ? ` (was ${was})` : ''}, ${name(holder)} won ${last.tricksWon[holder]}`)}
      {half(asHolder, `${from === view.you ? 'your' : `${name(from)}'s`} bid ${last.bids[from]}, won ${last.tricksWon[id]}`)}
    </>
  );
}

function RoundSummary({ view, plain, children }: { view: PlayerView; plain?: boolean; children?: ReactNode }) {
  const last = view.history.at(-1);
  if (!last) return null;
  const bets = last.sideBets && Object.keys(last.sideBets).length ? last.sideBets : null;
  // Equal totals: the duel winner comes first.
  const ranking = [...view.players].sort((a, b) => b.score - a.score || Number(b.id === view.winner) - Number(a.id === view.winner));
  return (
    <div className="summary-wrap" key={last.round}>
      <table className="summary">
        <thead>
          <tr><th>Player</th>{last.chaos ? <><th>Own bid</th><th>Hand played</th></> : <><th>Bid</th><th>Won</th></>}{bets && <th>Side bet</th>}<th>Δ</th><th>Total</th></tr>
        </thead>
        <tbody>
          {ranking.map((p, i) => (
            <tr key={p.id} style={{ '--i': i } as CSSProperties}>
              <td>{p.name}</td>
              {last.chaos ? <ChaosCells view={view} last={last} id={p.id} /> : (
                <>
                  <td>
                    {last.bids[p.id]}
                    {last.originalBids && last.originalBids[p.id] !== last.bids[p.id] && <span className="muted"> (was {last.originalBids[p.id]})</span>}
                  </td>
                  <td>{last.tricksWon[p.id]}</td>
                </>
              )}
              {bets && <td className="sb-cell">{bets[p.id] ? <SideBetCell bet={bets[p.id]!} view={view} /> : '–'}</td>}
              <td className={(last.scoreDelta[p.id] ?? 0) >= 0 ? 'pos' : 'neg'}>{last.scoreDelta[p.id]}</td>
              <td>{last.totals[p.id]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {last.wild && <p className="muted small wheel-note">The Jester's wheel: {WILD_INFO[last.wild].name}. {last.wild === 'doublePoints' ? 'All points counted twice.' : ''}</p>}
      {view.phase === 'gameOver' && !plain && (
        <p className="winner">{view.winnerTeam !== null ? `${teamLabel(view, view.winnerTeam)} wins!` : `${ranking[0]?.name} wins!`}</p>
      )}
      {children}
    </div>
  );
}
