// Game settings for the setup screens (solo and the online lobby).
// On show: the base game's house rules. Behind the "Experimental game modes" button: the modifiers,
// deck and length, big tables (7–12 players) and Wizard Extreme. Everything is read-only without onChange.
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { MAX_CARDS_PER_COLOUR, MIN_CARDS_PER_COLOUR, createConfig, roundLimits } from '@wizard/game-engine';
import { deckOptions } from '@wizard/shared-types';
import type { GameSettings } from '@wizard/shared-types';

type Props = {
  settings: GameSettings;
  /** Omitted: read-only (a player who isn't the host). */
  onChange?: (patch: Partial<GameSettings>) => void;
};

function RuleToggle(props: { checked: boolean; disabled: boolean; onChange: (v: boolean) => void; title: string; on: string; off: string }) {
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

/** The base game's house rules: four tick boxes, on show in every setup screen. */
export function HouseRules({ settings: s, onChange }: Props) {
  const ro = !onChange;
  return (
    <div className="rule-list">
      <RuleToggle
        title="Lead colour when there is no trump"
        checked={s.trumpRule === 'leadEachTrick'}
        disabled={ro}
        onChange={(v) => onChange?.({ trumpRule: v ? 'leadEachTrick' : 'standard' })}
        on="If a Wizard or Jester is turned up, or in the last round, nobody picks trump: in each trick the first card sets the colour."
        off="Official rule: if a Wizard is turned up, the dealer chooses the trump suit. Jester or last round: no trump."
      />
      <RuleToggle
        title="Trump instead of following"
        checked={s.mayTrumpInsteadOfFollowing}
        disabled={ro}
        onChange={(v) => onChange?.({ mayTrumpInsteadOfFollowing: v })}
        on="You may play a trump even when you have a card of the lead colour."
        off="Official rule: you must follow the lead colour if you can; trump only when you can't."
      />
      <RuleToggle
        title="Colour after a Wizard lead"
        checked={s.colourAfterWizardLead}
        disabled={ro}
        onChange={(v) => onChange?.({ colourAfterWizardLead: v })}
        on="If a trick opens with a Wizard or a Jester, the first coloured card played after it sets the colour everyone must follow (the Wizard still wins)."
        off="Official rule: after a Wizard lead anyone may play any card. (After a Jester lead, the first colour still counts.)"
      />
      <RuleToggle
        title="Bids can't add up"
        checked={s.forbidBidSumEqualsHandSize}
        disabled={ro}
        onChange={(v) => onChange?.({ forbidBidSumEqualsHandSize: v })}
        on="The last bidder may not make the bids add up to the number of cards, so someone is sure to miss."
        off="Any bid is allowed."
      />
    </div>
  );
}

/** Names of the experimental options that are switched on (shown on the closed panel). */
export function experimentalActive(s: GameSettings, playerCount: number): string[] {
  if (s.game === 'extreme') return ['Wizard Extreme'];
  return [
    playerCount > 6 && `${playerCount} players`,
    s.wild && "Jester's wheel",
    s.halfBlind && 'Half-blind',
    s.teams && 'Teams',
    s.sideBets && 'Side bets',
    s.doubleEdge && 'Double-edged sword',
    s.chaos && 'Chaos',
    s.extraColours > 0 && (s.extraColours === 1 ? 'Pearl' : 'Pearl & Onyx'),
    s.cardsPerColour !== null && `${s.cardsPerColour} per colour`,
    s.rounds !== null && `${s.rounds} rounds`,
  ].filter((x): x is string => typeof x === 'string');
}

/**
 * The "Experimental game modes" button and what it hides. Closed at first unless something
 * experimental is already on (so nobody plays a modifier they can't see).
 */
export function ExperimentalPanel({ active, forceOpen = false, onRules, children }: {
  active: string[];
  forceOpen?: boolean;
  /** Opens the rules guide; called with 'experimental' for the experimental page. */
  onRules?: (page?: 'experimental') => void;
  children: ReactNode;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = forceOpen || (userOpen ?? active.length > 0);
  const id = useId();
  return (
    <section className={`experimental ${open ? 'open' : ''}`}>
      <button className="exp-toggle" aria-expanded={open} aria-controls={id} disabled={forceOpen} onClick={() => setUserOpen(!open)}>
        <span className="exp-arrow" aria-hidden="true">{open ? '▾' : '▸'}</span>
        Experimental game modes
        {active.length > 0 && <span className="exp-count">{active.length} on</span>}
      </button>
      {!open && active.length > 0 && <p className="exp-summary">{active.join(' · ')}</p>}
      {open && (
        <div className="exp-body" id={id}>
          <p className="muted small">
            Extra rules and bigger games we are still trying out. They are off unless ticked and can be combined.
            {onRules && <> Details and examples: <button className="link" onClick={() => onRules('experimental')}>Experimental rules</button>.</>}
          </p>
          {children}
        </div>
      )}
    </section>
  );
}

const DECKS = [
  ['balanced', 'Balanced', '4 suits of 1–27, 6 Wizards, 6 Jesters'],
  ['proportional', 'More specials', '4 suits of 1–26, 8 Wizards, 8 Jesters'],
  ['conservative', 'Fewer specials', '4 suits of 1–28, 4 Wizards, 4 Jesters'],
] as const;

/** The experimental modifiers and the deck and length options (inside the ExperimentalPanel). */
export function ExperimentalFields({ settings: s, onChange, playerCount }: Props & { playerCount: number }) {
  const ro = !onChange;
  const set = (patch: Partial<GameSettings>) => onChange?.(patch);
  // How many rounds the chosen deck allows (for the "Rounds" choice).
  let limits: { standard: number; most: number } | null = null;
  try {
    limits = roundLimits({
      playerCount,
      ...(playerCount === 12 ? { preset: s.preset } : {}),
      ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, rounds: null }),
    });
  } catch {
    /* not a valid game yet (e.g. too few players) */
  }
  return (
    <>
      <fieldset className="rule-choice modifiers">
        <legend>Modifiers</legend>
        <RuleToggle
          title="The Jester's wheel"
          checked={s.wild}
          disabled={ro}
          onChange={(v) => set({ wild: v })}
          on="From round 2, every round has one special rule, drawn when the cards are dealt: half-blind, side bets, the double-edged sword, chaos, or double points. A good way to try them all."
          off="A different special rule every round. Start here to try them all in one game."
        />
        <RuleToggle
          title="Half-blind bidding"
          checked={s.halfBlind}
          disabled={ro}
          onChange={(v) => set({ halfBlind: v })}
          on="While bidding, half your cards (rounded down, at most 3) lie face down for you, but everyone else can see them, and you see theirs. All cards turn over once the last bid is in."
          off="Bid with half your hand face down, while the others see it."
        />
        <RuleToggle
          title="Teams"
          checked={s.teams}
          disabled={ro}
          onChange={(v) => set({ teams: v })}
          on={`You play with the player sitting opposite you (seat 1 with seat ${Math.max(2, Math.floor(playerCount / 2) + 1)}, …). Everyone still bids and scores alone; the team with the highest total wins.${playerCount % 2 ? ` Needs an even number of players (now ${playerCount}).` : ''}`}
          off="Partners sit opposite each other; the team total wins. Even player counts."
        />
        <RuleToggle
          title="Side bets"
          checked={s.sideBets}
          disabled={ro}
          onChange={(v) => set({ sideBets: v })}
          on="With your bid you may also bet how many tricks one other player wins. It stays secret until the round ends. Right: +10. Wrong: −10."
          off="With your bid, secretly bet on another player's tricks."
        />
        <RuleToggle
          title="Double-edged sword"
          checked={s.doubleEdge}
          disabled={ro}
          onChange={(v) => set({ doubleEdge: v })}
          on="From round 3, after the bids each player, last bidder first, may change one other player's bid by any amount, which changes their own bid by twice as much in the same direction (or decline). No bid may go below 0 or above the cards in hand."
          off="From round 3, change someone's bid by k and your own by 2k."
        />
        {s.doubleEdge && (
          <RuleToggle
            title="… each player at most once per round"
            checked={s.doubleEdgeOnce}
            disabled={ro}
            onChange={(v) => set({ doubleEdgeOnce: v })}
            on="A player whose bid was changed can't be targeted again this round."
            off="A player can be targeted any number of times."
          />
        )}
        <RuleToggle
          title="Absolute chaos"
          checked={s.chaos}
          disabled={ro}
          onChange={(v) => set({ chaos: v })}
          on="After the bids every hand passes to the left, and its bid goes with it: you play your right neighbour's cards for their bid. Exact: both of you score. Too few tricks: the bidder loses points. Too many: the player holding the cards loses points."
          off="After the bids, every hand (and its bid) passes to the left."
        />
      </fieldset>
      <fieldset className="rule-choice modifiers deck-options">
        <legend>Deck and length</legend>
        <div className="deck-row" role="radiogroup" aria-label="Extra colours">
          <span className="deck-label">Extra colours</span>
          {['None', '+ Pearl (white)', '+ Pearl & Onyx (black)'].map((label, n) => (
            <label key={n} className={`chip ${s.extraColours === n ? 'on' : ''}`}>
              <input type="radio" name="extra-colours" checked={s.extraColours === n} disabled={ro} onChange={() => set({ extraColours: n })} />
              {label}
            </label>
          ))}
        </div>
        <label className="deck-row">
          <span className="deck-label">Cards per colour</span>
          <select value={s.cardsPerColour ?? ''} disabled={ro}
            onChange={(e) => set({ cardsPerColour: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">Standard</option>
            {Array.from({ length: MAX_CARDS_PER_COLOUR - MIN_CARDS_PER_COLOUR + 1 }, (_, i) => i + MIN_CARDS_PER_COLOUR).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="deck-row">
          <span className="deck-label">Rounds</span>
          <select value={s.rounds ?? ''} disabled={ro} onChange={(e) => set({ rounds: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">Standard ({limits?.standard ?? '–'})</option>
            {Array.from({ length: limits?.most ?? 0 }, (_, i) => i + 1).filter((n) => n !== limits?.standard).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
      </fieldset>
      {playerCount === 12 && (
        <fieldset className="rule-choice">
          <legend>12-player deck (pick one)</legend>
          {DECKS.map(([value, title, desc]) => (
            <label key={value} className={`rule-toggle ${s.preset === value ? 'on' : ''}`}>
              <input type="radio" name="deck-preset" value={value} checked={s.preset === value} disabled={ro} onChange={() => set({ preset: value })} />
              <span className="rule-text">
                <b>{title}</b>
                <span className="rule-desc">{desc}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}

/** A rough length: 6 s per bid, 3 s per card, 2.3 s per trick, 8 s between rounds; to the nearest 5 minutes. */
function minutes(players: number, rounds: number): number {
  const tricks = (rounds * (rounds + 1)) / 2;
  return Math.max(5, Math.round((rounds * players * 6 + tricks * players * 3 + tricks * 2.3 + rounds * 8) / 60 / 5) * 5);
}

/** One line under the settings: the deck and the number of rounds these settings give. */
export function DeckInfo({ playerCount, settings: s }: { playerCount: number; settings: GameSettings }) {
  try {
    const cfg = createConfig({
      playerCount,
      ...(playerCount === 12 ? { preset: s.preset } : {}),
      ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, rounds: s.rounds }),
    });
    const colours = 4 + (cfg.deck.extraSuits?.length ?? 0);
    return (
      <p className="muted">
        {playerCount} players: {cfg.deckSize}-card deck ({colours} colours of 1–{cfg.deck.maxRank}, {cfg.deck.wizards} Wizards,{' '}
        {cfg.deck.jesters} Jesters) · {cfg.rounds} rounds, about {minutes(playerCount, cfg.rounds)} minutes{cfg.mode === 'expanded' ? ' · expanded mode (experimental)' : ''}
      </p>
    );
  } catch (e) {
    return <p className="muted">{playerCount < 3 ? 'Games need at least 3 players.' : (e as Error).message}</p>;
  }
}
