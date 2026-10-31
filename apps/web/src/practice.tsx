// Practice mode: pass-and-play on one screen, no server. Shows the hand of whoever must act.
import { useState } from 'react';
import { applyAction, createConfig, createGame, currentPlayerId, getPlayerView } from '@wizard/game-engine';
import type { Action, GameState, TrumpRule } from '@wizard/game-engine';
import type { ClientAction } from '@wizard/shared-types';
import { GameTable } from './table.tsx';

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

export function Practice({ onExit, onRules }: { onExit: () => void; onRules: () => void }) {
  const [game, setGame] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!game) return <PracticeSetup onStart={setGame} onExit={onExit} onRules={onRules} />;

  const actor = currentPlayerId(game);
  const view = getPlayerView(game, actor);
  const act = (a: ClientAction) => {
    const full: Action = a.type === 'startNextRound' ? a : { ...a, playerId: actor ?? '' };
    const r = applyAction(game, full);
    if (r.ok) {
      setError(null);
      setGame(r.state);
    } else setError(r.error.message);
  };

  return (
    <GameTable
      view={view}
      onAction={act}
      hotseat
      error={error}
      headerExtra={<button onClick={() => setGame(null)}>New practice game</button>}
      gameOverExtra={<button className="primary" onClick={() => setGame(null)}>Play again</button>}
    />
  );
}

function PracticeSetup({ onStart, onExit, onRules }: { onStart: (g: GameState) => void; onExit: () => void; onRules: () => void }) {
  const [count, setCount] = useState(4);
  const [preset, setPreset] = useState('balanced');
  const [hook, setHook] = useState(false);
  const [mayTrump, setMayTrump] = useState(true);
  const [trumpRule, setTrumpRule] = useState<TrumpRule>('leadEachTrick');
  const [error, setError] = useState<string | null>(null);

  const options = { playerCount: count, ...(count === 12 ? { preset } : {}), forbidBidSumEqualsHandSize: hook, trumpRule, mayTrumpInsteadOfFollowing: mayTrump };

  const start = () => {
    try {
      const players = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
      onStart(createGame({ players, config: createConfig(options), seed: randomSeed() }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="setup">
      <h1>Practice <span className="tag">one screen</span></h1>
      <p className="muted">Pass-and-play on one device. Shows the hand of whoever is acting. Good for testing the rules.</p>
      <label>
        Players
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: 10 }, (_, i) => i + 3).map((n) => (
            <option key={n} value={n}>{n} {n >= 7 ? '(expanded, experimental)' : ''}</option>
          ))}
        </select>
      </label>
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
      />
      <DeckInfo playerCount={count} preset={preset} />
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={start}>Start practice game</button>
        <button className="rules-btn" onClick={onRules}>How to play</button>
        <button onClick={onExit}>Back</button>
      </div>
    </div>
  );
}

type SettingsProps = {
  playerCount: number;
  preset: string;
  setPreset?: (p: string) => void;
  hook: boolean;
  setHook?: (h: boolean) => void;
  mayTrump: boolean;
  setMayTrump?: (v: boolean) => void;
  trumpRule: TrumpRule;
  setTrumpRule?: (r: TrumpRule) => void;
};

/** Shared rule settings (practice + online lobby). Read-only when setters are omitted. */
export function SettingsFields(p: SettingsProps) {
  const ro = !p.setTrumpRule;
  return (
    <>
      <label>
        When no trump suit is turned up (Wizard, Jester, or last round)
        <select disabled={ro} value={p.trumpRule} onChange={(e) => p.setTrumpRule?.(e.target.value as TrumpRule)}>
          <option value="leadEachTrick">Each trick: the lead colour is trump (no one chooses)</option>
          <option value="standard">Standard: Wizard → dealer chooses; otherwise no trump</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" disabled={ro} checked={p.mayTrump} onChange={(e) => p.setMayTrump?.(e.target.checked)} />
        House rule: you may play a trump even when you could follow the led colour
      </label>
      <label className="check">
        <input type="checkbox" disabled={ro} checked={p.hook} onChange={(e) => p.setHook?.(e.target.checked)} />
        House rule: total bids may not equal the number of cards
      </label>
      {p.playerCount === 12 && (
        <label>
          12-player deck
          <select disabled={ro} value={p.preset} onChange={(e) => p.setPreset?.(e.target.value)}>
            <option value="balanced">Balanced: 4×27 + 6 Wizards + 6 Jesters</option>
            <option value="proportional">Proportional: 4×26 + 8 + 8</option>
            <option value="conservative">Conservative: 4×28 + 4 + 4</option>
          </select>
        </label>
      )}
    </>
  );
}

export function DeckInfo({ playerCount, preset }: { playerCount: number; preset: string }) {
  try {
    const cfg = createConfig({ playerCount, ...(playerCount === 12 ? { preset } : {}) });
    return (
      <p className="muted">
        {playerCount} players: {cfg.deckSize}-card deck (ranks 1–{cfg.deck.maxRank}, {cfg.deck.wizards} Wizards,{' '}
        {cfg.deck.jesters} Jesters) · {cfg.rounds} rounds{cfg.mode === 'expanded' ? ' · experimental mode' : ''}
      </p>
    );
  } catch {
    return <p className="muted">Games need 3 to 12 players.</p>;
  }
}
