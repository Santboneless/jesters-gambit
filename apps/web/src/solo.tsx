// Solo mode: you against computer players, entirely in the browser (no server needed).
import type { OpenRules } from './rules.tsx';
import type { Twist } from './modes.ts';
import { useEffect, useState } from 'react';
import {
  applyAction,
  cardsPlayedThisRound,
  chooseBotMove,
  createConfig,
  createGame,
  currentPlayerId,
  gameWinner,
  getPlayerView,
} from '@wizard/game-engine';
import type { BotLevel, GameConfig, GameState } from '@wizard/game-engine';
import { DEFAULT_SETTINGS, MAX_NAME_LENGTH, awaitsMove, botDelay, chosenRounds, deckOptions, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction, GameSettings } from '@wizard/shared-types';
import { BOT_NAMES } from './botnames.ts';
import { BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import { ModeSign } from './modesign.tsx';
import { WatchButton } from './watch.tsx';
import { loadName } from './connection.ts';
import { DeckInfo, GameLength, OptionFields, OptionsPanel, BaseRules, activeOptions } from './settings.tsx';
import { GameTable } from './table.tsx';
import { SoloEmotes } from './soloemotes.tsx';
import { useKeys } from './keys.ts';
import { newGameId, useStats } from './stats.ts';

const YOU = 'you';

/** A running solo game, and what is needed to start the same game again ("New game"). */
type Solo = { /** For your statistics: every game has its own, also with the same cards. */ id: string; game: GameState; levels: Record<string, BotLevel>; players: GameState['players']; config: GameConfig };

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

/**
 * The first game of somebody who has just arrived (D-143): two easy bots as in the tutorial, and rounds of one to five cards,
 * about five minutes. You bid and lead first, so nobody has to be waited for.
 */
const FIRST = { bots: 2, rounds: 5, level: 'easy' } as const;
function firstGame(): Solo {
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const players = [{ id: YOU, name: loadName() || 'You' }, ...names.slice(0, FIRST.bots).map((name, i) => ({ id: `bot${i + 1}`, name, bot: true as const }))];
  const config = createConfig({ playerCount: players.length, ...deckOptions({ ...DEFAULT_SETTINGS, rounds: FIRST.rounds }), firstDealer: FIRST.bots });
  return { id: newGameId(), players, config, game: createGame({ players, config, seed: randomSeed() }), levels: Object.fromEntries(players.slice(1).map((p) => [p.id, FIRST.level])) };
}

/** `onExit`: to the home page. `onBack`: to the solo page. `first`: starts with the first game instead of the settings. `preset`: the settings open with this mode switched on. */
export function SoloMode({ onExit, onBack, onRules, first = false, preset = null }: { onExit: () => void; onBack: () => void; onRules: OpenRules; first?: boolean; preset?: Twist | null }) {
  const [solo, setSolo] = useState<Solo | null>(() => (first ? firstGame() : null));
  const [error, setError] = useState<string | null>(null);
  /** The bots wait while the menu is open. */
  const [paused, setPaused] = useState(false);
  const game = solo?.game;

  // Bots take their turns after a short, readable pause (the same pacing as online).
  const key = game ? turnKey(game, currentPlayerId(game)) : '';
  useEffect(() => {
    if (!solo || paused) return;
    const g = solo.game;
    const id = currentPlayerId(g);
    if (!id || id === YOU || !awaitsMove(g)) return;
    const delay = botDelay(g);
    const t = setTimeout(() => {
      setSolo((s) => {
        if (!s || currentPlayerId(s.game) !== id) return s;
        const move = chooseBotMove(getPlayerView(s.game, id), s.levels[id] ?? 'medium', { seen: cardsPlayedThisRound(s.game) });
        const r = move && applyAction(s.game, { ...move, playerId: id });
        return r && r.ok ? { ...s, game: r.state } : s;
      });
    }, delay);
    return () => clearTimeout(t);
  }, [key, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  useStats(solo && { id: solo.id, against: 'bots', you: YOU, config: solo.config, history: solo.game.history, won: solo.game.phase === 'gameOver' ? gameWinner(solo.game) === YOU : null });

  if (!solo || !game) return <SoloSetup onStart={setSolo} onBack={onBack} onRules={onRules} preset={preset} />;

  const view = getPlayerView(game, YOU);
  const act = (a: ClientAction) => {
    const r = applyAction(game, { ...a, playerId: YOU });
    if (r.ok) {
      setError(null);
      setSolo({ ...solo, game: r.state });
    } else setError(r.error.message);
  };
  // Same players, same rules, a new shuffle and a new first dealer.
  const restart = () => {
    setError(null);
    const config = { ...solo.config, firstDealer: Math.floor(Math.random() * solo.players.length) };
    setSolo({ ...solo, id: newGameId(), config, game: createGame({ players: solo.players, config, seed: randomSeed() }) });
  };
  const tags = Object.fromEntries(Object.entries(solo.levels).map(([id, l]) => [id, botTag(l)]));
  const over = game.phase === 'gameOver';

  return (
    <GameTable
      view={view}
      onAction={act}
      error={error}
      seatTags={tags}
      record={{ id: solo.id, against: 'bots', bots: Object.values(solo.levels) }}
      menu={{
        title: `Free play vs ${solo.players.length - 1} bots`,
        onNewGame: restart,
        onRules: () => onRules('base'),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: "This game against the bots ends and can't be continued." }),
        onOpenChange: setPaused,
        beside: { label: 'Emotes', button: <SoloEmotes players={solo.players} you={YOU} /> },
      }}
      roundOverExtra={
        // Solo: you decide when to move on (online, the server deals after a short countdown).
        <button
          className="primary next-round-btn"
          autoFocus
          onClick={() => {
            const r = applyAction(game, { type: 'startNextRound' });
            if (r.ok) setSolo({ ...solo, game: r.state });
          }}
        >
          Next round: deal {game.round + 1} {game.round + 1 === 1 ? 'card' : 'cards'}
        </button>
      }
      gameOverExtra={
        <div className="row center">
          <button className="primary" onClick={restart}>Play again</button>
          <button onClick={() => setSolo(null)}>Change settings</button>
          <button onClick={onExit}>Main menu</button>
        </div>
      }
    />
  );
}

function SoloSetup({ onStart, onBack, onRules, preset }: { onStart: (s: Solo) => void; onBack: () => void; onRules: OpenRules; preset: Twist | null }) {
  // Your online name if you have one; solo names are never saved, so "You" can't leak into online play.
  const [name, setName] = useState(() => loadName() || 'You');
  const [bots, setBots] = useState(3);
  /** Additional option: 7 to 12 players (expanded mode); null = the opponents chosen above (3–6 players). */
  const [bigTable, setBigTable] = useState<number | null>(preset?.seats ?? null);
  const [level, setLevel] = useState<BotLevel>('medium');
  const [settings, setSettings] = useState<GameSettings>(() => ({ ...DEFAULT_SETTINGS, ...preset?.set }));
  const [error, setError] = useState<string | null>(null);
  const count = bigTable ?? bots + 1;
  const botCount = count - 1;
  const change = (patch: Partial<GameSettings>) => setSettings((s) => ({ ...s, ...patch }));
  const s = settings;
  useKeys({ Escape: onBack });

  const start = () => {
    try {
      const me = name.trim().slice(0, MAX_NAME_LENGTH) || 'You';
      const names = [...BOT_NAMES].sort(() => Math.random() - 0.5).slice(0, botCount);
      const botPlayers = names.map((n, i) => ({ id: `bot${i + 1}`, name: n, bot: true as const }));
      // You sit at a random seat among the bots.
      const seats: GameState['players'] = [...botPlayers];
      seats.splice(Math.floor(Math.random() * count), 0, { id: YOU, name: me });
      const config = createConfig({
        playerCount: count,
        ...(count === 12 ? { preset: s.preset } : {}),
        forbidBidSumEqualsHandSize: s.forbidBidSumEqualsHandSize,
        trumpRule: s.trumpRule,
        mayTrumpInsteadOfFollowing: s.mayTrumpInsteadOfFollowing,
        colourAfterWizardLead: s.colourAfterWizardLead,
        ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, rounds: chosenRounds(s, count) }),
        modifiers: { halfBlind: s.halfBlind, teams: s.teams, sideBets: s.sideBets, doubleEdge: s.doubleEdge, doubleEdgeOnce: s.doubleEdgeOnce, chaos: s.chaos, wild: s.wild },
        firstDealer: Math.floor(Math.random() * count),
      });
      const game = createGame({ players: seats, config, seed: randomSeed() });
      onStart({ id: newGameId(), game, players: seats, config, levels: Object.fromEntries(botPlayers.map((b) => [b.id, level])) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="setup setup-wide">
      <header className="setup-head">
        <h1>Free play <span className="tag">solo</span></h1>
        <p className="muted">You against bots. Bots only see what a player in their seat would see.</p>
      </header>
      <div className="setup-cols">
        <div className="setup-col">
          <h2 className="col-title">Players</h2>
          <label>
            Your name
            <input value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Opponents
            <select value={bots} disabled={bigTable !== null} onChange={(e) => setBots(Number(e.target.value))}>
              {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} bots ({n + 1} players)</option>)}
            </select>
            {bigTable !== null && <span className="muted small">Big table: {bigTable - 1} bots ({bigTable} players), set under Additional game modes and options.</span>}
          </label>
          <BotLevelPicker value={level} onChange={setLevel} name="solo-level" />
        </div>
        <div className="setup-col">
          <h2 className="col-title">Rules</h2>
          <BaseRules>
            <GameLength settings={s} onChange={change} playerCount={count} />
            <DeckInfo playerCount={count} settings={s} />
          </BaseRules>
          <OptionsPanel active={activeOptions(s, count)} onRules={onRules}>
            <label className="deck-row">
              <span className="deck-label">Big table</span>
              <select aria-label="Big table" value={bigTable ?? ''} onChange={(e) => setBigTable(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">Off (3 to 6 players)</option>
                {[7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{n} players ({n - 1} bots)</option>)}
              </select>
            </label>
            <OptionFields settings={s} onChange={change} playerCount={count} />
            <div className="exp-game">
              <b><ModeSign id="extreme" /> Sealed Fate <WatchButton id="extreme" of="Sealed Fate" /></b>
              <span className="muted small">A different game: predict your tricks by colour with seals; the fewest points win. 3 to 5 players.</span>
              <button onClick={() => (location.hash = 'extreme')}>Play Sealed Fate instead</button>
            </div>
          </OptionsPanel>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="row setup-actions">
        <button className="primary" onClick={start}>
          Start: you vs {botCount} {BOT_LEVEL_INFO[level].title.toLowerCase()} bots
        </button>
        <button className="rules-btn" onClick={() => onRules()}>How to play</button>
        <button onClick={onBack}>Back</button>
      </div>
    </div>
  );
}
