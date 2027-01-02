// The game table, driven only by a PlayerView. Used by the online game and by solo mode.
import { shortName } from './botnames.ts';
import { ruleBadges, rulesInPlay } from './ruletips.tsx';
import type { Badge, RuleTip } from './ruletips.tsx';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { cardsPerTrick, deckSuits, ledSuit, sortHand, trickWinnerIndex } from '@wizard/game-engine';
import type { BidState, Card, CoinSide, LessonMove, Look, PlayedCard, PlayerView, RoundResult, SideBet, SideBetResult, Suit } from '@wizard/game-engine';
import { ROUND_BREAK_MS, STAND_IN_AFTER_MS } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { DealerCoin, ScoreShield, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { cardURL } from './art/cardart.ts';
import { say } from './art/theme.ts';
import { CardBack, MiniCard, PixelCard, cardName } from './art/PixelCard.tsx';
import { Narrator } from './narrator.tsx';
import { reducedMotion, useCountUp, usePulse, useTimers } from './art/motion.ts';
import { fromDealer, leanTo, takeFrom, useCloseUp, useDeal } from './feel.ts';
import { useDrag } from './drag.ts';
import { play, useMusic } from './fx/audio.ts';
import { CoinDraw, useTosses } from './cointoss.tsx';
import { crackURL } from './art/crack.ts';
import { Ribbon, bidVerdict, useStakes } from './stakes.tsx';
import { warmUp } from './fx/cardsounds.ts';
import { GameMenu } from './menu.tsx';
import { choose, useKeys, usingKeyboard } from './keys.ts';
import { Sheet } from './scores.tsx';
import { Spoken } from './spoken.tsx';
import { modeName } from './modes.ts';
import { WILD_INFO } from './wildinfo.ts';
import { useTableKeys } from './tablekeys.ts';
import { TurnWheel } from './turnwheel.tsx';
import { useTrumpReveal } from './trumpreveal.tsx';
import { TableScene } from './tablescene.tsx';
import { dealSounds, roundEndEffects, useCardLanding, useTrickShow } from './trickshow.ts';
import { BidPips, BotBadge, TableOverlay, TopBar, TrickCards, TrumpChip, seatSpots, seatVars, useActiveChipInView, useCompactLayout, useGameScreen, useTurnTitle, useBarOverflow, useLowWindow, useSeating, useShortScreen, leadsAfter } from './shell.tsx';
import type { MenuOptions } from './menu.tsx';
import { BOT_PLAYING } from './bots.tsx';
import { NewAchievements, newsWords, useAchievements } from './achievements.tsx';
import type { GameRecord } from './achievements.tsx';
import { DecidingTrick, useDecidingTrick } from './replay.tsx';
import type { ReplayParts } from './replay.tsx';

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
  /** Boss battles: what the round came to, instead of the table of the results. */
  resultNote?: ReactNode;
  /** At the end of a game, below everything it brought. */
  endNote?: ReactNode;
  /** Whose game this is, for the achievements (D-131); without it nothing counts. */
  record?: GameRecord | null;
  error?: string | null;
  /** Local time at which the next round is dealt automatically (round break), if known. */
  nextRoundAt?: number | null;
  /** Online, beside "Waiting for Ben…": what can be done if he doesn't move (idle.tsx). */
  late?: ReactNode;
  /** Shown at the end of a round instead of the automatic countdown (solo: a "Next round" button). */
  roundOverExtra?: ReactNode;
  /** Small label under a player's name, e.g. "BOT · HARD" or "BOT PLAYING". */
  seatTags?: Record<string, string>;
  /** Boss battles: a strip under the top bar. `settled` is false while the round's last trick is still on the table, `decided` while a coin still has to fall. */
  banner?: (settled: boolean, decided: boolean) => ReactNode;
  /**
   * Boss battles (D-197): only damage and your own score count. So the plates of the others have no points, the results are what
   * `resultNote` says instead of the table of all players, and the scoreboard is `sheet`. `tags`: what stands on whose plate,
   * and with `marked` whose side they are on. `aside`: the boss doesn't sit in the middle of the far side, below its face: it speaks from its life bar.
   */
  fight?: { tags: Readonly<Record<string, { text: string; side: 'you' | 'boss'; marked: boolean }>>; sheet: ReactNode; aside: boolean };
  /** Boss battles: how it ended, instead of the winner on points. */
  verdict?: { title: string; sub: string; won: boolean; /** What it brought: before the points, which don't decide here. */ note?: ReactNode };
  /** Boss battles: the lives, said with the results of a round to those who can't see them. */
  aloud?: string;
  /** Boss battles: the boss's own rules, as chips in the top bar, and what comes first in the Rules pop-up. */
  house?: readonly Badge[];
  first?: readonly RuleTip[];
  /** The Road: what stands left and right of your hand (keepsakes.tsx). */
  beside?: { left: ReactNode; right: ReactNode; /** For a screen reader, with the cards of every round. */ dealt?: string };
  /** The Road: a keepsake lets you see these players' cards. They see them too, unlike the face-down ones of half-blind. */
  open?: ReadonlySet<string>;
  /** The number of rounds isn't said, because nobody expects to play them all. */
  endless?: boolean;
  /** Boss battles: a draw, instead of the tie on points; and the boss's face for it. */
  drawText?: string;
  drawFace?: string;
  /** Boss battles: what the round did to both sides is made here on the table, before the results (blow.tsx). They wait until it is gone. */
  blow?: ReactNode;
  /** The Road: Double or Nothing is tossed for, on the stage of a draw. What lies under it waits. */
  stage?: ReactNode;
  /** The tutorial: the Jester speaks in the action bar, instead of the usual prompt. */
  coach?: Coach;
  /** Online: say "Your turn" in the tab title while the tab is in the background. */
  turnTitle?: boolean;
  /** An example plays by itself (showcase.tsx, D-158): these buttons instead of the menu, and only its own hand presses anything. */
  example?: ReactNode;
  /** One trick is shown again (replay.tsx, D-136): with these words and buttons instead of a prompt and a hand, and it stays on the table. */
  replay?: ReplayParts;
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

/** Why this trick is won, in a few words (D-096): most of all when two Sorcerers were played, or the bid was reached already. */
function whyWon(trick: readonly PlayedCard[], trump: Suit | null): string {
  const best = trick[trickWinnerIndex(trick, trump)]!.card;
  const same = trick.filter((p) => p.card.kind === best.kind).length;
  if (best.kind === 'wizard') return say(same > 1 ? 'The first Sorcerer wins' : 'A Sorcerer always wins');
  if (best.kind === 'jester') return say('Only Jesters: the first one wins');
  if (trick.filter((p) => p.card.kind === 'number' && p.card.suit === best.suit && p.card.rank === best.rank).length > 1) return 'Equal cards: the first one wins';
  const colour = trick.filter((p) => p.card.kind === 'number' && p.card.suit === best.suit).length;
  if (best.suit === trump) return colour > 1 ? 'The highest trump wins' : `The only trump wins`;
  return colour > 1 ? `The highest ${SUIT_NAME[best.suit]} wins` : `Nobody else played ${SUIT_NAME[best.suit]}`;
}

/** The tricks of this round. A server from before stacked decks doesn't say it: then they are as many as the cards. */
const toWin = (view: PlayerView): number => view.tricks ?? view.handSize;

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
  return <span className="team-badge" style={{ '--team': t.colour } as CSSProperties}><span className="team-word">Team </span>{t.name}</span>;
}
/** "Team A (Ana & Cy)" */
function teamLabel(view: PlayerView, team: number): string {
  const names = view.players.filter((p) => p.team === team).map((p) => p.name);
  return `Team ${TEAMS[team]?.name ?? team + 1} (${names.join(' & ')})`;
}

