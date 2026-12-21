// Wizard Extreme (EX1): the seal-collecting spin-off, solo against bots in the browser and in online
// rooms (D-044, D-045). `ExtremeTable` only needs a view, so both use it.
// Predict the tricks you'll win and their colours by taking seals; each trick you win lets you give
// one back; seals left at the end of a round cost penalty points. Fewest points wins.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  EXTREME_COLOURS,
  EXTREME_TRUMP,
  applyExtremeAction,
  chooseExtremeBotMove,
  createExtremeConfig,
  createExtremeGame,
  extremeCurrentPlayer,
  getExtremeView,
  sortHand,
  viewSealSources,
} from '@wizard/game-engine';
import type { ExtremeAction, ExtremeBotMove, ExtremeState, ExtremeView, SealSet } from '@wizard/game-engine';
import { BOT_DELAY, MAX_NAME_LENGTH } from '@wizard/shared-types';
import { SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { PixelCard, cardName } from './art/PixelCard.tsx';
import { loadName } from './connection.ts';
import { usingKeyboard } from './table.tsx';
import { play, setMusicScene } from './fx/audio.ts';
import { GameMenu } from './menu.tsx';
import { TurnWheel } from './turnwheel.tsx';
import type { MenuOptions } from './menu.tsx';

const YOU = 'you';
const BOT_NAMES = ['Gnome Gus', 'Witch Wanda', 'Sir Kay', 'Necro Nell'];

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

type ExtremeSolo = { game: ExtremeState; setup: { players: ExtremeState['players']; config: ExtremeState['config'] } };

export function ExtremeMode({ onExit, onRules }: { onExit: () => void; onRules: (page?: 'experimental') => void }) {
  const [solo, setSolo] = useState<ExtremeSolo | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The bots wait while the menu is open. */
  const [paused, setPaused] = useState(false);
  const game = solo?.game ?? null;
  const setGame = (f: (g: ExtremeState) => ExtremeState) => setSolo((s) => (s ? { ...s, game: f(s.game) } : s));

  // Bots move after a readable pause, like in the other modes.
  const actor = game ? extremeCurrentPlayer(game) : null;
  const key = game ? `${game.round}|${game.phase}|${actor}|${game.currentTrick.length}|${game.players.map((p) => game.tricksWon[p.id]).join(',')}` : '';
  useEffect(() => {
    if (!game || !actor || actor === YOU || paused) return;
    const delay = game.phase === 'predict' ? BOT_DELAY.bid : game.phase === 'returnSeal' ? BOT_DELAY.bid : game.currentTrick.length === 0 && game.lastTrick ? BOT_DELAY.play + BOT_DELAY.afterTrick : BOT_DELAY.play;
    const t = setTimeout(() => {
      setGame((g) => {
        if (extremeCurrentPlayer(g) !== actor) return g;
        const move = chooseExtremeBotMove(getExtremeView(g, actor));
        const r = move && applyExtremeAction(g, { ...move, playerId: actor } as ExtremeAction);
        return r && r.ok ? r.state : g;
      });
    }, delay);
    return () => clearTimeout(t);
  }, [key, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setMusicScene('game');
    return () => setMusicScene('menu');
  }, []);

  const start = (setup: ExtremeSolo['setup']) => {
    setError(null);
    setSolo({ setup, game: createExtremeGame({ ...setup, seed: randomSeed() }) });
  };
  if (!solo || !game) return <ExtremeSetup onStart={start} onExit={onExit} onRules={onRules} />;
  const act = (a: ExtremeAction) => {
    const r = applyExtremeAction(game, a);
    if (r.ok) {
      setError(null);
      setGame(() => r.state);
    } else setError(r.error.message);
  };
  const over = game.phase === 'gameOver';
  return (
    <ExtremeTable
      view={getExtremeView(game, YOU)}
      onAction={(a) => act(a.type === 'startNextRound' ? a : ({ ...a, playerId: YOU } as ExtremeAction))}
      error={error}
      menu={{
        title: 'Wizard Extreme, solo vs bots',
        onNewGame: () => start(solo.setup),
        onRules: () => onRules('experimental'),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: "This game against the bots ends and can't be continued." }),
        onOpenChange: setPaused,
      }}
      roundOverExtra={
        <button className="primary next-round-btn" autoFocus onClick={() => act({ type: 'startNextRound' })}>Next round</button>
      }
      gameOverExtra={
        <div className="row center">
          <button className="primary" onClick={() => start(solo.setup)}>Play again</button>
          <button onClick={() => setSolo(null)}>Change settings</button>
          <button onClick={onExit}>Main menu</button>
        </div>
      }
    />
  );
}

