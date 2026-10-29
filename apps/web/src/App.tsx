// Local pass-and-play demo of the rules engine (no server yet).
// It shows the hand of whoever must act, so it is a development/testing tool,
// not the real online client. The online lobby + table replace it from M2 onwards.
import { useMemo, useState } from 'react';
import {
  SUITS,
  applyAction,
  cardLabel,
  createConfig,
  createGame,
  currentPlayerId,
  getPlayerView,
  sortHand,
} from '@wizard/game-engine';
import type { Action, Card, GameState, Suit } from '@wizard/game-engine';

const SUIT_SYMBOL: Record<Suit, string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

export function App() {
  const [game, setGame] = useState<GameState | null>(null);
  return game ? <Table game={game} setGame={setGame} /> : <Setup onStart={setGame} />;
}

function Setup({ onStart }: { onStart: (g: GameState) => void }) {
  const [count, setCount] = useState(4);
  const [preset, setPreset] = useState('balanced');
  const [hook, setHook] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    try {
      const config = createConfig({
        playerCount: count,
        ...(count >= 7 ? { preset: count === 12 ? preset : 'balanced' } : {}),
        forbidBidSumEqualsHandSize: hook,
      });
      const players = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
      onStart(createGame({ players, config, seed: randomSeed() }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const expanded = count >= 7;
  const cfg = useMemo(() => {
    try {
      return createConfig({ playerCount: count, ...(count === 12 ? { preset } : {}) });
    } catch {
      return null;
    }
  }, [count, preset]);

  return (
    <main className="setup">
      <h1>Wizard Online <span className="tag">engine demo</span></h1>
      <p className="muted">Pass-and-play on one screen. Shows the hand of whoever is acting.</p>
      <label>
        Players
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: 10 }, (_, i) => i + 3).map((n) => (
            <option key={n} value={n}>
              {n} {n >= 7 ? '(expanded, experimental)' : ''}
            </option>
          ))}
        </select>
      </label>
      {count === 12 && (
        <label>
          12-player deck preset
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="balanced">Balanced: 4×27 + 6 Wizards + 6 Jesters</option>
            <option value="proportional">Proportional: 4×26 + 8 + 8</option>
            <option value="conservative">Conservative: 4×28 + 4 + 4</option>
          </select>
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={hook} onChange={(e) => setHook(e.target.checked)} />
        House rule: total bids may not equal the hand size
      </label>
      {cfg && (
        <p className="muted">
          {cfg.deckSize}-card deck (ranks 1–{cfg.deck.maxRank}, {cfg.deck.wizards} Wizards, {cfg.deck.jesters} Jesters)
          · {cfg.rounds} rounds{expanded ? ' · final round has no trump' : ''}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      <button className="primary" onClick={start}>Start game</button>
    </main>
  );
}

function Table({ game, setGame }: { game: GameState; setGame: (g: GameState | null) => void }) {
  const [error, setError] = useState<string | null>(null);
  const actor = currentPlayerId(game);
  const view = getPlayerView(game, actor);
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.name ?? id;

  const act = (action: Action) => {
    const r = applyAction(game, action);
    if (r.ok) {
      setError(null);
      setGame(r.state);
    } else setError(r.error.message);
  };

  const prompt =
    view.phase === 'chooseTrump' ? `${nameOf(actor!)}: a Wizard was turned up — choose trump`
    : view.phase === 'bidding' ? `${nameOf(actor!)}: how many tricks will you win?`
    : view.phase === 'playing' ? `${nameOf(actor!)}: play a card`
    : view.phase === 'roundOver' ? `Round ${view.round} complete`
    : 'Game over';

  return (
    <main className="table">
      <header className="bar">
        <strong>Round {view.round} / {view.config.rounds}</strong>
        <span className="trump">
          Trump: {view.trump.card ? <CardFace card={view.trump.card} small /> : null}
          <b>{view.trump.suit ? `${SUIT_SYMBOL[view.trump.suit]} ${view.trump.suit}` : 'none'}</b>
        </span>
        <button onClick={() => setGame(null)}>New game</button>
      </header>

      <section className="players" aria-label="Players">
        {view.players.map((p) => (
          <div key={p.id} className={`player ${p.id === actor ? 'active' : ''}`}>
            <div className="pname">{p.name}{p.isDealer && <span className="badge" title="Dealer">D</span>}</div>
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
          {(view.currentTrick.length ? view.currentTrick : view.phase !== 'playing' ? (view.lastTrick?.cards ?? []) : []).map(
            (pc) => (
              <figure key={pc.card.id}>
                <CardFace card={pc.card} />
                <figcaption>{nameOf(pc.playerId)}</figcaption>
              </figure>
            ),
          )}
        </div>
      </section>

      <section className="prompt" aria-live="polite">
        <h2>{prompt}</h2>
        {error && <p className="error">{error}</p>}

        {view.phase === 'chooseTrump' && (
          <div className="row">
            {SUITS.map((s) => (
              <button key={s} onClick={() => act({ type: 'chooseTrump', playerId: actor!, suit: s })}>
                {SUIT_SYMBOL[s]} {s}
              </button>
            ))}
          </div>
        )}

        {view.phase === 'bidding' && (
          <div className="row">
            {Array.from({ length: view.round + 1 }, (_, b) => (
              <button key={b} onClick={() => act({ type: 'bid', playerId: actor!, bid: b })}>{b}</button>
            ))}
          </div>
        )}

        {(view.phase === 'roundOver' || view.phase === 'gameOver') && (
          <RoundSummary game={game} onNext={() => act({ type: 'startNextRound' })} />
        )}
      </section>

      {actor && (view.phase === 'playing' || view.phase === 'bidding' || view.phase === 'chooseTrump') && (
        <section className="hand" aria-label={`${nameOf(actor)}'s hand`}>
          {sortHand(view.hand).map((c) => {
            const legal = view.legalCardIds.includes(c.id);
            return (
              <button
                key={c.id}
                className={`cardbtn ${view.phase === 'playing' && !legal ? 'illegal' : ''}`}
                disabled={view.phase !== 'playing' || !legal}
                onClick={() => act({ type: 'play', playerId: actor, cardId: c.id })}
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

function RoundSummary({ game, onNext }: { game: GameState; onNext: () => void }) {
  const last = game.history.at(-1);
  if (!last) return null;
  const ranking = [...game.players].sort((a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0));
  return (
    <div>
      <table className="summary">
        <thead><tr><th>Player</th><th>Bid</th><th>Won</th><th>Δ</th><th>Total</th></tr></thead>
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
      {game.phase === 'roundOver'
        ? <button className="primary" onClick={onNext}>Deal round {game.round + 1}</button>
        : <p><strong>{ranking[0]?.name} wins!</strong></p>}
    </div>
  );
}

function CardFace({ card, small }: { card: Card; small?: boolean }) {
  const cls = `card ${small ? 'small' : ''} ${card.kind === 'number' ? card.suit : card.kind}`;
  if (card.kind === 'wizard') return <span className={cls}><b>W</b><i>Wizard</i></span>;
  if (card.kind === 'jester') return <span className={cls}><b>J</b><i>Jester</i></span>;
  return <span className={cls}><b>{card.rank}</b><i>{SUIT_SYMBOL[card.suit]}</i></span>;
}