export function GameTable({ view: given, onAction, offline, hotseat, disabled, menu, gameOverExtra, error, nextRoundAt, seatTags, late, roundOverExtra, resultNote, endNote, turnTitle, banner, verdict, fight, aloud, house, first, drawText, drawFace, blow, stage, coach, record, replay, example, beside, open, endless }: Props) {
  // A tie: the game is over for this table when the coin has been seen to fall (D-161), not when the news of it comes.
  const [trickGone, setTrickGone] = useState(given.phase !== 'playing');
  const toss = useTosses(replay ? null : given.duel, trickGone);
  const view: PlayerView = toss && toss.at < given.duel!.tosses.length
    ? { ...given, phase: 'duel', currentPlayer: null, winner: null, winnerTeam: null, duel: { ...given.duel!, tosses: given.duel!.tosses.slice(0, toss.at), winner: null } } : given;
  useGameScreen();
  const news = useAchievements(record, view);
  // Not in battles (life decides there, not points) and not in lessons.
  const decided = useDecidingTrick(view, !banner && !coach && !replay);
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '';
  const actor = view.currentPlayer;
  const myTurn = actor !== null && actor === view.you && !disabled;
  const who = hotseat ? nameOf(actor) : 'Your turn';
  // While the coin decides, the last round's scores stay on screen, as at the end of any round.
  const roundOver = view.phase === 'roundOver' || view.phase === 'gameOver' || view.phase === 'duel';
  const last = view.history.at(-1);

  /** Stacked decks: everybody plays two cards to a trick. */
  const pairs = cardsPerTrick(view.config) > 1;
  /** Nobody has bid yet: whoever does now is the one after the dealer, and plays the first card, too. */
  const opens = view.phase === 'bidding' && view.players.every((p) => p.bid === null);
  let prompt: string;
  let hint = '';
  if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (toss) prompt = drawText ?? 'A tie for first place!';
  else if (view.phase === 'gameOver') prompt = 'Game over';
  else if (!myTurn) {
    const verb = opens ? 'go first' : view.phase === 'chooseTrump' ? 'choose trump' : view.phase === 'bidding' ? 'bid' : view.phase === 'duel' ? 'call the coin'
      : view.phase === 'adjustBids' ? 'decide on the double-edged sword' : 'play';
    prompt = `Waiting for ${nameOf(actor)} to ${verb}…`;
    if (actor && offline?.has(actor)) hint = `They are offline. If they don't come back within ${STAND_IN_AFTER_MS / 1000} s, a bot plays for them.`;
  } else if (view.phase === 'chooseTrump') prompt = `${who}: ${say('a Sorcerer')} was turned up, choose trump`;
  else if (view.phase === 'bidding') prompt = `${!opens ? who : hotseat ? `${nameOf(actor)} goes first` : 'Your turn to go first'}: how many tricks?`;
  else if (view.phase === 'adjustBids') prompt = `${who}: change another player's bid?`;
  else prompt = `${who}: ${!pairs ? 'play a card' : view.currentTrick.some((p) => p.playerId === actor) ? 'play your second card' : 'play your first card'}`;

  // Option: the last bidder may not make the bids add up to the hand size.
  const placed = view.players.filter((p) => p.bid !== null);
  const isLastBidder = placed.length === view.players.length - 1;
  const forbiddenBid =
    view.config.forbidBidSumEqualsHandSize && isLastBidder
      ? toWin(view) - placed.reduce((a, p) => a + (p.bid ?? 0), 0)
      : null;

  // ---- a finished trick is held on the table, then swept to its winner; at the end of a round the summary waits for it ----
  const lastKey = view.lastTrick ? `${view.round}:${view.lastTrick.cards.map((c) => c.card.id).join(',')}` : '';
  const later = useTimers();
  const show = useTrickShow({
    round: view.round, phase: view.phase, playing: view.phase === 'playing', ended: roundOver, current: view.currentTrick, last: view.lastTrick,
    you: hotseat ? null : view.you, waits: !!coach?.holds || !!replay,
  });
  const { cards: trickCards, mode: trickMode, winner, said, endHolding } = show;
  /** The last trick is gone, and in a battle the blow has landed: time for the results. */
  const results = roundOver && !endHolding && !blow;
  // The music leans back for bids and results, and forward while cards are played (fx/score.ts). It waits for the last trick and
  // for the blow, like the results: nobody hears early how it ends.
  useMusic(fight ? 'boss' : 'table', results && view.phase !== 'duel' ? 'rest' : view.phase === 'playing' || roundOver ? 'play' : 'calm', !fight && view.config.rounds > 1 && view.round === view.config.rounds);
  useEffect(() => setTrickGone(results), [results]);
  /** The tricks as the table shows them: the last one counts once it has been said who won it. */
  const shownWon = (p: { id: string; tricksWon: number }) => p.tricksWon - (winner === p.id && !said && !(roundOver && !endHolding) ? 1 : 0);

  // ---- round-start banner (round end/game over: the prompt itself becomes a ribbon) ----------
  const [herald, setHerald] = useState<{ id: number; title: string; sub: string; wheel?: boolean } | null>(null);
  const heraldId = useRef(0);
  // Double-edged sword: the bid somebody made, before the changes (null when unchanged).
  const bidWas = (id: string): number | null => {
    const was = view.originalBids[id];
    const now = view.players.find((p) => p.id === id)?.bid;
    return was !== undefined && now !== null && now !== undefined && was !== now ? was : null;
  };
  const me = view.players.find((p) => p.id === (hotseat ? actor : view.you));
  /** "Ana's" or, for you, "Your" (chaos labels). */
  const whose = (id: string) => (!hotseat && id === view.you ? 'Your' : `${nameOf(id)}'s`);
  // Chaos: a banner when the hands pass to the left; not when somebody comes back in the middle of a round, or sees a trick again.
  const passed = view.phase === 'playing' && view.players.some((p) => p.holdsHandOf);
  useEffect(() => {
    if (!passed || replay || view.currentTrick.length > 0 || view.players.some((p) => p.tricksWon > 0)) return;
    const id = ++heraldId.current;
    setHerald({ id, title: `${modeName('chaos')}!`, sub: 'Every hand passes to the left' });
    play('shuffle');
    later(() => setHerald((h) => (h?.id === id ? null : h)), 2300);
  }, [passed, view.round]); // eslint-disable-line react-hooks/exhaustive-deps
  // The round really begins, with its cards about to be dealt: not when somebody comes back in the middle of one.
  const began = useRef({ round: -1, fresh: false });
  if (began.current.round !== view.round) began.current = { round: view.round, fresh: (view.phase === 'bidding' || view.phase === 'chooseTrump') && !roundOver && !replay && view.players.every((p) => p.bid === null) };
  const { fresh } = began.current;
  useEffect(() => {
    if (!fresh) return;
    const id = ++heraldId.current;
    const rule = view.wild ? WILD_INFO[view.wild] : null;
    setHerald(rule
      ? { id, wheel: true, title: `${rule.name}!`, sub: `Round ${view.round} · ${rule.short}` }
      : { id, title: `Round ${view.round}`, sub: `${view.handSize} ${view.handSize === 1 ? 'card' : 'cards'} each${pairs ? `, ${toWin(view)} ${toWin(view) === 1 ? 'trick' : 'tricks'}` : ''}` });
    later(() => setHerald((h) => (h?.id === id ? null : h)), rule ? 3000 : 1700);
  }, [view.round]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = view.players.find((p) => p.id === view.winner);
  const winnerText = !top
    ? ''
    : view.winnerTeam !== null && view.teamScores
      ? `${teamLabel(view, view.winnerTeam)} wins with ${view.teamScores[view.winnerTeam]} points`
      : `${winsBy(top.name)} with ${top.score} points`;

  const dealing = usePulse(view.round, 1600, true) && fresh;
  const backRef = useRef<HTMLSpanElement>(null);
  const handRef = useRef<HTMLElement>(null);

  // ---- sound + particles -------------------------------------------------------------------
  useEffect(warmUp, []);
  const tableRef = useRef<HTMLDivElement>(null);
  useCardLanding(trickCards, tableRef);
  const dealt = { order: fromDealer(view.players), you: hotseat ? view.currentPlayer : view.you };
  useDeal({ on: dealing, round: view.round, table: tableRef, back: backRef, ...dealt });
  useCloseUp(handRef, `${view.round} ${view.hand.map((c) => c.id).join()}`);

  // A new round: shuffle, then a few cards slide out.
  useEffect(() => {
    if (fresh) dealSounds(view.round, { ...dealt, cards: view.handSize });
  }, [view.round]); // eslint-disable-line react-hooks/exhaustive-deps

  // Round end: a jingle, coins or a sad slide, and coins/smoke over every shield.
  useEffect(() => {
    if (!roundOver || !last) return;
    // The coin has just decided: the round's coins were already shown before it was tossed.
    if (view.phase === 'gameOver' && view.duel) return void play(verdict && !verdict.won ? 'round-bad' : 'game-over');
    const mine = hotseat || !view.you ? null : (last.scoreDelta[view.you] ?? null);
    const good = mine === null || mine >= 0;
    roundEndEffects({
      table: tableRef, heldMs: show.endHoldMs.current, good, later,
      // (How a battle ends is heard when its last blow has landed.)
      jingle: view.phase === 'gameOver' && !blow ? (verdict && !verdict.won ? 'round-bad' : 'game-over') : good ? 'round-good' : 'round-bad',
      seats: view.players.filter((p) => !fight || p.id === view.you).map(({ id }) => ({ id, good: (last.scoreDelta[id] ?? 0) >= 0, chip: (last.scoreDelta[id] ?? 0) > 0 })),
      // Compact seats (many players on a phone) have no shield: the coins rise from the score.
      spots: ['.shield-frame', '.seat-score'],
    });
  }, [roundOver, view.phase, last?.round]); // eslint-disable-line react-hooks/exhaustive-deps

  const blown = useRef(false);
  useEffect(() => {
    if (blown.current && !blow && verdict && !view.duel) play(verdict.won ? 'game-over' : 'round-bad');
    blown.current = !!blow;
  }, [!blow]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const duelKey = view.duel ? view.duel.tosses.length : '';
  const tableKey = `${view.round}|${view.phase}|${view.currentPlayer}|${view.currentTrick.length}|${lastKey}|${duelKey}|${coach?.id ?? ''}`;
  const [sentAt, setSentAt] = useState<string | null>(null);
  const sending = sentAt === tableKey;
  const send = (a: ClientAction) => {
    if (sending) return;
    setSentAt(tableKey);
    later(() => setSentAt((k) => (k === tableKey ? null : k)), 1200);
    onAction(a);
  };
  useDrag(handRef, myTurn && view.phase === 'playing' && !holding && !sending ? tableKey : null);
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

  useTableKeys(tableRef, myTurn, !example);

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
    tricks: toWin(view),
    players: view.players.map((p) => ({ id: p.id, bid: p.playBid, won: shownWon(p) })),
    you: hotseat ? null : view.you,
    leading: trickCards.length > 0 && !(winner && said) ? (trickCards[trickWinnerIndex(trickCards, view.trump.suit)]?.playerId ?? null) : null,
    cards: trickCards.length,
    landMs: leadsAfter(trickCards.length),
    table: tableRef,
  });
  const compact = useCompactLayout();
  const arenaRef = useRef<HTMLElement>(null);
  const wheel = !hotseat && !replay && turnPhase && (!coach || coach.loose) ? (
    <TurnWheel players={view.players} actor={actor} you={view.you} wait={dealing || holding || herald !== null || reveal.busy} />
  ) : null;
  // The size of your cards goes by how many you were dealt, so that they (and the table) don't grow with every card you play.
  const got = useRef({ round: 0, cards: 0 });
  if (got.current.round !== view.round || got.current.cards < handCount) got.current = { round: view.round, cards: handCount };
  const handBoost = compact && !hotseat ? phoneHandBoost(got.current.cards) : 1;
  const barRef = useRef<HTMLElement>(null);
  useBarOverflow(barRef);
  /** At the end of a round the sign says how your bid went; at the end of the game, who won. */
  const bidWords = view.phase === 'roundOver' && !hotseat ? bidVerdict(last, view.you, !!fight) : null;
  /** Nothing to do or to read in the action bar: the round's results lie over it. */
  const idle = roundOver && !endHolding && view.phase !== 'duel' && !error && !hint && !coach;
  // The words lie on the table, except where they need more room than it has, or where the results lie over it.
  const short = useShortScreen();
  const low = useLowWindow();
  const apart = short || (coach ? !low : results && !idle);
  const m = view.config.modifiers;
  // These have a line to say in the action bar in every round: it gets the room from the start.
  const blind = m?.halfBlind || view.wild === 'halfBlind';
  const chaos = m?.chaos || view.wild === 'chaos';
  const marked = m?.sideBets || m?.doubleEdge || view.wild === 'sideBets' || view.wild === 'doubleEdge';
  const extraLine = view.config.forbidBidSumEqualsHandSize || !!(m?.halfBlind || m?.chaos || m?.wild);
  // Plates that have a marker while cards are played have the room for it from the start (face-down cards are gone by then).
  const more = open ? 24 : chaos || marked || view.teamScores ? 17 : 0;
  const seatW = n > 6 ? 158 : n > 4 ? 212 : 244; // with room for long names where few sit
  /** In a fight only your own plate has a shield: the others are narrower by that. */
  const shield = !fight ? 0 : n > 6 ? 16 : 48;
  const seating = useSeating(arenaRef, spots, compact, apart, low && (coach ? 'talk' : 'play'), { w: seatW, h: (n > 6 ? 54 : 64) + more, shield, phone: 48 + (more && 20), high: marked || blind ? 200 : fight ? 142 : 0 });
  return (
    <div className={`table game ${n > 6 ? 'many-players' : n === 6 ? 'six-players' : ''} ${banner ? 'has-banner' : ''} ${fight ? `fight ${fight.aside ? 'boss-aside' : ''}` : ''} ${extraLine ? 'extra-line' : ''} ${chaos ? 'seats-chaos' : blind ? 'seats-blind' : marked ? 'seats-marked' : ''} ${coachClass(coach, results)} ${apart ? 'apart' : ''} ${seating.slim ? 'slim' : ''} ${seating.beside ? 'cards-beside' : ''} ${view.phase !== 'playing' && trickCards.length === 0 ? 'no-trick' : ''} ${seating.wheelAway ? 'wheel-away' : ''}`} ref={tableRef}
      style={{ '--seat-w': `${seatW}px`, '--shield-w': `${shield}px`, ...seating.vars, ...(handBoost !== 1 ? { '--hand-boost': handBoost } : {}) } as CSSProperties}>
      <TopBar
        round={view.round}
        rounds={view.config.rounds}
        {...(coach ? { title: coach.label } : endless ? { title: `Round ${view.round}` } : {})}
        badges={[...(house ?? []), ...ruleBadges(view)]}
        menu={replay ? null : example ?? <GameMenu options={menu} rules={rulesInPlay(view, first)} {...(fight ? { fight: true, scoreboard: fight.sheet } : { scoreboard: view.history.length > 0 ? <ScoreSheet view={view} hotseat={hotseat ?? false} /> : null })} />}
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
      {banner?.(!endHolding, !toss)}

      <TableScene table={seating.table} arena={arenaRef} />
      <section className={`arena ${seating.places ? 'ring' : 'strip'}`} ref={arenaRef} data-table={seating.table ? Object.values(seating.table).map(Math.round).join(' ') : undefined}>
        {/* Desktop: plaques around the oval. Phones (and 7–12 players on phones, X02): a strip of chips. */}
        <section className="shields seats" aria-label={fight ? 'Players' : 'Scoreboard'} ref={seatsRef}>
          {view.players.map((p) => (
            <Seat
              key={p.id}
              id={p.id}
              name={p.name}
              score={fight && p.id !== view.you ? null : p.score}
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
              delta={roundOver && last && show.settled ? (last.scoreDelta[p.id] ?? null) : null}
              deltaKey={last?.round ?? 0}
              tag={seatTags?.[p.id] ?? null}
              side={fight?.tags[p.id] ?? null}
              team={p.team}
              style={seatVars(spots.get(p.id), n, seating.places?.get(p.id))}
              extra={
                p.team !== null || view.othersHidden[p.id]?.length || view.mySideBet?.target === p.id || p.holdsHandOf || bidWas(p.holdsHandOf ?? p.id) !== null ? (
                  <>
                    {p.team !== null && <TeamBadge team={p.team} />}
                    {p.holdsHandOf && (
                      <span className="chaos-marker" title={`Plays ${whose(p.holdsHandOf).replace(/^Your$/, 'your')} cards and bid`}>
                        {!hotseat && p.holdsHandOf === view.you ? 'You' : shortName(nameOf(p.holdsHandOf))}<span className="marker-word">{!hotseat && p.holdsHandOf === view.you ? 'r' : "'s"} cards</span>
                      </span>
                    )}
                    {/* It belongs to the bid beside it: under chaos that is the bid that came with the cards. */}
                    {bidWas(p.holdsHandOf ?? p.id) !== null && (
                      <span className="de-marker" title="Changed by the double-edged sword"><span className="was">was </span>{bidWas(p.holdsHandOf ?? p.id)}</span>
                    )}
                    {view.mySideBet?.target === p.id && (
                      <span className="sb-marker" title="Your secret side bet on this player">
                        <span className="marker-word">your </span>bet: {view.mySideBet.tricks}
                      </span>
                    )}
                    {view.othersHidden[p.id]?.length ? (
                      <span className="seat-hidden" aria-label={`${p.name} ${open?.has(p.id) ? 'holds' : "can't see"}:`}>
                        <span className="seat-hidden-label" aria-hidden="true">{open?.has(p.id) ? 'holds' : "can't see"}</span>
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
          aria-label={trickMode === 'held' || trickMode === 'last' ? 'Last trick' : 'Current trick'}>
          {trickMode === 'none' && view.lastTrick && view.phase === 'playing' && (
            <p className="table-note">Last trick won by {nameOf(view.lastTrick.winner)}</p>
          )}
          {trickMode === 'none' && !view.lastTrick && view.phase === 'playing' && (
            <p className="table-note">{!hotseat && actor === view.you ? 'You lead' : `${nameOf(actor)} leads`} the first trick</p>
          )}
          {trickCards.length > 0 && (
            <TrickCards cards={trickCards} places={seating.cards} you={view.you} winner={said ? winner : null} leading={trickCards[trickWinnerIndex(trickCards, view.trump.suit)]?.card.id ?? null} pairs={pairs}
              sweeping={show.sweeping} nameOf={nameOf} />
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
      {roundOver && !endHolding && blow}
      {results && last && (
        <TableOverlay label={view.phase === 'gameOver' ? 'Game over' : `Round ${view.round} results`} whole={idle} under={!!stage}
          foot={view.phase === 'duel' ? null : view.phase === 'roundOver' ? (roundOverExtra ?? <NextRoundCountdown round={view.round + 1} at={nextRoundAt ?? null} />) : gameOverExtra}>
          {view.phase !== 'duel' && (
            <Ribbon key={`${view.round}-${view.phase}`} title={verdict ? verdict.title : bidWords ? bidWords.title : prompt}
              sub={verdict ? verdict.sub : bidWords ? bidWords.sub : view.phase === 'gameOver' && top ? `${winnerText}${view.duel ? ', after a coin toss' : ''}` : 'Scores are in'}
              look={bidWords?.made ? 'made' : ''} party={!!bidWords?.made && show.endHoldMs.current > 0} />
          )}
          {view.phase !== 'duel' && verdict?.note}
          {verdict && <NewAchievements {...news} />}
          {fight ? <>{resultNote}<FightNotes view={view} last={last} /></> : <RoundSummary view={view}>
            {view.phase !== 'duel' && resultNote}
            {decided && <DecidingTrick what={decided} />}
            {view.phase === 'gameOver' && !verdict && <NewAchievements {...news} />}
            {view.phase === 'gameOver' && endNote}
          </RoundSummary>}
          {/* The full score sheet is behind its button in the top bar; when the game ends it is also shown here. */}
          {view.phase === 'gameOver' && !verdict && view.history.length > 0 && <ScoreSheet view={view} hotseat={hotseat ?? false} />}
        </TableOverlay>
      )}

      {stage}
      {toss?.open && (
        <Draw view={given} toss={toss} draw={drawText} face={drawFace} hotseat={hotseat ?? false} away={!!view.you && seatTags?.[view.you] === BOT_PLAYING} locked={sending} onCall={(side) => { play('select'); send({ type: 'callCoin', side }); }}>
          {actor && !myTurn && offline?.has(actor) && <p>{nameOf(actor)} is offline. If they don't come back within {STAND_IN_AFTER_MS / 1000} s, a bot calls for them.</p>}
          {actor && !myTurn && late}
        </Draw>
      )}

      <section className={`prompt actionbar ${yourMove ? 'your-move' : ''} ${idle ? 'idle' : ''} ${coach ? 'coached' : ''}`} {...(coach ? { 'aria-live': 'polite' as const } : {})} ref={barRef}>
        {/* Whose turn, before and after: turns up when the turn passes, then fades (not in one-screen play).
            It has its place above the prompt, and is there only while someone has to move. */}
        {wheel && <div className="wheel-slot" aria-hidden="true">{wheel}</div>}
        <div className="action-main">
          {coach && <CoachWords key={coach.id} coach={coach} />}
          {replay ? replay.words(winner !== null && said) : coach ? null : (holding || endHolding) && winner ? (
            <>
              {!said && <span className="trick-goes" aria-hidden="true">The trick goes to…</span>}
              <h2 className={`trick-note ${said ? '' : 'unsaid'}`}>{!hotseat && winner === view.you ? 'You win the trick' : `${nameOf(winner)} wins the trick`}</h2>
              <p className={`muted next-trick ${said ? '' : 'unsaid'}`}>
                {whyWon(trickCards, view.trump.suit)}
                {!hotseat && winner === view.you && me && me.playBid !== null && me.tricksWon >= me.playBid ? (me.tricksWon === me.playBid ? ', exactly your bid' : `, but you bid ${me.playBid}`) : ''}
              </p>
            </>
          ) : !(roundOver && view.phase !== 'duel') && <h2>{prompt}</h2>}
          {trickMode === 'current' && view.phase === 'playing' && view.currentTrick.length > 0 && (!coach || coach.loose) && !replay && (
            <FollowNote trick={view.currentTrick} afterWizard={view.config.colourAfterWizardLead ?? true} />
          )}
          {hint && <p className="muted">{hint}</p>}
          {actor && !myTurn && !holding && !endHolding && !toss?.open && late}
          {view.hiddenCount > 0 && view.phase === 'bidding' && (
            <p className="mod-hint">
              {view.hiddenCount === 1 ? '1 of your cards stays' : `${view.hiddenCount} of your cards stay`} face down until every bid is in.
            </p>
          )}
          {error && <p className="error" role="alert">{error}</p>}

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
            <div className={`row center bids ${toWin(view) > 14 ? 'many' : ''}`} role="group" aria-label="Your bid">
              {coach && view.config.modifiers?.sideBets && <span className="sb-q">Your bid</span>}
              {Array.from({ length: toWin(view) + 1 }, (_, b) => (
                <button
                  key={b}
                  data-n={b}
                  className={b === forbiddenBid ? 'bid forbidden' : goalBid?.bid === b && betReady ? 'bid pointed' : 'bid'}
                  disabled={b === forbiddenBid || bidLocked || betIncomplete}
                  aria-describedby={b === forbiddenBid ? 'forbidden-bid-note' : undefined}
                  title={b === forbiddenBid ? 'Bids may not add up to the number of tricks' : betIncomplete ? 'Pick a number for your side bet, or "No bet"' : undefined}
                  onClick={() => {
                    play('select');
                    send({ type: 'bid', bid: b, ...(bet && bet.tricks !== null ? { sideBet: { target: bet.target, tricks: bet.tricks } } : {}) });
                  }}
                >
                  {b}
                </button>
              ))}
              {/* Lies over the grey numbers, so that nothing moves when it comes and goes (D-085). */}
              {betIncomplete && !coach && <span className="bids-wait" role="status">Your side bet needs a number</span>}
            </div>
          )}
          {myTurn && view.phase === 'bidding' && forbiddenBid !== null && forbiddenBid >= 0 && forbiddenBid <= toWin(view) && (
            <p className="muted small forbid-note" id="forbidden-bid-note">
              {forbiddenBid} is not allowed: the bids may not add up to {toWin(view)}.
            </p>
          )}

          {view.phase === 'adjustBids' && view.adjust && (
            <DoubleEdgePanel view={view} actor={actor} myTurn={myTurn && !sending} nameOf={nameOf} goal={goal} onAction={(a) => {
              play('select');
              send(a);
            }} />
          )}
          {view.phase === 'playing' && me?.holdsHandOf && (
            <p className="mod-hint chaos-hint">
              {hotseat ? `${me.name} plays` : "You're playing"} {whose(me.holdsHandOf).replace(/^Your$/, 'your')} cards, for that bid of {me.playBid}.
            </p>
          )}
        </div>
      </section>

      <section
        className={`hand dock ${handCount > 7 ? 'many' : ''} ${dealing ? 'dealing' : ''} ${yourMove ? 'your-turn' : ''}`}
        style={{ '--n': Math.max(1, handCount) } as CSSProperties} ref={handRef} onPointerMove={leanTo}
        aria-label={replay ? undefined : hotseat ? `${nameOf(actor)}'s hand` : 'Your hand'}
      >
        {replay?.foot}
        {hand.map((c, i) => {
          const playing = myTurn && view.phase === 'playing' && !holding && !sending;
          const legal = playing && view.legalCardIds.includes(c.id);
          return (
            <button
              key={c.id}
              data-id={c.id}
              className={`cardbtn ${legal ? 'legal' : ''} ${playing && !legal ? 'illegal' : ''} ${revealed.has(c.id) ? 'revealed' : ''} ${goal && 'play' in goal && goal.play === c.id ? 'pointed' : ''}`}
              style={{ '--i': i } as CSSProperties}
              disabled={!legal}
              onClick={(e) => {
                takeFrom(c.id, e.currentTarget);
                send({ type: 'play', cardId: c.id });
              }}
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
      {dealing && <span className="deal-back" ref={backRef} aria-hidden="true"><span className="cardwrap"><CardBack /></span></span>}
      {beside && <div className="beside-hand left">{beside.left}</div>}
      {beside && <div className="beside-hand right">{beside.right}</div>}
      <Narrator view={view} ready={myTurn && !holding && !dealing && !sending} ended={results && view.phase !== 'duel'} replay={!!replay} quiet={!!replay || (!!coach && !coach.loose)}
        notBid={forbiddenBid} draw={drawText} verdict={verdict ?? null} fight={!!fight} more={[aloud, newsWords(news)].filter(Boolean).join(' ')} dealt={beside?.dealt ?? ''} />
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

/** Two against two: the colours of the life bars. */
const SIDES = { you: '#2f8f45', boss: '#b3281c' };
function Seat(props: {
  id: string;
  name: string;
  /** Null: it doesn't count here (the others in a fight). */
  score: number | null;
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
  /** In a fight: the boss, its heads, your partner. */
  side: { text: string; side: 'you' | 'boss'; marked: boolean } | null;
  team: number | null;
  style: CSSProperties;
  /** Mode-specific extras under the seat (half-blind: the cards this player can't see). */
  extra?: ReactNode;
}) {
  const { tag, side, id, name, score, bid, won, stands, danger, word, dealer, active, away, you, pointed, delta, deltaKey, extra, team, style } = props;
  const shown = useCountUp(score ?? 0, 1100);
  const counting = score !== null && shown !== score;
  const teamColour = team !== null ? (TEAMS[team]?.colour ?? '#3b2a1c') : side?.marked ? SIDES[side.side] : null;
  return (
    <div className={`seat ${active ? 'active' : ''} ${away ? 'away' : ''} ${you ? 'me' : ''} ${pointed ? 'pointed' : ''} ${teamColour ? 'teamed' : ''} ${stands ? `stake-${stands}` : ''} ${danger ? 'stake-danger' : ''}`} data-seat={id} role="group" aria-label={name}
      style={teamColour ? ({ ...style, '--team': teamColour } as CSSProperties) : style}>
      {stands && <span className="stake" aria-hidden="true" style={stands === 'over' || stands === 'short' ? { backgroundImage: `url(${crackURL()})` } : undefined} />}
      {word && <span className="stake-word" key={word} aria-hidden="true">{word}</span>}
      <span className="turn-flag">{active ? (you ? 'YOUR TURN' : 'TURN') : ''}</span>
      {score !== null && <span className={`shield-frame ${counting ? 'counting' : ''}`}>
        {delta !== null && (
          <span key={deltaKey} className={`delta ${delta >= 0 ? 'pos' : 'neg'}`}>
            {delta >= 0 ? `+${delta}` : delta}
          </span>
        )}
        <ScoreShield score={shown} offline={away} label={`${name}: ${score} points`} />
      </span>}
      <span className="seat-name" title={name}>
        <span className="seat-name-text">
          {name}
          {you && name.toLowerCase() !== 'you' && <span className="you"> (you)</span>}
        </span>
        {dealer && <DealerCoin />}
        {tag && <BotBadge tag={tag} />}
      </span>
      {score !== null && <span className="seat-score">{shown}<span className="sr-only"> points</span></span>}
      <span className="seat-stats">
        {away ? <span className="seat-away"><span className="away-word">offline</span><span className="away-short" aria-hidden="true">away</span></span> : <BidPips bid={bid} won={won} />}
        {side?.text && <span className={`seat-tag side ${side.side}`}>{side.text}</span>}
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
        say('Sorcerer led: play any card')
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
    <div className="next-round">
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
    t.decidedBy === 'you' ? 'The wind has turned: you chose this colour'
    : t.card?.kind === 'wizard' ? say(t.suit ? 'Sorcerer turned up · dealer chose' : 'Sorcerer turned up')
    : t.card?.kind === 'jester' ? say('Jester turned up')
    : !t.card ? 'Last round · no card turned up'
    : null;
  return (
    <TrumpChip suit={t.suit} card={t.card} said={t.decidedBy === 'you'} label={t.eachTrickLead ? 'Lead colour' : 'No trump'}
      why={t.eachTrickLead ? `${why ? `${why} · ` : ''}each trick's lead colour is trump` : why} roundKey={view.round} />
  );
}

/**
 * "Bids 3 · Cards 4 · 1 under": the sum of the bids against the cards in hand (a standard Sorcerer
 * aid). Under: tricks nobody wants; over: a fight for tricks; even: everyone can make it.
 */
function BidMeter({ view }: { view: PlayerView }) {
  const bids = view.players.map((p) => p.bid).filter((b): b is number => b !== null);
  const sum = bids.reduce((a, b) => a + b, 0);
  // As many tricks as cards; with stacked decks half as many.
  const most = toWin(view);
  const pairs = most !== view.handSize;
  const diff = sum - most;
  const all = bids.length === view.players.length;
  const verdict = bids.length === 0 ? 'no bids' : diff === 0 ? 'even' : diff < 0 ? `${-diff} under` : `${diff} over`;
  const kind = bids.length === 0 ? 'none' : diff === 0 ? 'even' : diff < 0 ? 'under' : 'over';
  const title = (pairs ? `${sum} tricks bid, and there are ${most}` : `${sum} tricks bid for ${most} ${most === 1 ? 'card' : 'cards'} each`) +
    (all ? '' : ` (${view.players.length - bids.length} still to bid)`);
  return (
    <span className={`bid-meter ${kind} ${all ? '' : 'partial'} ${most === view.round ? '' : 'other-size'}`} title={title} role="img" aria-label={`Bids ${sum}, ${pairs ? 'tricks' : 'cards'} ${most}, ${verdict}${all ? '' : ' so far'}`}>
      <span>Bids <b>{sum}</b></span>
      <span className="sep" aria-hidden="true">·</span>
      <span>{pairs ? 'Tricks' : 'Cards'} <b>{most}</b></span>
      <span className="sep" aria-hidden="true">·</span>
      <span className="bid-verdict">{verdict}</span>
    </span>
  );
}

/** The coin for first place, as this table is to see it now: the toss that was made last, or who has to call the next one. */
function Draw({ view, toss, draw, face, hotseat, away, locked, onCall, children }: {
  view: PlayerView; toss: NonNullable<ReturnType<typeof useTosses>>; draw: string | undefined; face: string | undefined; hotseat: boolean; /** A bot has your seat. */ away: boolean; locked: boolean; onCall: (side: CoinSide) => void; children: ReactNode;
}) {
  const duel = view.duel!;
  const made = duel.tosses[toss.at] ?? null;
  const name = (id: string) => (!hotseat && id === view.you ? 'You' : (view.players.find((p) => p.id === id)?.name ?? ''));
  const [callers, others] = made ? [made.callers, made.others] : [duel.callers, duel.others];
  const first = view.players.find((p) => p.id === duel.players[0]);
  const teams = view.teamScores !== null && first?.team != null;
  /** Three teams or more: the lot has put some of them together, so everybody carries the sign of theirs. */
  const teamOf = (id: string) => view.players.find((p) => p.id === id)?.team ?? 0;
  const many = teams && new Set(duel.players.map(teamOf)).size > 2;
  const half = (ids: readonly string[]) => (many ? [...ids].sort((a, b) => teamOf(a) - teamOf(b)) : ids).map((id) => ({ id, name: name(id), ...(many ? { team: TEAMS[teamOf(id)] ?? { name: String(teamOf(id) + 1), colour: '#3b2a1c' } } : {}) }));
  const score = teams ? view.teamScores![first!.team!]! : (first?.score ?? 0);
  const last = !!made && toss.at === duel.tosses.length - 1 && duel.winner !== null;
  const mine = !made && !away && view.phase === 'duel' && (hotseat || callers[0] === view.you);
  return (
    <CoinDraw id={toss.at} title={draw ?? `Tie for first: ${score} points each`} callers={half(callers)} others={half(others)} toss={made} caller={callers.length ? name(callers[0]!) : ''} byBot={away && callers[0] === view.you}
      last={last} pictures={face} what={draw ? 'battle' : 'game'} prompt={mine ? `${hotseat ? `${name(callers[0]!)}, you` : 'You'} call it: crown or cap?` : null} onCall={onCall} locked={locked} onDone={toss.next}>
      {children}
    </CoinDraw>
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
      : Array.from({ length: 2 * toWin(view) + 1 }, (_, i) => i - toWin(view)).filter((d) => {
          if (d === 0) return false;
          const t = bidOf(id) + d;
          const m = mine + 2 * d;
          return t >= 0 && t <= toWin(view) && m >= 0 && m <= toWin(view);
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
            <div className="sb-row" key={target} ref={intoView}>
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

/** What a choice brings up comes into sight, also at the end of a panel that scrolls (D-127). */
const intoView = (el: HTMLElement | null): void => el?.scrollIntoView({ block: 'nearest' });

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
            aria-label={p.name} onClick={() => setBet({ target: p.id, tricks: null })}>
            <span className="bet-target" data-short={shortName(p.name)}><span>{p.name}</span></span>
          </button>
        ))}
      </div>
      {target && (
        <div className="sb-row" key={target.id} ref={intoView}>
          <span className="sb-q"><span className="sb-who">{target.name} </span>wins</span>
          {Array.from({ length: toWin(view) + 1 }, (_, t) => (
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
      <span className="sb-name">{name}</span> {bet.tricks} <span className={bet.points >= 0 ? 'pos' : 'neg'}>{bet.points >= 0 ? `+${bet.points}` : bet.points}</span>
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
        // Chaos: what was won for this bid, by whoever held the cards.
        return { total: r.totals[id] ?? 0, detail: <>{r.bids[id]}/{r.tricksWon[holderOf(r, id)]} <span className={d >= 0 ? 'pos' : 'neg'}>{d >= 0 ? `+${d}` : d}</span></> };
      }}
      about={`Best first. In each round: the total, then bid / won and the points.${view.history.some((r) => r.handFrom) ? ' With absolute chaos "won" is what somebody else won with your cards, and the points are for both hands.' : ''}`}
    />
  );
}

/** Who played this player's cards: with chaos somebody else. */
const holderOf = (r: RoundResult, id: string): string => Object.entries(r.handFrom ?? {}).find(([, bidder]) => bidder === id)?.[0] ?? id;

/** Chaos: everybody scores twice, so each half says what it is for: the own bid (somebody else played it) and the hand played (with somebody else's bid). */
function chaosNotes(view: PlayerView, last: RoundResult, id: string): [string, string] {
  const name = (p: string) => (p === view.you ? 'you' : (view.players.find((x) => x.id === p)?.name ?? ''));
  const from = last.handFrom?.[id] ?? id;
  const holder = holderOf(last, id);
  const was = last.originalBids?.[id] ?? last.bids[id];
  return [
    `bid ${last.bids[id]}${was !== last.bids[id] ? ` (was ${was})` : ''}, ${name(holder)} won ${last.tricksWon[holder]}`,
    `${from === view.you ? 'your' : `${name(from)}'s`} bid ${last.bids[from]}, won ${last.tricksWon[id]}`,
  ];
}
function ChaosCells({ view, last, id }: { view: PlayerView; last: RoundResult; id: string }) {
  const { asBidder, asHolder } = last.chaos![id]!;
  const [own, played] = chaosNotes(view, last, id);
  const half = (points: number, why: string) => (
    <td className="chaos-cell"><span className={points > 0 ? 'pos' : points < 0 ? 'neg' : ''}>{fmt(points)}</span><small>{why}</small></td>
  );
  return (
    <>
      {half(asBidder, own)}
      {half(asHolder, played)}
    </>
  );
}

/** Whoever hasn't typed in a name is called "You". */
const winsBy = (name: string): string => `${name} ${/^you$/i.test(name) ? 'win' : 'wins'}`;

/** A fight has no table of the results: what else there is to know about your own points. */
function FightNotes({ view, last }: { view: PlayerView; last: RoundResult }) {
  const bet = view.you ? last.sideBets?.[view.you] : undefined;
  const was = view.you ? last.originalBids?.[view.you] : undefined;
  if (view.phase === 'duel' || (!bet && !last.wild && (was === undefined || was === last.bids[view.you!]))) return null;
  return (
    <p className="muted small fight-notes">
      {was !== undefined && was !== last.bids[view.you!] && <span>Before the sword your bid was {was}. </span>}
      {bet && <span>Your side bet is in your points: <SideBetCell bet={bet} view={view} />. </span>}
      {last.wild && <span>The Jester's wheel: {WILD_INFO[last.wild].name}.{last.wild === 'doublePoints' ? ' All points counted twice.' : ''}</span>}
    </p>
  );
}

function RoundSummary({ view, children }: { view: PlayerView; children?: ReactNode }) {
  const last = view.history.at(-1);
  if (!last) return null;
  const bets = last.sideBets && Object.keys(last.sideBets).length ? last.sideBets : null;
  // Equal totals: the duel winner comes first.
  const ranking = [...view.players].sort((a, b) => b.score - a.score || Number(b.id === view.winner) - Number(a.id === view.winner));
  return (
    <div className="summary-wrap" key={last.round}>
      <table className="summary">
        <thead>
          <tr><th scope="col">Player</th>{last.chaos ? <><th scope="col">Own bid</th><th scope="col">Hand played</th></> : <><th scope="col">Bid</th><th scope="col">Won</th></>}{bets && <th scope="col" className="sb-cell">Side bet</th>}<th scope="col" aria-label="Points">Δ</th><th scope="col">Total</th></tr>
        </thead>
        <tbody>
          {ranking.map((p, i) => (
            <tr key={p.id} className={p.id === view.you ? 'mine' : ''} style={{ '--i': i } as CSSProperties}>
              <td>
                {p.name}
                {/* Phones have no room for these columns (styles.css). */}
                {(last.chaos || bets?.[p.id]) && (
                  <small className="row-notes">
                    {last.chaos && chaosNotes(view, last, p.id).map((note) => <span key={note}>{note}</span>)}
                    {bets?.[p.id] && <span>side bet: <SideBetCell bet={bets[p.id]!} view={view} /></span>}
                  </small>
                )}
              </td>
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
      {children}
    </div>
  );
}
