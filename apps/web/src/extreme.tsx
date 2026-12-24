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
  MAGICIAN_START,
  MAGICIAN_START_LOW,
  createExtremeGame,
  extremeCurrentPlayer,
  getExtremeView,
  sortHand,
  viewSealSources,
  trickWinnerIndex,
} from '@wizard/game-engine';
import type { ExtremeAction, ExtremeBotMove, ExtremeState, ExtremeView, SealSet } from '@wizard/game-engine';
import { BOT_DELAY, MAX_NAME_LENGTH } from '@wizard/shared-types';
import { DealerCoin, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { PixelCard, cardName } from './art/PixelCard.tsx';
import { loadName } from './connection.ts';
import { CoachWords, END_HOLD_MS, coachClass, coachShows, holdFor, phoneHandBoost, usingKeyboard } from './table.tsx';
import type { Coach } from './table.tsx';
import { play } from './fx/audio.ts';
import { GameMenu } from './menu.tsx';
import { TurnWheel } from './turnwheel.tsx';
import { TableScene } from './tablescene.tsx';
import { atTable, BotBadge, TableOverlay, TopBar, TrickCards, TrumpChip, seatSpots, seatVars, useActiveChipInView, useCompactLayout, useGameScreen, useTurnTitle, useBarOverflow, useSeating, useShortScreen } from './shell.tsx';
import type { MenuOptions } from './menu.tsx';
import type { RuleTip } from './ruletips.tsx';

const EXTREME_TIP: RuleTip = { title: 'Wizard Extreme', points: ['Predict the tricks you will win by colour, with seals.', 'Every trick you win hands back one seal of its colour. No fitting seal: you take a black one.', 'At the end of the round every colour seal you still have costs 2 points, black 3, white 4. The fewest points win.', 'Crimson is always trump.'] };

const YOU = 'you';
const BOT_NAMES = ['Gnome Gus', 'Witch Wanda', 'Sir Kay', 'Necro Nell'];

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

type ExtremeSolo = { game: ExtremeState; setup: { players: ExtremeState['players']; config: ExtremeState['config'] } };

export function ExtremeMode({ onExit, onBack, onRules }: { onExit: () => void; onBack: () => void; onRules: (page?: 'base' | 'options') => void }) {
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
    return atTable();
  }, []);

  const start = (setup: ExtremeSolo['setup']) => {
    setError(null);
    setSolo({ setup, game: createExtremeGame({ ...setup, seed: randomSeed() }) });
  };
  if (!solo || !game) return <ExtremeSetup onStart={start} onBack={onBack} onRules={onRules} />;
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
        onRules: () => onRules('options'),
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

