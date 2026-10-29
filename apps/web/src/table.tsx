// The game table, driven only by a PlayerView. Used by the online game and by practice mode.
import type { ReactNode } from 'react';
import { SUITS, cardLabel, sortHand } from '@wizard/game-engine';
import type { Card, PlayerView, Suit } from '@wizard/game-engine';
import type { ClientAction } from '@wizard/shared-types';

export const SUIT_SYMBOL: Record<Suit, string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };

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
  if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (view.phase === 'gameOver') prompt = 'Game over';
  else if (!myTurn) {
    const verb = view.phase === 'chooseTrump' ? 'choose trump' : view.phase === 'bidding' ? 'bid' : 'play';
    const away = actor && offline?.has(actor) ? ' (offline, waiting for them to reconnect)' : '';
    prompt = `Waiting for ${nameOf(actor)} to ${verb}…${away}`;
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

  const trickCards =
    view.currentTrick.length > 0 ? view.currentTrick : view.phase !== 'playing' ? (view.lastTrick?.cards ?? []) : [];

  return (
    <main className="table">
      <header className="bar">
        <strong>Round {view.round} / {view.config.rounds}</strong>
        <TrumpBadge view={view} />
        <div className="row">{headerExtra}</div>
      </header>

      <section className="players" aria-label="Players">
        {view.players.map((p) => (
          <div key={p.id} className={`player ${p.id === actor ? 'active' : ''} ${offline?.has(p.id) ? 'away' : ''}`}>
            <div className="pname">
              <span>
                {p.name}
                {!hotseat && p.id === view.you && <span className="you"> (you)</span>}
              </span>
              <span>
                {offline?.has(p.id) && <span className="tag-off">offline</span>}
                {p.isDealer && <span className="badge" title="Dealer">D</span>}
              </span>
            </div>
            <div className="pstats">
              <span>bid {p.bid ?? '–'}</span>
              <span>won {p.tricksWon}</span>
              <span className="score">{p.score}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="trick" aria-label="Current trick">
        {view.currentTrick.length === 0 && view.lastTrick && view.phase === 'playing' && (
          <p className="muted">Last trick won by {nameOf(view.lastTrick.winner)}</p>
        )}
        <div className="cards">
          {trickCards.map((pc) => (
            <figure key={pc.card.id}>
              <CardFace card={pc.card} />
              <figcaption>{nameOf(pc.playerId)}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="prompt" aria-live="polite">
        <h2>{prompt}</h2>
        {error && <p className="error">{error}</p>}

        {myTurn && view.phase === 'chooseTrump' && (
          <div className="row">
            {SUITS.map((s) => (
              <button key={s} onClick={() => onAction({ type: 'chooseTrump', suit: s })}>
                {SUIT_SYMBOL[s]} {s}
              </button>
            ))}
          </div>
        )}

        {myTurn && view.phase === 'bidding' && (
          <div className="row">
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

      {view.hand.length > 0 && (
        <section className="hand" aria-label="Your hand">
          {sortHand(view.hand).map((c) => {
            const legal = myTurn && view.phase === 'playing' && view.legalCardIds.includes(c.id);
            return (
              <button
                key={c.id}
                className={`cardbtn ${myTurn && view.phase === 'playing' && !legal ? 'illegal' : ''}`}
                disabled={!legal}
                onClick={() => onAction({ type: 'play', cardId: c.id })}
                aria-label={cardLabel(c)}
              >
                <CardFace card={c} />
              </button>
            );
          })}
        </section>
      )}
    </main>
  );
}

function TrumpBadge({ view }: { view: PlayerView }) {
  const t = view.trump;
  let text: string;
  if (t.suit) text = `${SUIT_SYMBOL[t.suit]} ${t.suit}`;
  else if (t.eachTrickLead) text = "each trick's lead colour";
  else text = 'none';
  return (
    <span className="trump">
      Trump: {t.card ? <CardFace card={t.card} small /> : null}
      <b>{text}</b>
    </span>
  );
}

function RoundSummary({ view, children }: { view: PlayerView; children?: ReactNode }) {
  const last = view.history.at(-1);
  if (!last) return null;
  const ranking = [...view.players].sort((a, b) => b.score - a.score);
  return (
    <div>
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
      {view.phase === 'gameOver' && <p className="winner"><strong>{ranking[0]?.name} wins!</strong></p>}
      {children}
    </div>
  );
}

export function CardFace({ card, small }: { card: Card; small?: boolean }) {
  const cls = `card ${small ? 'small' : ''} ${card.kind === 'number' ? card.suit : card.kind}`;
  if (card.kind === 'wizard') return <span className={cls}><b>W</b><i>Wizard</i></span>;
  if (card.kind === 'jester') return <span className={cls}><b>J</b><i>Jester</i></span>;
  return <span className={cls}><b>{card.rank}</b><i>{SUIT_SYMBOL[card.suit]}</i></span>;
}
