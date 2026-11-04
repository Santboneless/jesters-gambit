// Solo mode: you against computer players, entirely in the browser (no server needed).
import { useEffect, useState } from 'react';
import {
  applyAction,
  cardsPlayedThisRound,
  chooseBotMove,
  createConfig,
  createGame,
  currentPlayerId,
  getPlayerView,
} from '@wizard/game-engine';
import type { BotLevel, GameState, TrumpRule } from '@wizard/game-engine';
import { MAX_NAME_LENGTH, awaitsMove, botDelay, deckOptions, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import { loadName } from './connection.ts';
import { DeckInfo, SettingsFields } from './practice.tsx';
import { GameTable } from './table.tsx';

const YOU = 'you';
const BOT_NAMES = ['Gnome Gus', 'Grik the Goblin', 'Peasant Pip', 'Archer Ash', 'Brother Ambrose', 'Witch Wanda', 'Sir Kay', 'Crusader Cole', 'Troll Tor', 'Necro Nell', 'Queen Maud', 'King Ralf'];

type Solo = { game: GameState; levels: Record<string, BotLevel> };

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

export function SoloMode({ onExit, onRules }: { onExit: () => void; onRules: () => void }) {
  const [solo, setSolo] = useState<Solo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const game = solo?.game;

  // Bots take their turns after a short, readable pause (the same pacing as online).
  const key = game ? turnKey(game, currentPlayerId(game)) : '';
  useEffect(() => {
    if (!solo) return;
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
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!solo || !game) return <SoloSetup onStart={setSolo} onExit={onExit} onRules={onRules} />;

  const view = getPlayerView(game, YOU);
  const act = (a: ClientAction) => {
    const r = applyAction(game, { ...a, playerId: YOU });
    if (r.ok) {
      setError(null);
      setSolo({ ...solo, game: r.state });
    } else setError(r.error.message);
  };
  const tags = Object.fromEntries(Object.entries(solo.levels).map(([id, l]) => [id, botTag(l)]));

  return (
    <GameTable
      view={view}
      onAction={act}
      error={error}
      seatTags={tags}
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
      headerExtra={
        <>
          <span className="muted">Solo vs bots</span>
          <button onClick={() => confirm('Leave this game and set up a new one?') && setSolo(null)}>New game</button>
        </>
      }
      gameOverExtra={
        <div className="row center">
          <button className="primary" onClick={() => setSolo(null)}>Play again</button>
          <button onClick={onExit}>Back to the menu</button>
        </div>
      }
    />
  );
}

function SoloSetup({ onStart, onExit, onRules }: { onStart: (s: Solo) => void; onExit: () => void; onRules: () => void }) {
  // Your online name if you have one; solo names are never saved, so "You" can't leak into online play.
  const [name, setName] = useState(() => loadName() || 'You');
  const [bots, setBots] = useState(3);
  const [level, setLevel] = useState<BotLevel>('medium');
  const [preset, setPreset] = useState('balanced');
  const [hook, setHook] = useState(false);
  const [mayTrump, setMayTrump] = useState(true);
  const [trumpRule, setTrumpRule] = useState<TrumpRule>('leadEachTrick');
  const [afterWizard, setAfterWizard] = useState(true);
  const [halfBlind, setHalfBlind] = useState(false);
  const [teams, setTeams] = useState(false);
  const [sideBets, setSideBets] = useState(false);
  const [doubleEdge, setDoubleEdge] = useState(false);
  const [doubleEdgeOnce, setDoubleEdgeOnce] = useState(false);
  const [chaos, setChaos] = useState(false);
  const [extraColours, setExtraColours] = useState(0);
  const [cardsPerColour, setCardsPerColour] = useState<number | null>(null);
  const [rounds, setRounds] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const count = bots + 1;

  const start = () => {
    try {
      const me = name.trim().slice(0, MAX_NAME_LENGTH) || 'You';
      const names = [...BOT_NAMES].sort(() => Math.random() - 0.5).slice(0, bots);
      const botPlayers = names.map((n, i) => ({ id: `bot${i + 1}`, name: n }));
      // You sit at a random seat among the bots.
      const seats = [...botPlayers];
      seats.splice(Math.floor(Math.random() * (bots + 1)), 0, { id: YOU, name: me });
      const config = createConfig({
        playerCount: count,
        ...(count === 12 ? { preset } : {}),
        forbidBidSumEqualsHandSize: hook,
        trumpRule,
        mayTrumpInsteadOfFollowing: mayTrump,
        colourAfterWizardLead: afterWizard,
        ...deckOptions({ extraColours, cardsPerColour, rounds }),
        modifiers: { halfBlind, teams, sideBets, doubleEdge, doubleEdgeOnce, chaos },
        firstDealer: Math.floor(Math.random() * count),
      });
      const game = createGame({ players: seats, config, seed: randomSeed() });
      onStart({ game, levels: Object.fromEntries(botPlayers.map((b) => [b.id, level])) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="setup">
      <h1>Play against bots <span className="tag">solo</span></h1>
      <p className="muted">
        You against computer players, right here in your browser. Bots only see what a player in their seat would see.
      </p>
      <label>
        Your name
        <input value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Opponents
        <select value={bots} onChange={(e) => setBots(Number(e.target.value))}>
          {Array.from({ length: 10 }, (_, i) => i + 2).map((n) => (
            <option key={n} value={n}>
              {n} bots ({n + 1} players{n + 1 >= 7 ? ', expanded, experimental' : ''})
            </option>
          ))}
        </select>
      </label>
      <BotLevelPicker value={level} onChange={setLevel} name="solo-level" />
      <SettingsFields
        playerCount={count}
        preset={preset}
        setPreset={setPreset}
        hook={hook}
        setHook={setHook}
        mayTrump={mayTrump}
        setMayTrump={setMayTrump}
        trumpRule={trumpRule}
        setTrumpRule={setTrumpRule}
        afterWizard={afterWizard}
        setAfterWizard={setAfterWizard}
        halfBlind={halfBlind}
        setHalfBlind={setHalfBlind}
        teams={teams}
        setTeams={setTeams}
        sideBets={sideBets}
        setSideBets={setSideBets}
        doubleEdge={doubleEdge}
        setDoubleEdge={setDoubleEdge}
        doubleEdgeOnce={doubleEdgeOnce}
        setDoubleEdgeOnce={setDoubleEdgeOnce}
        chaos={chaos}
        setChaos={setChaos}
        extraColours={extraColours}
        setExtraColours={setExtraColours}
        cardsPerColour={cardsPerColour}
        setCardsPerColour={setCardsPerColour}
        rounds={rounds}
        setRounds={setRounds}
      />
      <DeckInfo playerCount={count} preset={preset} extraColours={extraColours} cardsPerColour={cardsPerColour} rounds={rounds} />
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={start}>
          Start: you vs {bots} {BOT_LEVEL_INFO[level].title.toLowerCase()} bots
        </button>
        <button className="rules-btn" onClick={onRules}>How to play</button>
        <button onClick={onExit}>Back</button>
      </div>
    </div>
  );
}