function ExtremeSetup({ onStart, onBack, onRules }: { onStart: (setup: ExtremeSolo['setup']) => void; onBack: () => void; onRules: (page?: 'base' | 'options') => void }) {
  const [name, setName] = useState(() => loadName() || 'You');
  const [bots, setBots] = useState(3);
  const [magician5, setMagician5] = useState(false);
  const start = () => {
    const me = { id: YOU, name: name.trim().slice(0, MAX_NAME_LENGTH) || 'You' };
    const others = BOT_NAMES.slice(0, bots).map((n, i) => ({ id: `bot${i + 1}`, name: n }));
    const seats = [...others];
    seats.splice(Math.floor(Math.random() * (bots + 1)), 0, me);
    onStart({ players: seats, config: createExtremeConfig(bots + 1, magician5 ? MAGICIAN_START_LOW : MAGICIAN_START) });
  };
  const cfg = createExtremeConfig(bots + 1);
  return (
    <div className="setup">
      <h1>Wizard Extreme <span className="tag">solo</span></h1>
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
          <span className="rule-desc">{magician5 ? 'Easier: the black magician scores 5 minus the black seals the others took.' : 'Standard: 7 minus the black seals the others took.'}</span>
        </span>
      </label>
      <p className="muted">
        {bots + 1} players: five colours of 1–{cfg.maxRank} ({SUIT_NAME[EXTREME_TRUMP]} is always trump), 15 cards each · {cfg.rounds} rounds
      </p>
      <div className="row">
        <button className="primary" onClick={start}>Start: you vs {bots} bots</button>
        <button className="rules-btn" onClick={() => onRules('options')}>How to play</button>
        <button onClick={onBack}>Back</button>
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
      {kind !== 'white' && kind !== 'black-seal' && <SuitIcon suit={kind as Parameters<typeof SuitIcon>[0]['suit']} size={14} />}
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

export function ExtremeTable({ view, onAction, error, menu, roundOverExtra, gameOverExtra, seatTags, turnTitle, coach, disabled }: {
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
  /** Online: say "Your turn" in the tab title while the tab is in the background. */
  turnTitle?: boolean;
  /** The tutorial: the Jester speaks in the action bar, instead of the usual prompt (see table.tsx). */
  coach?: Coach;
  disabled?: boolean;
}) {
  useGameScreen();
  const me = view.you;
  const nameOf = (id: string | null) => (id === me ? 'You' : view.players.find((p) => p.id === id)?.name ?? '');
  const myTurn = me !== null && view.currentPlayer === me && !disabled;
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
  const ended = view.phase === 'roundOver' || view.phase === 'gameOver';
  // Lessons: the round's last trick stays until its last character is back in the card; then the results lie over it.
  const [lastTrickDone, setLastTrickDone] = useState(ended);
  useEffect(() => {
    if (!ended) return setLastTrickDone(false);
    const t = setTimeout(() => setLastTrickDone(true), view.lastTrick ? holdFor(view.lastTrick, END_HOLD_MS) : 0);
    return () => clearTimeout(t);
  }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps
  const roundOver = ended && (!coach || lastTrickDone);
  /** The tutorial: the move he points at, one button at a time. */
  const goal = coach?.point;
  const off = goal && 'seals' in goal ? EXTREME_COLOURS.find((c) => (want[c] ?? 0) !== (goal.seals[c] ?? 0)) : undefined;
  const less = off && goal && 'seals' in goal && (want[off] ?? 0) > (goal.seals[off] ?? 0);

  let prompt = '';
  if (view.phase === 'gameOver') prompt = `Game over: ${view.winners.map(nameOf).join(' and ')} ${view.winners.length > 1 || view.winners[0] === me ? 'win' : 'wins'}`;
  else if (view.phase === 'roundOver') prompt = `Round ${view.round} complete`;
  else if (!myTurn) prompt = `Waiting for ${nameOf(view.currentPlayer)} to ${view.phase === 'predict' ? 'predict' : view.phase === 'returnSeal' ? 'give back a seal' : 'play'}…`;
  else if (view.phase === 'predict') prompt = 'Your turn: which tricks will you win?';
  else if (view.phase === 'returnSeal') prompt = 'You won the trick: which seal do you give back?';
  else prompt = 'Your turn: play a card';

  const trickCards = view.currentTrick.length ? view.currentTrick : (view.lastTrick?.cards ?? []);
  const trickWinner = !view.currentTrick.length ? (view.lastTrick?.winner ?? null) : null;
  const n = view.players.length;
  const spots = seatSpots(view.players.map((p) => p.id), me);
  const seatsRef = useRef<HTMLElement>(null);
  const turnPhase = !ended;
  useActiveChipInView(seatsRef, Array.isArray(coach?.look) ? coach.look[0]! : turnPhase ? view.currentPlayer : null);
  const hand = sortHand(view.hand);
  const compact = useCompactLayout();
  useTurnTitle(myTurn && turnPhase, !!turnTitle);
  const arenaRef = useRef<HTMLElement>(null);
  const short = useShortScreen();
  const apart = short || !!coach || (roundOver && !!error); // see table.tsx
  const seating = useSeating(arenaRef, spots, compact, apart, { w: 190, h: 64, phone: 86 });
  const barRef = useRef<HTMLElement>(null);
  useBarOverflow(barRef);
  // With fewer cards than 15 (lessons) they can be bigger on phones.
  const [dealt] = useState(hand.length);
  const boost = compact && coach ? phoneHandBoost(dealt) : 1;
  const wheel = turnPhase && !coach ? <TurnWheel players={view.players} actor={view.currentPlayer} you={me} wait={false} /> : null;
  return (
    <div className={`table game extreme ${n > 6 ? 'many-players' : ''} ${apart ? 'apart' : ''} ${view.phase === 'predict' ? 'no-trick' : ''} ${coachClass(coach, roundOver)}`} ref={root}
      style={{ ...seating.vars, ...(boost !== 1 ? { '--hand-boost': boost } : {}) } as CSSProperties}>
      <TopBar
        round={view.round}
        rounds={view.config.rounds}
        {...(coach ? { title: coach.label } : {})}
        badges={[{ label: 'Wizard Extreme', tips: [EXTREME_TIP] }]}
        menu={<GameMenu options={menu} scoreboard={view.history.length ? <ExtremeSheet view={view} /> : null} />}
      >
        <TrumpChip suit={EXTREME_TRUMP} card={null} why="Always trump in Wizard Extreme" roundKey={view.round} />
      </TopBar>

      <TableScene table={seating.table} arena={arenaRef} />
      <section className={`arena ${seating.places ? 'ring' : 'strip'}`} ref={arenaRef} data-table={seating.table ? Object.values(seating.table).map(Math.round).join(' ') : undefined}>
        <section className="shields seats xseats" aria-label="Players" ref={seatsRef}>
          {view.players.map((p) => (
            <div key={p.id} data-seat={p.id} style={seatVars(spots.get(p.id), n, seating.places?.get(p.id))}
              className={`seat xseat ${turnPhase && p.id === view.currentPlayer ? 'active' : ''} ${p.id === me ? 'me' : ''} ${coachShows(coach, p.id) ? 'pointed' : ''}`}>
              <span className="turn-flag">{turnPhase && p.id === view.currentPlayer ? (p.id === me ? 'YOUR TURN' : 'TURN') : ''}</span>
              <span className="xname" title={p.name}>
                <span className="seat-name-text">{p.id === me ? 'You' : p.name}</span>
                {p.isDealer && <DealerCoin />}
                {seatTags?.[p.id] && <BotBadge tag={seatTags[p.id]!} />}
              </span>
              <span className="xpen" title="Penalty points (fewest win)">{p.penalty} pts</span>
              <span className="xseat-seals">
                {view.magician === p.id ? <span className="xmagician">Black magician</span> : <Seals seals={p.seals} />}
                <span className="muted xwon">{view.phase === 'predict' && !p.predicted ? 'predicting…' : `won ${p.tricksWon}`}</span>
              </span>
            </div>
          ))}
        </section>

        <section className="trick" aria-label="Trick">
          {trickCards.length > 0 && (
            <TrickCards cards={trickCards} places={seating.cards} you={me} winner={trickWinner} leading={trickCards[trickWinnerIndex(trickCards, 'hearts')]?.playerId ?? null} sweeping={false} nameOf={nameOf} />
          )}
        </section>
      </section>
      {roundOver && last && (
        <TableOverlay label={view.phase === 'gameOver' ? 'Game over' : `Round ${view.round} results`} whole={!error && !coach}>
          <h2 className="ribbon" key={`${view.round}-${view.phase}`}>
            {view.phase === 'gameOver' ? 'Game over' : prompt}
            <span className="ribbon-sub">{view.phase === 'gameOver' ? prompt.replace(/^Game over: /, '') : 'Penalty points are in'}</span>
          </h2>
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
        </TableOverlay>
      )}

      <section className={`prompt actionbar ${myTurn && !roundOver ? 'your-move' : ''} ${roundOver && !error && !coach ? 'idle' : ''} ${coach ? 'coached' : ''}`} aria-live="polite" ref={barRef}>
        {wheel && <div className="wheel-slot" aria-hidden="true">{wheel}</div>}
        <div className="action-main">
          {coach ? <CoachWords key={coach.id} coach={coach} /> : !roundOver && <h2>{prompt}</h2>}
          {error && <p className="error">{error}</p>}
          {!roundOver && (
            <p className="xpool" aria-label="Seal pool">
              <span className="muted">Pool:</span>
              {EXTREME_COLOURS.map((c) => <Seal key={c} kind={c} n={view.pool[c] ?? 0} />)}
              <span className="muted">· black seals left: {view.blackLeft}</span>
            </p>
          )}

          {myTurn && view.phase === 'predict' && (
            <div className="xpredict" role="group" aria-label="Your prediction">
              <div className="xpick">
                {EXTREME_COLOURS.map((c) => (
                  <span key={c} className="xpick-unit" style={suitVars(c)}>
                    <span className="xpick-name"><Seal kind={c} n={1} /> <b className="suit-word">{SUIT_NAME[c]}</b></span>
                    <span className="xpick-ctl">
                      <button className={`sb-btn ${off === c && less ? 'pointed' : ''}`} aria-label={`One ${SUIT_NAME[c]} seal fewer`} disabled={!want[c]} onClick={() => setWant({ ...want, [c]: (want[c] ?? 0) - 1 })}>−</button>
                      <b className="xcount">{want[c] ?? 0}</b>
                      <button className={`sb-btn ${off === c && !less ? 'pointed' : ''}`} aria-label={`One ${SUIT_NAME[c]} seal more`} disabled={!canAdd(c)} onClick={() => setWant({ ...want, [c]: (want[c] ?? 0) + 1 })}>+</button>
                    </span>
                  </span>
                ))}
              </div>
              <div className="row center">
                <button className={`primary ${goal && 'seals' in goal && !off ? 'pointed' : ''}`} disabled={!possible} onClick={() => send({ type: 'predict', seals: want })}>
                  {total ? `Take ${total} seal${total > 1 ? 's' : ''}` : 'Take no seals (0 tricks)'}
                </button>
                {!view.magician && <button onClick={() => send({ type: 'takeMagician' })}>Be the black magician</button>}
              </div>
            </div>
          )}

          {myTurn && view.phase === 'returnSeal' && (
            <div className="row center">
              {view.returnOptions.map((o) => (
                <button key={o} className={`sb-btn ${goal && 'giveBack' in goal && goal.giveBack === o ? 'pointed' : ''}`} onClick={() => send({ type: 'returnSeal', seal: o })}>
                  {o === 'white' ? 'White seal' : `${SUIT_NAME[o as keyof typeof SUIT_NAME]} seal`}
                </button>
              ))}
            </div>
          )}
        </div>
        {myTurn && view.phase === 'predict' && !coach && (
          <aside className="action-aside muted small">
            <p>One seal per trick you expect to win, in that trick's colour. No seals = you expect none.</p>
            <p>
              When a colour's pool is empty, the seal is taken from another player, who gets a white seal instead. The black
              magician takes no seals and scores {view.config.magicianStart} minus the black seals the others take.
            </p>
          </aside>
        )}
      </section>

      <section className={`hand dock ${myTurn && view.phase === 'playing' ? 'your-turn' : ''}`} style={{ '--n': Math.max(1, hand.length) } as CSSProperties} aria-label="Your hand">
        {hand.map((c) => {
          const legal = myTurn && view.phase === 'playing' && view.legalCardIds.includes(c.id);
          return (
            <button key={c.id} className={`cardbtn ${legal ? 'legal' : ''} ${myTurn && view.phase === 'playing' && !legal ? 'illegal' : ''} ${goal && 'play' in goal && goal.play === c.id ? 'pointed' : ''}`}
              disabled={!legal} aria-label={cardName(c)} onClick={() => send({ type: 'play', cardId: c.id })}>
              <PixelCard card={c} />
            </button>
          );
        })}
      </section>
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
