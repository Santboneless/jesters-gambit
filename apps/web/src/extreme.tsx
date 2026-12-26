// Sealed Fate (EX1): the game with seals instead of bids, solo against bots in the browser and in online
// rooms (D-044, D-045). `ExtremeTable` only needs a view, so both use it.
// Predict the tricks you'll win and their colours by taking seals; each trick you win lets you give
// one back; seals left at the end of a round cost penalty points. Fewest points wins.
import type { OpenRules } from './howto.tsx';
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
import { BOT_DELAY, DEFAULT_SETTINGS, MAX_NAME_LENGTH } from '@wizard/shared-types';
import { DealerCoin, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { CardBack, PixelCard, cardName } from './art/PixelCard.tsx';
import { loadName } from './connection.ts';
import { GameFacts, SealedOptions } from './settings.tsx';
import { LessonButton, WatchButton } from './watch.tsx';
import { CoachWords, coachClass, coachShows, phoneHandBoost } from './table.tsx';
import { Narrator } from './narrator.tsx';
import { useTableKeys } from './tablekeys.ts';
import { useKeys } from './keys.ts';
import type { Coach } from './table.tsx';
import { usePulse, useTimers } from './art/motion.ts';
import { fromDealer, leanTo, takeFrom, useCloseUp, useDeal } from './feel.ts';
import { play } from './fx/audio.ts';
import { warmUp } from './fx/cardsounds.ts';
import { GameMenu } from './menu.tsx';
import { Sheet } from './scores.tsx';
import { TurnWheel } from './turnwheel.tsx';
import { TableScene } from './tablescene.tsx';
import { dealSounds, roundEndEffects, useCardLanding, useTrickShow } from './trickshow.ts';
import { atTable, BotBadge, TableOverlay, TopBar, TrickCards, TrumpChip, seatSpots, seatVars, useActiveChipInView, useCompactLayout, useGameScreen, useTurnTitle, useBarOverflow, useLowWindow, useSeating, useShortScreen } from './shell.tsx';
import type { MenuOptions } from './menu.tsx';
import type { RuleTip } from './ruletips.tsx';
import { NewAchievements, newsWords, useAchievements } from './achievements.tsx';
import type { GameRecord } from './achievements.tsx';
import { newGameId } from './stats.ts';
import { SoloEmotes } from './soloemotes.tsx';

const EXTREME_TIP: RuleTip = { title: 'Sealed Fate', points: ['Predict the tricks you will win by colour, with seals.', 'Every trick you win hands back one seal of its colour. No fitting seal: you take a black one.', 'At the end of the round every colour seal you still have costs 2 points, black 3, white 4. The fewest points win.', 'No seal of a colour left? You take one from whoever has the most, and they get a white one, which fits any trick.', 'The doomsayer takes none, and gets fewer points the more black seals the others have.', 'Crimson is always trump.'] };

const YOU = 'you';
const BOT_NAMES = ['Gnome Gus', 'Witch Wanda', 'Sir Kay', 'Necro Nell'];

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

type ExtremeSolo = { /** Every game has its own. */ id: string; game: ExtremeState; setup: { players: ExtremeState['players']; config: ExtremeState['config'] } };

export function ExtremeMode({ onExit, onBack, onRules }: { onExit: () => void; onBack: () => void; onRules: OpenRules }) {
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

  const start = (setup: ExtremeSolo['setup']) => {
    setError(null);
    setSolo({ id: newGameId(), setup, game: createExtremeGame({ ...setup, seed: randomSeed() }) });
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
      record={{ id: solo.id, against: 'bots' }}
      menu={{
        title: 'Sealed Fate, solo vs bots',
        onNewGame: () => start(solo.setup),
        onRules: () => onRules('extreme'),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: "This game against the bots ends and can't be continued." }),
        onOpenChange: setPaused,
        beside: { label: 'Emotes', button: <SoloEmotes players={game.players} you={YOU} /> },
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

function ExtremeSetup({ onStart, onBack, onRules }: { onStart: (setup: ExtremeSolo['setup']) => void; onBack: () => void; onRules: OpenRules }) {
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
  useKeys({ Escape: onBack });
  return (
    <div className="setup setup-wide roomy game-setup">
      <header className="setup-head">
        <h1>Sealed Fate</h1>
        <p className="muted">Predict the tricks you will win by their colour, with seals. Every trick you win gives one back, and the fewest points win.</p>
      </header>
      <div className="row"><WatchButton id="extreme">Watch an example</WatchButton><LessonButton id="extreme" of="Sealed Fate">Play the lesson</LessonButton></div>
      <div className="setup-cols">
        <section className="setup-col" aria-labelledby="setup-players">
          <h2 className="col-title" id="setup-players">Players</h2>
          <div className="who">
            <label>
              Your name
              <input value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Opponents
              <select value={bots} onChange={(e) => setBots(Number(e.target.value))}>
                {[2, 3, 4].map((n) => <option key={n} value={n}>{n} bots</option>)}
              </select>
            </label>
          </div>
          <SealedOptions five={magician5} onChange={setMagician5} />
        </section>
        <section className="setup-col" aria-labelledby="setup-game">
          <h2 className="col-title" id="setup-game">The game</h2>
          <GameFacts playerCount={bots + 1} settings={{ ...DEFAULT_SETTINGS, game: 'extreme' }} />
        </section>
      </div>
      <div className="row setup-actions">
        <button className="primary" onClick={start}>Start: you vs {bots} bots</button>
        <button className="rules-btn" onClick={() => onRules('extreme')}>How to play</button>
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

export function ExtremeTable({ view, onAction, error, menu, late, roundOverExtra, gameOverExtra, seatTags, turnTitle, coach, example, disabled, record }: {
  view: ExtremeView;
  onAction: (a: ExtremeBotMove | { type: 'startNextRound' }) => void;
  error: string | null;
  /** What the Menu offers (Resume, New game, Main menu…). */
  menu: MenuOptions;
  /** Shown under the round summary: "Next round" (solo) or the countdown (online). */
  /** See table.tsx. */
  late?: ReactNode;
  roundOverExtra?: ReactNode;
  gameOverExtra?: ReactNode;
  /** Whose game this is, for the achievements (D-131); without it nothing counts. */
  record?: GameRecord | null;
  /** Small label per seat, e.g. "BOT" or "BOT PLAYING". */
  seatTags?: Record<string, string>;
  /** Online: say "Your turn" in the tab title while the tab is in the background. */
  turnTitle?: boolean;
  /** The tutorial: the Jester speaks in the action bar, instead of the usual prompt (see table.tsx). */
  coach?: Coach;
  /** An example plays by itself: these buttons instead of the menu (see table.tsx). */
  example?: ReactNode;
  disabled?: boolean;
}) {
  useGameScreen();
  const news = useAchievements(record, view);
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
  const root = useRef<HTMLDivElement>(null);
  useTableKeys(root, myTurn, !example);
  const later = useTimers();
  const ended = view.phase === 'roundOver' || view.phase === 'gameOver';
  // A finished trick is held and swept to its winner, as at the other table. While its winner chooses a seal it stays: the
  // choice is about these cards.
  const choosing = view.phase === 'returnSeal';
  const show = useTrickShow({
    round: view.round, phase: view.phase, playing: view.phase === 'playing' || choosing, ended, current: view.currentTrick, last: view.lastTrick,
    you: me, waits: choosing || !!coach?.holds, resume: choosing,
  });
  const { cards: trickCards, winner, said } = show;
  /** Nobody can play into a trick that is still shown. */
  const holding = show.mode === 'held' && !choosing;
  const roundOver = ended && !show.endHolding;
  // Not when somebody comes back in the middle of a round.
  const began = useRef({ round: -1, fresh: false });
  if (began.current.round !== view.round) began.current = { round: view.round, fresh: view.phase === 'predict' && view.players.every((p) => !p.predicted) };
  const { fresh } = began.current;
  const dealing = usePulse(view.round, 1600, true) && fresh && view.phase === 'predict';
  const backRef = useRef<HTMLSpanElement>(null);
  const handRef = useRef<HTMLElement>(null);

  // ---- sounds and effects, as at the other table (D-015) ----
  useEffect(() => {
    warmUp();
    return atTable();
  }, []);
  useCardLanding(trickCards, root);
  const deal = { order: fromDealer(view.players), you: me };
  useDeal({ on: dealing, round: view.round, table: root, back: backRef, ...deal });
  useCloseUp(handRef, `${view.round} ${view.hand.map((c) => c.id).join()}`);
  useEffect(() => {
    if (fresh) dealSounds(view.round, { ...deal, cards: view.hand.length });
  }, [view.round]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ended || !last) return;
    // Points are bad here, and hardly anybody gets none: whoever has the fewest of this round has done well.
    const fewest = Math.min(...Object.values(last.penalty));
    const good = (id: string | null) => id === null || last.penalty[id] === fewest;
    roundEndEffects({
      table: root, heldMs: show.endHoldMs.current, good: good(me), later, spots: ['.xpen'],
      jingle: view.phase === 'gameOver' ? 'game-over' : good(me) ? 'round-good' : 'round-bad',
      seats: view.players.map(({ id }) => ({ id, good: good(id), chip: good(id) })),
    });
  }, [ended, view.phase, last?.round]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (myTurn) play('turn');
  }, [myTurn, view.phase]);
  useEffect(() => {
    if (error) play('error');
  }, [error]);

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
  const low = useLowWindow();
  const apart = short || (!!coach && !low) || (roundOver && !!error); // see table.tsx
  const seating = useSeating(arenaRef, spots, compact, apart, low && (coach ? 'talk' : 'play'), { w: 190, h: 64, phone: 86, high: true });
  const barRef = useRef<HTMLElement>(null);
  useBarOverflow(barRef);
  // Phones: 15 cards lie in two rows, so that all of them are in sight and wide enough for a finger. How many were dealt
  // decides it for the whole round (D-085), also after a reload in the middle of one. Lessons have fewer, bigger cards.
  const dealt = hand.length + view.players.reduce((a, p) => a + p.tricksWon, 0) + (view.currentTrick.some((c) => c.playerId === me) ? 1 : 0);
  const twoRows = compact && !short && dealt > 8;
  const perRow = twoRows && hand.length > 5 ? Math.ceil(hand.length / 2) : hand.length;
  const boost = !compact ? 1 : twoRows ? (window.innerHeight >= 720 ? 1.2 : 1) : phoneHandBoost(dealt);
  const wheel = turnPhase && !coach ? <TurnWheel players={view.players} actor={view.currentPlayer} you={me} wait={dealing || holding} /> : null;
  return (
    <div className={`table game extreme ${n > 6 ? 'many-players' : ''} ${apart ? 'apart' : ''} ${seating.slim ? 'slim' : ''} ${view.phase === 'predict' ? 'no-trick' : ''} ${twoRows ? 'two-rows' : ''} ${seating.wheelAway ? 'wheel-away' : ''} ${coachClass(coach, roundOver)}`} ref={root}
      style={{ ...seating.vars, ...(boost !== 1 ? { '--hand-boost': boost } : {}) } as CSSProperties}>
      <TopBar
        round={view.round}
        rounds={view.config.rounds}
        {...(coach ? { title: coach.label } : {})}
        badges={[{ label: 'Sealed Fate', tips: [EXTREME_TIP] }]}
        menu={example ?? <GameMenu options={menu} scoreboard={view.history.length ? <ExtremeSheet view={view} /> : null} />}
      >
        <TrumpChip suit={EXTREME_TRUMP} card={null} why="Always trump in Sealed Fate" roundKey={view.round} />
      </TopBar>

      <TableScene table={seating.table} arena={arenaRef} />
      <section className={`arena ${seating.places ? 'ring' : 'strip'}`} ref={arenaRef} data-table={seating.table ? Object.values(seating.table).map(Math.round).join(' ') : undefined}>
        <section className="shields seats xseats" aria-label="Players" ref={seatsRef}>
          {view.players.map((p) => (
            <div key={p.id} data-seat={p.id} role="group" aria-label={p.id === me ? 'You' : p.name} style={seatVars(spots.get(p.id), n, seating.places?.get(p.id))}
              className={`seat xseat ${turnPhase && p.id === view.currentPlayer ? 'active' : ''} ${p.id === me ? 'me' : ''} ${coachShows(coach, p.id) ? 'pointed' : ''}`}>
              <span className="turn-flag">{turnPhase && p.id === view.currentPlayer ? (p.id === me ? 'YOUR TURN' : 'TURN') : ''}</span>
              <span className="xname" title={p.name}>
                <span className="seat-name-text">{p.id === me ? 'You' : p.name}</span>
                {p.isDealer && <DealerCoin />}
                {seatTags?.[p.id] && <BotBadge tag={seatTags[p.id]!} />}
              </span>
              <span className="xpen" title="Penalty points (fewest win)">{p.penalty} pts</span>
              <span className="xseat-seals">
                {view.magician === p.id ? <span className="xmagician">Doomsayer</span> : <Seals seals={p.seals} />}
                <span className="muted xwon">{view.phase === 'predict' && !p.predicted ? 'predicting…' : `won ${p.tricksWon}`}</span>
              </span>
            </div>
          ))}
        </section>

        <section className="trick" aria-label="Trick">
          {trickCards.length > 0 && (
            <TrickCards cards={trickCards} places={seating.cards} you={me} winner={said ? winner : null} leading={trickCards[trickWinnerIndex(trickCards, 'hearts')]?.playerId ?? null} sweeping={show.sweeping} nameOf={nameOf} />
          )}
        </section>
      </section>
      {roundOver && last && (
        <TableOverlay label={view.phase === 'gameOver' ? 'Game over' : `Round ${view.round} results`} whole={!error && !coach} foot={view.phase === 'roundOver' ? roundOverExtra : gameOverExtra}>
          <h2 className="ribbon" key={`${view.round}-${view.phase}`}>
            {view.phase === 'gameOver' ? 'Game over' : prompt}
            <span className="ribbon-sub">{view.phase === 'gameOver' ? prompt.replace(/^Game over: /, '') : 'Penalty points are in'}</span>
          </h2>
          <div className="summary-wrap">
            <table className="summary">
              <thead><tr><th scope="col">Player</th><th scope="col">Took</th><th scope="col">Won</th><th scope="col">Left</th><th scope="col">Points</th><th scope="col">Total</th></tr></thead>
              <tbody>
                {view.players.map((p, i) => (
                  <tr key={p.id} style={{ '--i': i } as CSSProperties}>
                    <td>{p.id === me ? 'You' : p.name}</td>
                    <td>{last.magician === p.id ? <span className="took-none">Doomsayer</span> : <Seals seals={last.predicted[p.id]!} />}</td>
                    <td>{last.tricksWon[p.id]}</td>
                    <td>{last.magician === p.id ? '–' : <Seals seals={last.left[p.id]!} />}</td>
                    <td className={last.penalty[p.id] ? 'neg' : 'pos'}>{last.penalty[p.id]}</td>
                    <td>{last.totals[p.id]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {view.phase === 'gameOver' && <NewAchievements {...news} />}
          </div>
        </TableOverlay>
      )}

      <section className={`prompt actionbar ${myTurn && !holding ? 'your-move' : ''} ${roundOver && !error && !coach ? 'idle' : ''} ${coach ? 'coached' : ''}`} {...(coach ? { 'aria-live': 'polite' as const } : {})} ref={barRef}>
        {wheel && <div className="wheel-slot" aria-hidden="true">{wheel}</div>}
        <div className="action-main">
          {coach ? <CoachWords key={coach.id} coach={coach} /> : winner && !choosing && !roundOver
            ? <>{!said && <span className="trick-goes" aria-hidden="true">The trick goes to…</span>}<h2 className={`trick-note ${said ? '' : 'unsaid'}`}>{winner === me ? 'You win the trick' : `${nameOf(winner)} wins the trick`}</h2></>
            : !roundOver && <h2 className={choosing && !said ? 'unsaid' : ''}>{prompt}</h2>}
          {error && <p className="error" role="alert">{error}</p>}
          {!roundOver && !myTurn && !holding && late}
          {!roundOver && (
            <p className="xpool" aria-label="Seal pool">
              <span className="muted xpool-label">Pool:</span>
              {EXTREME_COLOURS.map((c) => <Seal key={c} kind={c} n={view.pool[c] ?? 0} />)}
              <span className="muted">· black <span className="xpool-label">seals </span>left: {view.blackLeft}</span>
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
                <button className={`primary ${goal && 'seals' in goal && !off ? 'pointed' : ''}`} disabled={!possible || dealing} onClick={() => send({ type: 'predict', seals: want })}>
                  {total ? `Take ${total} seal${total > 1 ? 's' : ''}` : 'Take no seals (0 tricks)'}
                </button>
                {!view.magician && <button disabled={dealing} onClick={() => send({ type: 'takeMagician' })}>Be the doomsayer</button>}
              </div>
            </div>
          )}

          {myTurn && choosing && said && (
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
              When a colour's pool is empty, the seal is taken from another player, who gets a white seal instead. The
              doomsayer takes no seals and scores {view.config.magicianStart} minus the black seals the others take.
            </p>
          </aside>
        )}
      </section>

      <section className={`hand dock ${dealing ? 'dealing' : ''} ${myTurn && view.phase === 'playing' && !holding ? 'your-turn' : ''}`} style={{ '--n': Math.max(1, perRow) } as CSSProperties} aria-label="Your hand" ref={handRef} onPointerMove={leanTo}>
        {hand.flatMap((c, i) => {
          const playing = myTurn && view.phase === 'playing' && !holding;
          const legal = playing && view.legalCardIds.includes(c.id);
          const card = (
            <button key={c.id} data-id={c.id} className={`cardbtn ${legal ? 'legal' : ''} ${playing && !legal ? 'illegal' : ''} ${goal && 'play' in goal && goal.play === c.id ? 'pointed' : ''}`}
              style={{ '--i': i } as CSSProperties} disabled={!legal} aria-label={cardName(c) + (playing && !legal ? ' (cannot be played now)' : '')} onClick={(e) => { takeFrom(c.id, e.currentTarget); onAction({ type: 'play', cardId: c.id }); }}>
              <PixelCard card={c} />
            </button>
          );
          return i === perRow ? [<span key="row" className="row-break" />, card] : [card];
        })}
      </section>
      {dealing && <span className="deal-back" ref={backRef} aria-hidden="true"><span className="cardwrap"><CardBack /></span></span>}
      <Narrator view={view} ready={myTurn && !holding && !dealing && (!choosing || said)} ended={roundOver} quiet={!!coach} more={newsWords(news)} />
    </div>
  );
}

/** Scoreboard for the menu: every finished round's penalty points and the running totals (fewest win). */
function ExtremeSheet({ view }: { view: ExtremeView }) {
  const last = view.history.at(-1);
  return (
    <Sheet
      rounds={view.history}
      players={view.players.map((p) => ({ id: p.id, name: p.id === view.you ? 'You' : p.name })).sort((a, b) => (last?.totals[a.id] ?? 0) - (last?.totals[b.id] ?? 0))}
      you={view.you}
      cell={(round, id) => {
        const r = view.history.find((h) => h.round === round)!;
        const lost = r.penalty[id];
        return { total: r.totals[id] ?? 0, detail: <>{r.magician === id ? 'doomsayer ' : `won ${r.tricksWon[id]} `}<span className={lost ? 'neg' : 'pos'}>{lost ? `+${lost}` : '0'}</span></> };
      }}
      about="Fewest points win, so the fewest are at the top. In each round: the penalty total, then tricks won and the penalty points."
    />
  );
}
