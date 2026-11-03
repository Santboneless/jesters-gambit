// The game table, driven only by a PlayerView. Used by the online game and by practice mode.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { DIE_SIDES, SUITS, ledSuit, sortHand } from '@wizard/game-engine';
import type { CompletedTrick, PlayerView } from '@wizard/game-engine';
import { ROUND_BREAK_MS, STAND_IN_AFTER_MS } from '@wizard/shared-types';
import type { ClientAction } from '@wizard/shared-types';
import { ScoreShield, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { PixelCard, cardName } from './art/PixelCard.tsx';
import { reducedMotion, useCountUp, usePulse, useTimers } from './art/motion.ts';
import { play, setMusicScene } from './fx/audio.ts';
import { cardVoice, scoreTone } from './fx/synth.ts';
import { cardEffect, impact, scoreEffect, shake } from './fx/particles.ts';

type Props = {
  view: PlayerView;
  onAction: (a: ClientAction) => void;
  /** Player ids currently offline (online games only). */
  offline?: Set<string>;
  /** Practice mode: the viewer is always whoever must act. */
  hotseat?: boolean;
  disabled?: boolean;
  headerExtra?: ReactNode;
  gameOverExtra?: ReactNode;
  error?: string | null;
  /** Local time at which the next round is dealt automatically (round break), if known. */
  nextRoundAt?: number | null;
  /** Shown at the end of a round instead of the automatic countdown (solo: a "Next round" button). */
  roundOverExtra?: ReactNode;
  /** Small label under a player's name, e.g. "BOT · HARD" or "BOT PLAYING". */
  seatTags?: Record<string, string>;
};

/** How long a finished trick stays on the table before it is swept to its winner. */
const TRICK_HOLD_MS = 1500;
const TRICK_SWEEP_MS = 450;

export function GameTable({ view, onAction, offline, hotseat, disabled, headerExtra, gameOverExtra, error, nextRoundAt, seatTags, roundOverExtra }: Props) {
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '';
  const actor = view.currentPlayer;
  const myTurn = actor !== null && actor === view.you && !disabled;
  const who = hotseat ? nameOf(actor) : 'Your turn';
  // The round summary stays up for the dice duel too.
  const roundOver = view.phase === 'roundOver' || view.phase === 'tieBreak' || view.phase === 'gameOver';
  // While the deciding die is still rolling on screen, don't give the result away.
  const duelRolling = usePulse(view.tieBreak?.rolls.length ?? 0, 1100);
  const decided = view.phase === 'gameOver' && !duelRolling;
  const last = view.history.at(-1);

  let prompt: string;
  let hint = '';
  if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (view.phase === 'tieBreak') prompt = 'Tie for first place!';
  else if (view.phase === 'gameOver') prompt = duelRolling ? 'Tie for first place!' : 'Game over';
  else if (!myTurn) {
    const verb = view.phase === 'chooseTrump' ? 'choose trump' : view.phase === 'bidding' ? 'bid' : 'play';
    prompt = `Waiting for ${nameOf(actor)} to ${verb}…`;
    if (actor && offline?.has(actor)) hint = `They are offline. If they don't come back within ${STAND_IN_AFTER_MS / 1000} s, a bot plays for them.`;
  } else if (view.phase === 'chooseTrump') prompt = `${who}: a Wizard was turned up, choose trump`;
  else if (view.phase === 'bidding') prompt = `${who}: how many tricks will you win?`;
  else prompt = `${who}: play a card`;

  // Optional house rule: the last bidder may not make the bids add up to the hand size.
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
  const later = useTimers();
  useEffect(() => {
    if (lastKey === prevLastKey.current) return;
    prevLastKey.current = lastKey;
    if (!view.lastTrick || view.phase !== 'playing') {
      setHeld(null);
      return;
    }
    const key = lastKey;
    setHeld({ key, trick: view.lastTrick, sweeping: false });
    if (!hotseat && view.lastTrick.winner === view.you) play('trick-won', { delay: 350 });
    later(() => {
      setHeld((h) => (h?.key === key ? { ...h, sweeping: !reducedMotion() } : h));
      play('sweep', { volume: 0.7 });
    }, TRICK_HOLD_MS);
    later(() => setHeld((h) => (h?.key === key ? null : h)), TRICK_HOLD_MS + TRICK_SWEEP_MS);
  }, [lastKey]); // eslint-disable-line react-hooks/exhaustive-deps

  let trickCards = view.currentTrick;
  let trickMode: 'current' | 'held' | 'last' | 'none' = 'current';
  let winner: string | null = null;
  if (view.currentTrick.length === 0) {
    if (held && view.phase === 'playing') {
      trickCards = held.trick.cards;
      trickMode = 'held';
      winner = held.trick.winner;
    } else if (roundOver && view.lastTrick) {
      trickCards = view.lastTrick.cards;
      trickMode = 'last';
      winner = view.lastTrick.winner;
    } else trickMode = 'none';
  }

  // ---- round-start banner (round end/game over: the prompt itself becomes a ribbon) ----------
  const [herald, setHerald] = useState<{ id: number; title: string; sub: string } | null>(null);
  const heraldId = useRef(0);
  useEffect(() => {
    if (roundOver) return;
    const id = ++heraldId.current;
    setHerald({ id, title: `Round ${view.round}`, sub: `${view.round} ${view.round === 1 ? 'card' : 'cards'} each` });
    later(() => setHerald((h) => (h?.id === id ? null : h)), 2300);
  }, [view.round]); // eslint-disable-line react-hooks/exhaustive-deps
  const champion = view.players.find((p) => p.id === view.winner) ?? null;
  const byDuel = (view.tieBreak?.rolls.length ?? 0) > 0;

  const dealing = usePulse(view.round, 1600, true);

  // ---- sound + particles -------------------------------------------------------------------
  // At the table the calmer "thinking" music plays; leaving the table goes back to the menu music.
  useEffect(() => {
    setMusicScene('game');
    return () => setMusicScene('menu');
  }, []);
  const tableRef = useRef<HTMLDivElement>(null);
  // A card that newly appears on the table: its sound, its rank's voice and its particle effect.
  const trickIds = trickCards.map((pc) => pc.card.id).join(',');
  const seenIds = useRef(new Set(trickCards.map((pc) => pc.card.id)));
  useEffect(() => {
    const fresh = trickCards.filter((pc) => !seenIds.current.has(pc.card.id));
    seenIds.current = new Set(trickCards.map((pc) => pc.card.id));
    fresh.forEach((pc, i) => {
      later(() => {
        play('play');
        cardVoice(pc.card);
        const el = tableRef.current?.querySelector(`.trick-cards [data-card="${pc.card.id}"] .cardwrap`);
        if (!el) return;
        const r = el.getBoundingClientRect();
        const quake = cardEffect(pc.card, r.left + r.width / 2, r.top + r.height / 2);
        if (quake) shake(tableRef.current, quake === 2);
        if (pc.card.kind !== 'number') impact(el, pc.card.kind);
      }, 60 + i * 200);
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
  const prevPhase = useRef(view.phase);
  useEffect(() => {
    const was = prevPhase.current;
    prevPhase.current = view.phase;
    if (!roundOver || !last) return;
    // The dice duel just ended: the scores were already celebrated, only the fanfare is left
    // (after the die has landed).
    if (was === 'tieBreak' && view.phase === 'gameOver') {
      play('game-over', { delay: 1500 });
      return;
    }
    const mine = hotseat || !view.you ? null : (last.scoreDelta[view.you] ?? null);
    if (view.phase === 'gameOver') play('game-over', { delay: 300 });
    else play(mine === null || mine >= 0 ? 'round-good' : 'round-bad', { delay: 300 });
    if (mine === null || mine >= 0) {
      play('coins', { delay: 700 });
      scoreTone(true);
    } else scoreTone(false);
    view.players.forEach((p, i) => {
      const d = last.scoreDelta[p.id] ?? 0;
      later(() => {
        const el = tableRef.current?.querySelector(`[data-seat="${p.id}"] .shield-frame`);
        if (!el) return;
        const r = el.getBoundingClientRect();
        scoreEffect(r.left + r.width / 2, r.top + r.height * 0.4, d >= 0);
        if (d > 0) play('chip', { volume: 0.5, rate: 0.9 + i * 0.05 });
      }, 500 + i * 120);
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
  const tableKey = `${view.round}|${view.phase}|${view.currentPlayer}|${view.currentTrick.length}|${lastKey}`;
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

  return (
    <div className="table" ref={tableRef}>
      {herald && (
        <div className="herald" key={herald.id} aria-hidden="true">
          <span className="herald-title">{herald.title}</span>
          {herald.sub && <span className="herald-sub">{herald.sub}</span>}
        </div>
      )}

      <header className="bar">
        <span className="round">Round {view.round} / {view.config.rounds}</span>
        <div className="bar-extra">{headerExtra}</div>
      </header>

      <section className="shields" aria-label="Scoreboard">
        {view.players.map((p) => (
          <Seat
            key={p.id}
            id={p.id}
            name={p.name}
            score={p.score}
            bid={p.bid}
            won={p.tricksWon}
            dealer={p.isDealer}
            active={p.id === actor}
            away={offline?.has(p.id) ?? false}
            you={!hotseat && p.id === view.you}
            delta={roundOver && last ? (last.scoreDelta[p.id] ?? null) : null}
            deltaKey={last?.round ?? 0}
            tag={seatTags?.[p.id] ?? null}
          />
        ))}
      </section>

      <section className="center">
        <TrumpPanel view={view} />
        <section className="trick" aria-label={trickMode === 'current' ? 'Current trick' : 'Last trick'}>
          {trickMode === 'held' && winner && <p className="trick-note">{nameOf(winner)} wins the trick</p>}
          {trickMode === 'current' && view.phase === 'playing' && view.currentTrick.length > 0 && (
            <FollowNote trick={view.currentTrick} afterWizard={view.config.colourAfterWizardLead ?? true} />
          )}
          {trickMode === 'none' && view.lastTrick && view.phase === 'playing' && (
            <p className="muted">Last trick won by {nameOf(view.lastTrick.winner)}</p>
          )}
          {trickMode === 'none' && !view.lastTrick && view.phase === 'playing' && (
            <p className="muted">{nameOf(actor)} leads the first trick</p>
          )}
          {trickCards.length > 0 && (
            <div className={`trick-cards ${held?.sweeping && trickMode === 'held' ? 'sweep' : ''}`}>
              {trickCards.map((pc) => (
                <figure key={pc.card.id} data-card={pc.card.id} className={winner === pc.playerId ? 'won' : ''}>
                  <span className="cardwrap">
                    <PixelCard card={pc.card} />
                  </span>
                  <figcaption>{nameOf(pc.playerId)}</figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>
      </section>

      <section className="prompt" aria-live="polite">
        {roundOver ? (
          <h2 className="ribbon" key={`${view.round}-${view.phase}-${decided}`}>
            {prompt}
            <span className="ribbon-sub">
              {decided && champion
                ? `${champion.name} wins with ${champion.score} points${byDuel ? ' and the dice duel' : ''}`
                : view.phase === 'tieBreak' || view.phase === 'gameOver'
                  ? 'Dice duel: the closest guess to a 20-sided die wins'
                  : 'Scores are in'}
            </span>
          </h2>
        ) : (
          <h2>{holding ? (myTurn ? (hotseat ? `${nameOf(actor)} leads the next trick…` : 'You lead the next trick…') : 'Next trick in a moment…') : prompt}</h2>
        )}
        {hint && <p className="muted">{hint}</p>}
        {error && <p className="error">{error}</p>}

        {myTurn && view.phase === 'chooseTrump' && (
          <div className="row center">
            {SUITS.map((s) => (
              <button key={s} className="suit-btn" style={suitVars(s)} onClick={() => {
                play('select');
                send({ type: 'chooseTrump', suit: s });
              }}>
                <SuitIcon suit={s} size={22} /> {SUIT_NAME[s]}
              </button>
            ))}
          </div>
        )}

        {myTurn && view.phase === 'bidding' && (
          <div className="row center">
            {Array.from({ length: view.round + 1 }, (_, b) => (
              <button
                key={b}
                className="bid"
                disabled={b === forbiddenBid || bidLocked}
                title={b === forbiddenBid ? 'House rule: bids may not add up to the hand size' : undefined}
                onClick={() => {
                  play('select');
                  send({ type: 'bid', bid: b });
                }}
              >
                {b}
              </button>
            ))}
          </div>
        )}

        {view.tieBreak && (
          <DiceDuel view={view} myTurn={myTurn} hotseat={!!hotseat} nameOf={nameOf} onGuess={(n) => send({ type: 'guess', number: n })} />
        )}

        {roundOver && (
          <RoundSummary view={view} decided={decided}>
            {view.phase === 'roundOver'
              ? (roundOverExtra ?? <NextRoundCountdown round={view.round + 1} at={nextRoundAt ?? null} />)
              : decided
                ? gameOverExtra
                : null}
          </RoundSummary>
        )}
      </section>

      {hand.length > 0 && (
        <section
          className={`hand ${hand.length > 7 ? 'many' : ''} ${dealing ? 'dealing' : ''}`}
          aria-label={hotseat ? `${nameOf(actor)}'s hand` : 'Your hand'}
        >
          {hand.map((c, i) => {
            const playing = myTurn && view.phase === 'playing' && !holding && !sending;
            const legal = playing && view.legalCardIds.includes(c.id);
            return (
              <button
                key={c.id}
                className={`cardbtn ${legal ? 'legal' : ''} ${playing && !legal ? 'illegal' : ''}`}
                style={{ '--i': i } as CSSProperties}
                disabled={!legal}
                onClick={() => send({ type: 'play', cardId: c.id })}
                aria-label={cardName(c) + (playing && !legal ? ' (cannot be played now)' : '')}
              >
                <PixelCard card={c} />
              </button>
            );
          })}
        </section>
      )}
    </div>
  );
}

function Seat(props: {
  id: string;
  name: string;
  score: number;
  bid: number | null;
  won: number;
  dealer: boolean;
  active: boolean;
  away: boolean;
  you: boolean;
  delta: number | null;
  deltaKey: number;
  tag: string | null;
}) {
  const { tag, id, name, score, bid, won, dealer, active, away, you, delta, deltaKey } = props;
  const shown = useCountUp(score, 1100);
  const counting = shown !== score;
  return (
    <div className={`seat ${active ? 'active' : ''} ${away ? 'away' : ''}`} data-seat={id}>
      <span className="turn-flag">{active ? (you ? 'YOUR TURN' : 'TURN') : ''}</span>
      <span className={`shield-frame ${counting ? 'counting' : ''}`}>
        {delta !== null && (
          <span key={deltaKey} className={`delta ${delta >= 0 ? 'pos' : 'neg'}`}>
            {delta >= 0 ? `+${delta}` : delta}
          </span>
        )}
        <ScoreShield score={shown} offline={away} label={`${name}: ${score} points`} />
      </span>
      <span className="seat-name">
        {name}
        {you && <span className="you"> (you)</span>}
        {dealer && <span className="dealer" title="Dealer">D</span>}
      </span>
      <span className="seat-stats">
        {away ? (
          'offline'
        ) : (
          <>
            <span>bid {bid ?? '-'}</span>
            <span className="sep"> · </span>
            <span>won {won}</span>
          </>
        )}
      </span>
      {tag && <span className="seat-tag">{tag}</span>}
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
        'Wizard led: play any card'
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

function TrumpPanel({ view }: { view: PlayerView }) {
  const t = view.trump;
  let label: ReactNode;
  if (t.suit) {
    label = (
      <span className="trump-name" style={suitVars(t.suit)}>
        <SuitIcon suit={t.suit} size={18} /> {SUIT_NAME[t.suit]}
      </span>
    );
  } else if (t.eachTrickLead) label = <span className="trump-name">Each trick's lead colour</span>;
  else label = <span className="trump-name">No trump</span>;
  const why =
    t.card?.kind === 'wizard' ? (t.suit ? 'Wizard turned up · dealer chose' : 'Wizard turned up')
    : t.card?.kind === 'jester' ? 'Jester turned up'
    : !t.card ? 'Last round · no card turned up'
    : null;
  return (
    <aside className="trump-panel" aria-label="Trump">
      <span className="trump-title">Trump</span>
      {t.card ? (
        <span className="cardwrap trump-card" key={`${view.round}-${t.card.id}`} title={cardName(t.card)}>
          <PixelCard card={t.card} />
        </span>
      ) : (
        <span className="trump-empty" key={`${view.round}-none`}>No card</span>
      )}
      {label}
      {why && <span className="trump-why">{why}</span>}
    </aside>
  );
}

function RoundSummary({ view, decided, children }: { view: PlayerView; decided: boolean; children?: ReactNode }) {
  const last = view.history.at(-1);
  if (!last) return null;
  // Highest score first; on equal scores, the dice duel's winner comes first.
  const w = decided ? view.winner : null;
  const ranking = [...view.players].sort((a, b) => b.score - a.score || (b.id === w ? 1 : 0) - (a.id === w ? 1 : 0));
  return (
    <div className="summary-wrap" key={last.round}>
      <table className="summary">
        <thead>
          <tr><th>Player</th><th>Bid</th><th>Won</th><th>Δ</th><th>Total</th></tr>
        </thead>
        <tbody>
          {ranking.map((p, i) => (
            <tr key={p.id} style={{ '--i': i } as CSSProperties}>
              <td>{p.name}</td>
              <td>{last.bids[p.id]}</td>
              <td>{last.tricksWon[p.id]}</td>
              <td className={(last.scoreDelta[p.id] ?? 0) >= 0 ? 'pos' : 'neg'}>{last.scoreDelta[p.id]}</td>
              <td>{last.totals[p.id]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {decided && <p className="winner">{ranking[0]?.name} wins!</p>}
      {view.tieBreak && !decided && <p className="muted">Tied on {ranking[0]?.score} points: the dice duel decides the winner.</p>}
      {children}
    </div>
  );
}

// ---- dice duel ----------------------------------------------------------------------------------

/** Tie for first place (RULES.md §8): pick a free number 1–20, a d20 is rolled, closest wins. */
function DiceDuel({ view, myTurn, hotseat, nameOf, onGuess }: {
  view: PlayerView;
  myTurn: boolean;
  hotseat: boolean;
  nameOf: (id: string | null) => string;
  onGuess: (n: number) => void;
}) {
  const tb = view.tieBreak!;
  const lastRoll = tb.rolls.at(-1) ?? null;
  const count = tb.rolls.length;
  const [face, setFace] = useState<number | null>(lastRoll?.roll ?? null);
  const [rolling, setRolling] = useState(false);
  const seen = useRef(count);
  const later = useTimers();
  useEffect(() => {
    if (count === seen.current) return;
    seen.current = count;
    const final = tb.rolls.at(-1)!.roll;
    if (reducedMotion()) {
      setFace(final);
      play('dice');
      return;
    }
    setRolling(true);
    play('dice-shake');
    const iv = setInterval(() => setFace(1 + Math.floor(Math.random() * DIE_SIDES)), 70);
    later(() => {
      clearInterval(iv);
      setFace(final);
      setRolling(false);
      play('dice');
    }, 1100);
    return () => clearInterval(iv);
  }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = view.phase === 'tieBreak';
  const guesser = open ? view.currentPlayer : null;
  const taken = new Set(Object.values(tb.guesses));
  const canPick = open && myTurn && !rolling;
  // While the die rolls, keep showing the guesses of the throw being rolled.
  const shownGuesses = (rolling || !open) && lastRoll ? lastRoll.guesses : tb.guesses;
  const rowPlayers = rolling && lastRoll ? Object.keys(lastRoll.guesses) : open ? tb.order : Object.keys(lastRoll?.guesses ?? {});

  let status: string;
  if (rolling) status = 'Rolling…';
  else if (!open && view.winner) status = `${nameOf(view.winner)} was closest and wins!`;
  else if (lastRoll && lastRoll.closest.length > 1)
    status = `Rolled ${lastRoll.roll}: ${lastRoll.closest.map(nameOf).join(' and ')} were equally close. Throw again!`;
  else if (canPick) status = hotseat ? `${nameOf(guesser)}: pick a number nobody has taken` : 'Your turn: pick a number nobody has taken';
  else status = `Waiting for ${nameOf(guesser)} to pick a number…`;

  return (
    <section className="dice-duel" aria-label="Dice duel">
      <h3>Dice duel{count > 0 ? ` · throw ${open && !rolling ? count + 1 : count}` : ''}</h3>
      <p className="muted small">
        Each tied player picks a different number from 1 to {DIE_SIDES}. A {DIE_SIDES}-sided die is rolled and the closest number wins. Equally close? Throw again.
      </p>
      <div className="duel-row">
        <div className={`d20 ${rolling ? 'rolling' : ''} ${face === null ? 'blank' : ''}`} aria-live="polite" aria-label={face === null ? 'Die not rolled yet' : `Die shows ${face}`}>
          <span>{face ?? '?'}</span>
        </div>
        <ul className="duel-players">
          {rowPlayers.map((id) => {
            const g = shownGuesses[id];
            const won = !rolling && lastRoll && !open && view.winner === id;
            const tied = !rolling && lastRoll && open && lastRoll.closest.includes(id);
            return (
              <li key={id} className={`${id === guesser && !rolling ? 'picking' : ''} ${won ? 'won' : ''} ${tied ? 'tied' : ''}`}>
                <span className="duel-name">{nameOf(id)}</span>
                <span className="duel-guess">{g ?? (id === guesser ? '…' : '?')}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="duel-status">{status}</p>
      {canPick && (
        <div className="duel-numbers" role="group" aria-label="Pick a number">
          {Array.from({ length: DIE_SIDES }, (_, i) => i + 1).map((n) => (
            <button key={n} className="bid" disabled={taken.has(n)} onClick={() => { play('select'); onGuess(n); }}>
              {n}
            </button>
          ))}
        </div>
      )}
      {count > 1 && (
        <ol className="duel-history">
          {tb.rolls.slice(0, rolling ? -1 : undefined).map((r, i) => (
            <li key={i}>
              Throw {i + 1}: rolled {r.roll}. {Object.entries(r.guesses).map(([id, g]) => `${nameOf(id)} ${g}`).join(', ')}.
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