function ExtremeSetup({ onStart, onExit, onRules }: { onStart: (setup: ExtremeSolo['setup']) => void; onExit: () => void; onRules: (page?: 'experimental') => void }) {
  const [name, setName] = useState(() => loadName() || 'You');
  const [bots, setBots] = useState(3);
  const [magician5, setMagician5] = useState(false);
  const start = () => {
    const me = { id: YOU, name: name.trim().slice(0, MAX_NAME_LENGTH) || 'You' };
    const others = BOT_NAMES.slice(0, bots).map((n, i) => ({ id: `bot${i + 1}`, name: n }));
    const seats = [...others];
    seats.splice(Math.floor(Math.random() * (bots + 1)), 0, me);
    onStart({ players: seats, config: createExtremeConfig(bots + 1, magician5 ? 5 : 4) });
  };
  const cfg = createExtremeConfig(bots + 1);
  return (
    <div className="setup">
      <h1>Wizard Extreme <span className="tag">solo, experimental</span></h1>
      <p className="muted">
        Predict how many tricks you'll win <b>and in which colours</b> by taking seals. Every trick you win lets you give
        back one seal of that trick's colour. Seals left at the end of a round cost points; <b>the fewest points win</b>.
      </p>
      <label>
        Your name
        <input value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Opponents
        <select value={bots} onChange={(e) => setBots(Number(e.target.value))}>
          {[2, 3, 4].map((n) => <option key={n} value={n}>{n} bots ({n + 1} players)</option>)}
        </select>
      </label>
      <label className={`rule-toggle ${magician5 ? 'on' : ''}`}>
        <input type="checkbox" checked={magician5} onChange={(e) => setMagician5(e.target.checked)} />
        <span className="rule-text">
          <b>Black magician starts at 5</b>
          <span className="rule-desc">{magician5 ? 'Variant: the black magician scores 5 minus the black seals the others took.' : 'Standard: 4 minus the black seals the others took.'}</span>
        </span>
      </label>
      <p className="muted">
        {bots + 1} players: five colours of 1–{cfg.maxRank} ({SUIT_NAME[EXTREME_TRUMP]} is always trump), 15 cards each · {cfg.rounds} rounds
      </p>
      <div className="row">
        <button className="primary" onClick={start}>Start: you vs {bots} bots</button>
        <button className="rules-btn" onClick={() => onRules('experimental')}>How to play</button>
        <button onClick={onExit}>Back</button>
      </div>
    </div>
  );
}

/** One seal: a coloured disc, a white joker or a black penalty seal, with a count. */
export function Seal({ kind, n }: { kind: string; n: number }) {
  const label = kind === 'white' ? 'white seal' : kind === 'black-seal' ? 'black seal' : `${SUIT_NAME[kind as keyof typeof SUIT_NAME]} seal`;
  return (
    <span className={`xseal ${kind === 'white' ? 'white' : kind === 'black-seal' ? 'penalty' : ''}`}
      style={kind !== 'white' && kind !== 'black-seal' ? suitVars(kind as Parameters<typeof suitVars>[0]) : undefined}
      role="img" aria-label={`${n} ${label}${n === 1 ? '' : 's'}`} title={label}>
      {kind !== 'white' && kind !== 'black-seal' && <SuitIcon suit={kind as Parameters<typeof SuitIcon>[0]['suit']} size={12} />}
      {n > 1 && <b>{n}</b>}
    </span>
  );
}
function Seals({ seals }: { seals: SealSet }) {
  const items = [
    ...EXTREME_COLOURS.filter((c) => (seals.colours[c] ?? 0) > 0).map((c) => <Seal key={c} kind={c} n={seals.colours[c]!} />),
    ...(seals.white ? [<Seal key="w" kind="white" n={seals.white} />] : []),
    ...(seals.black ? [<Seal key="b" kind="black-seal" n={seals.black} />] : []),
  ];
  return <span className="xseals">{items.length ? items : <span className="muted">no seals</span>}</span>;
}

