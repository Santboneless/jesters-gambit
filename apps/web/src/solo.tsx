// Solo mode: you against computer players, entirely in the browser (no server needed).
import type { OpenRules } from './howto.tsx';
import type { Twist } from './modes.ts';
import { useEffect, useState } from 'react';
import {
  applyAction,
  cardsInRound,
  cardsPlayedThisRound,
  chooseBotMove,
  createConfig,
  createGame,
  currentPlayerId,
  gameWinner,
  getPlayerView,
} from '@wizard/game-engine';
import type { BotLevel, GameConfig, GameState } from '@wizard/game-engine';
import { DEFAULT_SETTINGS, MAX_NAME_LENGTH, awaitsMove, botDelay, deckOptions, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction, GameSettings } from '@wizard/shared-types';
import { BOT_NAMES } from './botnames.ts';
import { BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import { loadName, onNameSaved } from './connection.ts';
import { GameFacts, GameLength, ModeBox, OptionFields, OptionsPanel, Problem, activeOptions, configOf, problemOf } from './settings.tsx';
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
      key={solo.id}
      view={view}
      onAction={act}
      error={error}
      seatTags={tags}
      record={{ id: solo.id, against: 'bots', bots: Object.values(solo.levels) }}
      menu={{
        title: `Free play vs ${solo.players.length - 1} bots`,
        onNewGame: restart,
        onRules: () => onRules('glance'),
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
          Next round: deal {cardsInRound(game.config, game.round + 1)} {cardsInRound(game.config, game.round + 1) === 1 ? 'card' : 'cards'}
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

/** `preset`: the page opens with this mode switched on. It stands at the top, with its example and its lesson, and stays there if it is switched off. */
function SoloSetup({ onStart, onBack, onRules, preset }: { onStart: (s: Solo) => void; onBack: () => void; onRules: OpenRules; preset: Twist | null }) {
  // Your online name if you have one; solo names are never saved, so "You" can't leak into online play.
  const [name, setName] = useState(() => loadName() || 'You');
  useEffect(() => onNameSaved((saved) => setName(saved || 'You')), []);
  /** Everybody at the table, you included: from 7 on it is a big table. */
  const [count, setCount] = useState(preset?.seats ?? 4);
  const [level, setLevel] = useState<BotLevel>('medium');
  const [settings, setSettings] = useState<GameSettings>(() => ({ ...DEFAULT_SETTINGS, ...preset?.set }));
  const change = (patch: Partial<GameSettings>) => setSettings((s) => ({ ...s, ...patch }));
  const s = settings;
  const problem = problemOf(s, count);
  useKeys({ Escape: onBack });

  const start = () => {
    const me = name.trim().slice(0, MAX_NAME_LENGTH) || 'You';
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5).slice(0, count - 1);
    const botPlayers = names.map((n, i) => ({ id: `bot${i + 1}`, name: n, bot: true as const }));
    // You sit at a random seat among the bots.
    const seats: GameState['players'] = [...botPlayers];
    seats.splice(Math.floor(Math.random() * count), 0, { id: YOU, name: me });
    const config = configOf(s, count, Math.floor(Math.random() * count));
    const game = createGame({ players: seats, config, seed: randomSeed() });
    onStart({ id: newGameId(), game, players: seats, config, levels: Object.fromEntries(botPlayers.map((b) => [b.id, level])) });
  };
  const same = { settings: s, onChange: change, onPlayers: setCount, playerCount: count };

  return (
    <div className="setup setup-wide roomy game-setup">
      <header className="setup-head">
        <h1>Free play</h1>
        <p className="muted">You against bots. They see no more than a player in their seat would.</p>
      </header>
      {preset && <ModeBox id={preset.id} {...same} big />}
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
              <select value={count - 1} onChange={(e) => setCount(Number(e.target.value) + 1)}>
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => <option key={n} value={n}>{n} bots{n > 5 ? ', big table' : ''}</option>)}
              </select>
            </label>
          </div>
          <BotLevelPicker value={level} onChange={setLevel} name="solo-level" />
        </section>
        <section className="setup-col" aria-labelledby="setup-game">
          <h2 className="col-title" id="setup-game">The game</h2>
          <GameLength settings={s} onChange={change} playerCount={count} />
          <GameFacts playerCount={count} settings={s} />
        </section>
      </div>
      <OptionsPanel active={activeOptions(s, count)} seen={preset?.name}>
        <OptionFields {...same} without={preset?.id} />
      </OptionsPanel>
      <div className="row setup-actions">
        <button className="primary start-btn" disabled={!!problem} onClick={start}>
          Start: you vs {count - 1} {BOT_LEVEL_INFO[level].title.toLowerCase()} bots
        </button>
        <button className="rules-btn" onClick={() => onRules()}>How to play</button>
        <button onClick={onBack}>Back</button>
        <Problem>{problem}</Problem>
      </div>
    </div>
  );
}
