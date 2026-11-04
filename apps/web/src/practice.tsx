// Practice mode: pass-and-play on one screen, no server. Shows the hand of whoever must act.
import { useEffect, useState } from 'react';
import { MAX_CARDS_PER_COLOUR, MIN_CARDS_PER_COLOUR, applyAction, createConfig, createGame, currentPlayerId, getPlayerView } from '@wizard/game-engine';
import type { Action, GameState, TrumpRule } from '@wizard/game-engine';
import { ROUND_BREAK_MS, deckOptions } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { GameTable } from './table.tsx';

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

export function Practice({ onExit, onRules }: { onExit: () => void; onRules: () => void }) {
  const [game, setGame] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Round break: like online, the next round is dealt automatically after a pause.
  const [nextRoundAt, setNextRoundAt] = useState<number | null>(null);
  const phase = game?.phase;
  const round = game?.round;
  useEffect(() => {
    if (phase !== 'roundOver') {
      setNextRoundAt(null);
      return;
    }
    setNextRoundAt(Date.now() + ROUND_BREAK_MS);
    const t = setTimeout(() => {
      setGame((g) => {
        if (!g || g.phase !== 'roundOver') return g;
        const r = applyAction(g, { type: 'startNextRound' });
        return r.ok ? r.state : g;
      });
    }, ROUND_BREAK_MS);
    return () => clearTimeout(t);
  }, [phase, round]);

  if (!game) return <PracticeSetup onStart={setGame} onExit={onExit} onRules={onRules} />;

  const actor = currentPlayerId(game);
  const view = getPlayerView(game, actor);
  const act = (a: ClientAction) => {
    const full: Action = { ...a, playerId: actor ?? '' };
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
      nextRoundAt={nextRoundAt}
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

  const options = {
    playerCount: count,
    ...(count === 12 ? { preset } : {}),
    forbidBidSumEqualsHandSize: hook,
    trumpRule,
    mayTrumpInsteadOfFollowing: mayTrump,
    colourAfterWizardLead: afterWizard,
    ...deckOptions({ extraColours, cardsPerColour, rounds }),
    modifiers: { halfBlind, teams, sideBets, doubleEdge, doubleEdgeOnce, chaos },
  };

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
  afterWizard: boolean;
  setAfterWizard?: (v: boolean) => void;
  halfBlind: boolean;
  setHalfBlind?: (v: boolean) => void;
  teams: boolean;
  setTeams?: (v: boolean) => void;
  sideBets: boolean;
  setSideBets?: (v: boolean) => void;
  doubleEdge: boolean;
  setDoubleEdge?: (v: boolean) => void;
  doubleEdgeOnce: boolean;
  setDoubleEdgeOnce?: (v: boolean) => void;
  chaos: boolean;
  setChaos?: (v: boolean) => void;
  extraColours: number;
  setExtraColours?: (v: number) => void;
  cardsPerColour: number | null;
  setCardsPerColour?: (v: number | null) => void;
  rounds: number | null;
  setRounds?: (v: number | null) => void;
};

function RuleToggle(props: {
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
  title: string;
  on: string;
  off: string;
}) {
  return (
    <label className={`rule-toggle ${props.checked ? 'on' : ''}`}>
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="rule-text">
        <b>{props.title}</b>
        <span className="rule-desc">{props.checked ? props.on : props.off}</span>
      </span>
    </label>
  );
}

const DECKS = [
  ['balanced', 'Balanced', '4 suits of 1–27, 6 Wizards, 6 Jesters'],
  ['proportional', 'More specials', '4 suits of 1–26, 8 Wizards, 8 Jesters'],
  ['conservative', 'Fewer specials', '4 suits of 1–28, 4 Wizards, 4 Jesters'],
] as const;

/** Shared rule settings (practice + online lobby). Every rule is a tick box; read-only when setters are omitted. */
export function SettingsFields(p: SettingsProps) {
  const ro = !p.setTrumpRule;
  // How many rounds the chosen deck allows (for the "Rounds" choice).
  let maxRounds: number | null = null;
  try {
    maxRounds = createConfig({
      playerCount: p.playerCount,
      ...(p.playerCount === 12 ? { preset: p.preset } : {}),
      ...deckOptions({ extraColours: p.extraColours, cardsPerColour: p.cardsPerColour, rounds: null }),
    }).rounds;
  } catch {
    /* not a valid game yet (e.g. too few players) */
  }
  return (
    <div className="rule-list">
      <RuleToggle
        title="Lead colour when there is no trump"
        checked={p.trumpRule === 'leadEachTrick'}
        disabled={ro}
        onChange={(v) => p.setTrumpRule?.(v ? 'leadEachTrick' : 'standard')}
        on="If a Wizard or Jester is turned up, or in the last round, nobody picks trump: in each trick the first card sets the colour."
        off="Official rule: if a Wizard is turned up, the dealer chooses the trump suit. Jester or last round: no trump."
      />
      <RuleToggle
        title="Trump instead of following"
        checked={p.mayTrump}
        disabled={ro}
        onChange={(v) => p.setMayTrump?.(v)}
        on="You may play a trump even when you have a card of the lead colour."
        off="Official rule: you must follow the lead colour if you can; trump only when you can't."
      />
      <RuleToggle
        title="Colour after a Wizard lead"
        checked={p.afterWizard}
        disabled={ro}
        onChange={(v) => p.setAfterWizard?.(v)}
        on="If a trick opens with a Wizard or a Jester, the first coloured card played after it sets the colour everyone must follow (the Wizard still wins)."
        off="Official rule: after a Wizard lead anyone may play any card. (After a Jester lead, the first colour still counts.)"
      />
      <RuleToggle
        title="Bids can't add up"
        checked={p.hook}
        disabled={ro}
        onChange={(v) => p.setHook?.(v)}
        on="The last bidder may not make the bids add up to the number of cards, so someone is sure to miss."
        off="Any bid is allowed."
      />
      <fieldset className="rule-choice modifiers">
        <legend>Experimental modifiers</legend>
        <RuleToggle
          title="Half-blind bidding"
          checked={p.halfBlind}
          disabled={ro}
          onChange={(v) => p.setHalfBlind?.(v)}
          on="While bidding, half your cards (rounded down) lie face down for you, but everyone else can see them, and you see theirs. All cards turn over once the last bid is in."
          off="Off: you see your whole hand while bidding."
        />
        <RuleToggle
          title="Teams"
          checked={p.teams}
          disabled={ro}
          onChange={(v) => p.setTeams?.(v)}
          on={`You play with the player sitting opposite you (seat 1 with seat ${Math.max(2, p.playerCount / 2 + 1)}, …). Everyone still bids and scores alone; the team with the highest total wins.${p.playerCount % 2 ? ` Needs an even number of players (now ${p.playerCount}).` : ''}`}
          off="Off: everyone plays for themselves."
        />
        <RuleToggle
          title="Side bets"
          checked={p.sideBets}
          disabled={ro}
          onChange={(v) => p.setSideBets?.(v)}
          on="With your bid you may also bet how many tricks one other player wins. It stays secret until the round ends and scores like a bid (exact: 20 + 10 per trick, else −10 per trick off). Bid and side bet both exact: +20 more."
          off="Off: just your own bid."
        />
        <RuleToggle
          title="Double-edged sword"
          checked={p.doubleEdge}
          disabled={ro}
          onChange={(v) => p.setDoubleEdge?.(v)}
          on="From round 3, after the bids each player in turn may change one other player's bid by any amount, which changes their own bid by twice as much in the same direction (or decline). No bid may go below 0 or above the cards in hand."
          off="Off: bids stay as placed."
        />
        {p.doubleEdge && (
          <RuleToggle
            title="… each player at most once per round"
            checked={p.doubleEdgeOnce}
            disabled={ro}
            onChange={(v) => p.setDoubleEdgeOnce?.(v)}
            on="A player whose bid was changed can't be targeted again this round."
            off="A player can be targeted any number of times."
          />
        )}
        <RuleToggle
          title="Absolute chaos"
          checked={p.chaos}
          disabled={ro}
          onChange={(v) => p.setChaos?.(v)}
          on="After the bids every hand passes to the left, and its bid goes with it: you play your right neighbour's cards for their bid. Exact: both of you score. Too few tricks: the bidder loses points. Too many: the player holding the cards loses points."
          off="Off: you play your own cards."
        />
      </fieldset>
      <fieldset className="rule-choice modifiers deck-options">
        <legend>Deck and length (experimental)</legend>
        <div className="deck-row" role="radiogroup" aria-label="Extra colours">
          <span className="deck-label">Extra colours</span>
          {['None', '+ Pearl (white)', '+ Pearl & Onyx (black)'].map((label, n) => (
            <label key={n} className={`chip ${p.extraColours === n ? 'on' : ''}`}>
              <input type="radio" name="extra-colours" checked={p.extraColours === n} disabled={ro} onChange={() => p.setExtraColours?.(n)} />
              {label}
            </label>
          ))}
        </div>
        <label className="deck-row">
          <span className="deck-label">Cards per colour</span>
          <select value={p.cardsPerColour ?? ''} disabled={ro}
            onChange={(e) => p.setCardsPerColour?.(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">Standard</option>
            {Array.from({ length: MAX_CARDS_PER_COLOUR - MIN_CARDS_PER_COLOUR + 1 }, (_, i) => i + MIN_CARDS_PER_COLOUR).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="deck-row">
          <span className="deck-label">Rounds</span>
          <select value={p.rounds ?? ''} disabled={ro} onChange={(e) => p.setRounds?.(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">All ({maxRounds ?? '–'})</option>
            {Array.from({ length: Math.max(0, (maxRounds ?? 1) - 1) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
      </fieldset>
      {p.playerCount === 12 && (
        <fieldset className="rule-choice">
          <legend>12-player deck (pick one)</legend>
          {DECKS.map(([value, title, desc]) => (
            <label key={value} className={`rule-toggle ${p.preset === value ? 'on' : ''}`}>
              <input
                type="radio"
                name="deck-preset"
                value={value}
                checked={p.preset === value}
                disabled={ro}
                onChange={() => p.setPreset?.(value)}
              />
              <span className="rule-text">
                <b>{title}</b>
                <span className="rule-desc">{desc}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

export function DeckInfo(p: { playerCount: number; preset: string; extraColours?: number; cardsPerColour?: number | null; rounds?: number | null }) {
  const { playerCount, preset } = p;
  try {
    const cfg = createConfig({
      playerCount,
      ...(playerCount === 12 ? { preset } : {}),
      ...deckOptions({ extraColours: p.extraColours ?? 0, cardsPerColour: p.cardsPerColour ?? null, rounds: p.rounds ?? null }),
    });
    const colours = 4 + (cfg.deck.extraSuits?.length ?? 0);
    return (
      <p className="muted">
        {playerCount} players: {cfg.deckSize}-card deck ({colours} colours of 1–{cfg.deck.maxRank}, {cfg.deck.wizards} Wizards,{' '}
        {cfg.deck.jesters} Jesters) · {cfg.rounds} rounds{cfg.mode === 'expanded' ? ' · experimental mode' : ''}
      </p>
    );
  } catch (e) {
    return <p className="muted">{playerCount < 3 ? 'Games need 3 to 12 players.' : (e as Error).message}</p>;
  }
}