export function ExtremeTable({ view, onAction, error, menu, roundOverExtra, gameOverExtra, seatTags }: {
  view: ExtremeView;
  onAction: (a: ExtremeBotMove | { type: 'startNextRound' }) => void;
  error: string | null;
  /** What the Menu button offers (Resume, New game, Scoreboard, Sound, Main menu…). */
  menu: MenuOptions;
  /** Shown under the round summary: "Next round" (solo) or the countdown (online). */
  roundOverExtra?: ReactNode;
  gameOverExtra?: ReactNode;
  /** Small label per seat, e.g. "BOT" or "BOT PLAYING". */
  seatTags?: Record<string, string>;
}) {
  const me = view.you;
  const nameOf = (id: string | null) => (id === me ? 'You' : view.players.find((p) => p.id === id)?.name ?? '');
  const myTurn = me !== null && view.currentPlayer === me;
  const [want, setWant] = useState<Record<string, number>>({});
  useEffect(() => setWant({}), [view.round]);
  const total = Object.values(want).reduce((a, b) => a + b, 0);
  const possible = viewSealSources(view, want) !== null;
  const canAdd = (c: string) => total < 15 && viewSealSources(view, { ...want, [c]: (want[c] ?? 0) + 1 }) !== null;
  const send = (a: ExtremeBotMove) => {
    play('select');
    onAction(a);
  };
  const last = view.history.at(-1);
  // Keyboard play (D02): on your turn, focus goes to your first possible move whenever it is lost.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!usingKeyboard() || !myTurn) return;
    const active = document.activeElement;
    if (active && active !== document.body && !(active as HTMLButtonElement).disabled) return;
    // By phase: the "Take" button while predicting (Shift+Tab reaches the +/− seal buttons), the first
    // seal to give back, or the first card you may play.
    const target = view.phase === 'predict' ? '.xpredict .row button:enabled' : view.phase === 'returnSeal' ? '.prompt .sb-btn:enabled' : '.hand .cardbtn.legal:enabled';
    root.current?.querySelector<HTMLButtonElement>(target)?.focus();
  });
  const roundOver = view.phase === 'roundOver' || view.phase === 'gameOver';

  let prompt = '';
  if (view.phase === 'gameOver') prompt = `Game over: ${view.winners.map(nameOf).join(' and ')} ${view.winners.length > 1 || view.winners[0] === me ? 'win' : 'wins'}`;
  else if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (!myTurn) prompt = `Waiting for ${nameOf(view.currentPlayer)} to ${view.phase === 'predict' ? 'predict' : view.phase === 'returnSeal' ? 'give back a seal' : 'play'}…`;
  else if (view.phase === 'predict') prompt = 'Your turn: which tricks will you win?';
  else if (view.phase === 'returnSeal') prompt = 'You won the trick: which seal do you give back?';
  else prompt = 'Your turn: play a card';

  const trickCards = view.currentTrick.length ? view.currentTrick : (view.lastTrick?.cards ?? []);
  return (
    <div className="table extreme" ref={root}>
      <header className="bar">
        <span className="round">Round {view.round} / {view.config.rounds}</span>
        <span className="mod-badge">Wizard Extreme</span>
        <div className="bar-extra">
          <GameMenu options={menu} scoreboard={view.history.length ? <ExtremeSheet view={view} /> : null} />
        </div>
      </header>

      <section className="xseats" aria-label="Players">
        {view.players.map((p) => (
          <div key={p.id} className={`xseat ${p.id === view.currentPlayer ? 'active' : ''}`}>
            <span className="xname">
              {p.id === me ? 'You' : p.name}
              {p.isDealer && <span className="dealer" title="Dealer">D</span>}
            </span>
            {seatTags?.[p.id] && <span className="seat-tag">{seatTags[p.id]}</span>}
            <span className="xpen" title="Penalty points (fewest win)">{p.penalty} pts</span>
            {view.magician === p.id ? <span className="xmagician">Black magician</span> : <Seals seals={p.seals} />}
            <span className="muted xwon">{view.phase === 'predict' && !p.predicted ? 'predicting…' : `won ${p.tricksWon}`}</span>
          </div>
        ))}
      </section>

      <section className="xpool" aria-label="Seal pool">
        <span className="muted">Pool:</span>
        {EXTREME_COLOURS.map((c) => <Seal key={c} kind={c} n={view.pool[c] ?? 0} />)}
        <span className="muted">· black seals left: {view.blackLeft}</span>
        <span className="muted">· trump: <b style={suitVars(EXTREME_TRUMP)} className="suit-word">{SUIT_NAME[EXTREME_TRUMP]}</b></span>
      </section>

      <section className="trick" aria-label="Trick">
        {trickCards.length > 0 && (
          <div className="trick-cards">
            {trickCards.map((pc) => (
              <figure key={pc.card.id} className={!view.currentTrick.length && view.lastTrick?.winner === pc.playerId ? 'won' : ''}>
                <span className="cardwrap"><PixelCard card={pc.card} /></span>
                <figcaption>{nameOf(pc.playerId)}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      <section className="prompt" aria-live="polite">
        <TurnWheel players={view.players} actor={roundOver ? null : view.currentPlayer} you={me} wait={false} />
        <h2>{prompt}</h2>
        {error && <p className="error">{error}</p>}

        {myTurn && view.phase === 'predict' && (
          <div className="xpredict" role="group" aria-label="Your prediction">
            <p className="muted">One seal per trick you expect to win, in that trick's colour. No seals = you expect none.</p>
            <div className="xpick">
              {EXTREME_COLOURS.map((c) => (
                <span key={c} className="xpick-row" style={suitVars(c)}>
                  <Seal kind={c} n={1} /> <b className="suit-word">{SUIT_NAME[c]}</b>
                  <button className="sb-btn" aria-label={`One ${SUIT_NAME[c]} seal fewer`} disabled={!want[c]} onClick={() => setWant({ ...want, [c]: (want[c] ?? 0) - 1 })}>−</button>
                  <b className="xcount">{want[c] ?? 0}</b>
                  <button className="sb-btn" aria-label={`One ${SUIT_NAME[c]} seal more`} disabled={!canAdd(c)} onClick={() => setWant({ ...want, [c]: (want[c] ?? 0) + 1 })}>+</button>
                </span>
              ))}
            </div>
            <div className="row center">
              <button className="primary" disabled={!possible} onClick={() => send({ type: 'predict', seals: want })}>
                {total ? `Take ${total} seal${total > 1 ? 's' : ''}` : 'Take no seals (0 tricks)'}
              </button>
              {!view.magician && <button onClick={() => send({ type: 'takeMagician' })}>Be the black magician</button>}
            </div>
            <p className="muted small">
              When a colour's pool is empty, the seal is taken from another player, who gets a white seal instead. The black
              magician takes no seals and scores {view.config.magicianStart} minus the black seals the others take.
            </p>
          </div>
        )}

        {myTurn && view.phase === 'returnSeal' && (
          <div className="row center">
            {view.returnOptions.map((o) => (
              <button key={o} className="sb-btn" onClick={() => send({ type: 'returnSeal', seal: o })}>
                {o === 'white' ? 'White seal' : `${SUIT_NAME[o as keyof typeof SUIT_NAME]} seal`}
              </button>
            ))}
          </div>
        )}

        {roundOver && last && (
          <div className="summary-wrap">
            <table className="summary">
              <thead><tr><th>Player</th><th>Took</th><th>Won</th><th>Left</th><th>Points</th><th>Total</th></tr></thead>
              <tbody>
                {view.players.map((p, i) => (
                  <tr key={p.id} style={{ '--i': i } as CSSProperties}>
                    <td>{p.id === me ? 'You' : p.name}</td>
                    <td>{last.magician === p.id ? 'Magician' : <Seals seals={last.predicted[p.id]!} />}</td>
                    <td>{last.tricksWon[p.id]}</td>
                    <td>{last.magician === p.id ? '–' : <Seals seals={last.left[p.id]!} />}</td>
                    <td className={last.penalty[p.id] ? 'neg' : 'pos'}>{last.penalty[p.id]}</td>
                    <td>{last.totals[p.id]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {view.phase === 'roundOver' ? roundOverExtra : gameOverExtra}
          </div>
        )}
      </section>

      {view.hand.length > 0 && (
        <section className={`hand ${view.hand.length > 7 ? 'many' : ''}`} aria-label="Your hand">
          {sortHand(view.hand).map((c) => {
            const legal = myTurn && view.phase === 'playing' && view.legalCardIds.includes(c.id);
            return (
              <button key={c.id} className={`cardbtn ${legal ? 'legal' : ''} ${myTurn && view.phase === 'playing' && !legal ? 'illegal' : ''}`}
                disabled={!legal} aria-label={cardName(c)} onClick={() => send({ type: 'play', cardId: c.id })}>
                <PixelCard card={c} />
              </button>
            );
          })}
        </section>
      )}
    </div>
  );
}

/** Scoreboard for the menu: every finished round's penalty points and the running totals (fewest win). */
function ExtremeSheet({ view }: { view: ExtremeView }) {
  const lastRound = view.history.at(-1)?.round;
  return (
    <section className="sheet-wrap" id="score-sheet" aria-label="Score sheet">
      <table className="sheet">
        <thead>
          <tr>
            <th scope="col">Round</th>
            {view.players.map((p) => <th key={p.id} scope="col" className={p.id === view.you ? 'me' : undefined}>{p.id === view.you ? 'You' : p.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {view.history.map((r) => (
            <tr key={r.round} className={r.round === lastRound ? 'latest' : undefined}>
              <th scope="row">{r.round}</th>
              {view.players.map((p) => (
                <td key={p.id} className={p.id === view.you ? 'me' : undefined}>
                  <span className="sheet-total">{r.totals[p.id]}</span>
                  <span className="sheet-detail">
                    {r.magician === p.id ? 'magician ' : `won ${r.tricksWon[p.id]} `}
                    <span className={r.penalty[p.id] ? 'neg' : 'pos'}>{r.penalty[p.id] ? `+${r.penalty[p.id]}` : '0'}</span>
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">Each cell: penalty total, then tricks won and the penalty points that round. Fewest points win.</p>
    </section>
  );
}
