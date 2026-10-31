// The game table, driven only by a PlayerView. Used by the online game and by practice mode.
import type { ReactNode } from 'react';
import { SUITS, sortHand } from '@wizard/game-engine';
import type { PlayerView } from '@wizard/game-engine';
import type { ClientAction } from '@wizard/shared-types';
import { ScoreShield, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { PixelCard, cardName } from './art/PixelCard.tsx';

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
};

export function GameTable({ view, onAction, offline, hotseat, disabled, headerExtra, gameOverExtra, error }: Props) {
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '';
  const actor = view.currentPlayer;
  const myTurn = actor !== null && actor === view.you && !disabled;
  const who = hotseat ? nameOf(actor) : 'Your turn';

  let prompt: string;
  let hint = '';
  if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (view.phase === 'gameOver') prompt = 'Game over';
  else if (!myTurn) {
    const verb = view.phase === 'chooseTrump' ? 'choose trump' : view.phase === 'bidding' ? 'bid' : 'play';
    prompt = `Waiting for ${nameOf(actor)} to ${verb}…`;
    if (actor && offline?.has(actor)) hint = 'They are offline. The game continues when they reconnect.';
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

  const showingLast = view.currentTrick.length === 0 && view.phase !== 'playing' && view.lastTrick !== null;
  const trickCards = view.currentTrick.length > 0 ? view.currentTrick : showingLast ? view.lastTrick!.cards : [];
  const hand = sortHand(view.hand);

  return (
    <div className="table">
      <header className="bar">
        <span className="round">Round {view.round} / {view.config.rounds}</span>
        <TrumpBadge view={view} />
        <div className="bar-extra">{headerExtra}</div>
      </header>

      <section className="shields" aria-label="Scoreboard">
        {view.players.map((p) => {
          const active = p.id === actor;
          const away = offline?.has(p.id) ?? false;
          const isYou = !hotseat && p.id === view.you;
          return (
            <div key={p.id} className={`seat ${active ? 'active' : ''} ${away ? 'away' : ''}`}>
              <span className="turn-flag">{active ? (isYou ? 'YOUR TURN' : 'TURN') : ''}</span>
              <span className="shield-frame">
                <ScoreShield score={p.score} offline={away} label={`${p.name}: ${p.score} points`} />
              </span>
              <span className="seat-name">
                {p.name}
                {isYou && <span className="you"> (you)</span>}
                {p.isDealer && <span className="dealer" title="Dealer">D</span>}
              </span>
              <span className="seat-stats">{away ? 'offline' : `bid ${p.bid ?? '–'} · won ${p.tricksWon}`}</span>
            </div>
          );
        })}
      </section>

      <section className="trick" aria-label={showingLast ? 'Last trick' : 'Current trick'}>
        {view.currentTrick.length === 0 && view.lastTrick && view.phase === 'playing' && (
          <p className="muted">Last trick won by {nameOf(view.lastTrick.winner)}</p>
        )}
        {trickCards.length > 0 && (
          <div className="trick-cards">
            {trickCards.map((pc) => (
              <figure key={pc.card.id} className={showingLast && view.lastTrick?.winner === pc.playerId ? 'won' : ''}>
                <span className="cardwrap">
                  <PixelCard card={pc.card} />
                </span>
                <figcaption>{nameOf(pc.playerId)}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      <section className="prompt" aria-live="polite">
        <h2>{prompt}</h2>
        {hint && <p className="muted">{hint}</p>}
        {error && <p className="error">{error}</p>}

        {myTurn && view.phase === 'chooseTrump' && (
          <div className="row center">
            {SUITS.map((s) => (
              <button key={s} className="suit-btn" style={suitVars(s)} onClick={() => onAction({ type: 'chooseTrump', suit: s })}>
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
                disabled={b === forbiddenBid}
                title={b === forbiddenBid ? 'House rule: bids may not add up to the hand size' : undefined}
                onClick={() => onAction({ type: 'bid', bid: b })}
              >
                {b}
              </button>
            ))}
          </div>
        )}

        {(view.phase === 'roundOver' || view.phase === 'gameOver') && (
          <RoundSummary view={view}>
            {view.phase === 'roundOver' ? (
              <button className="primary" disabled={disabled} onClick={() => onAction({ type: 'startNextRound' })}>
                Deal round {view.round + 1}
              </button>
            ) : (
              gameOverExtra
            )}
          </RoundSummary>
        )}
      </section>

      {hand.length > 0 && (
        <section className={`hand ${hand.length > 7 ? 'many' : ''}`} aria-label={hotseat ? `${nameOf(actor)}'s hand` : 'Your hand'}>
          {hand.map((c) => {
            const playing = myTurn && view.phase === 'playing';
            const legal = playing && view.legalCardIds.includes(c.id);
            return (
              <button
                key={c.id}
                className={`cardbtn ${legal ? 'legal' : ''} ${playing && !legal ? 'illegal' : ''}`}
                disabled={!legal}
                onClick={() => onAction({ type: 'play', cardId: c.id })}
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

function TrumpBadge({ view }: { view: PlayerView }) {
  const t = view.trump;
  let text: ReactNode;
  if (t.suit) text = <b style={suitVars(t.suit)} className="trump-name">{SUIT_NAME[t.suit]}</b>;
  else if (t.eachTrickLead) text = <b>each trick's lead colour</b>;
  else text = <b>none</b>;
  return (
    <span className="trump">
      <span className="muted">Trump</span>
      {t.card && (
        <span className="cardwrap mini" title={cardName(t.card)}>
          <PixelCard card={t.card} />
        </span>
      )}
      {text}
    </span>
  );
}

function RoundSummary({ view, children }: { view: PlayerView; children?: ReactNode }) {
  const last = view.history.at(-1);
  if (!last) return null;
  const ranking = [...view.players].sort((a, b) => b.score - a.score);
  return (
    <div className="summary-wrap">
      <table className="summary">
        <thead>
          <tr><th>Player</th><th>Bid</th><th>Won</th><th>Δ</th><th>Total</th></tr>
        </thead>
        <tbody>
          {ranking.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{last.bids[p.id]}</td>
              <td>{last.tricksWon[p.id]}</td>
              <td className={(last.scoreDelta[p.id] ?? 0) >= 0 ? 'pos' : 'neg'}>{last.scoreDelta[p.id]}</td>
              <td>{last.totals[p.id]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {view.phase === 'gameOver' && <p className="winner">{ranking[0]?.name} wins!</p>}
      {children}
    </div>
  );
}
