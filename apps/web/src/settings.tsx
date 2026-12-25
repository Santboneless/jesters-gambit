// Game settings for the setup screens (solo and the online lobby).
// On show: the base game, in a few lines. Behind the "Additional game modes and options" button: the modes, big tables
// (7–12 players), deck and length, changes to the base rules, and Sealed Fate. Read-only without onChange.
import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { MAX_CARDS_PER_COLOUR, MIN_CARDS_PER_COLOUR, createConfig, roundLimits } from '@wizard/game-engine';
import { chosenRounds, deckOptions, gameLengths, gameMinutes } from '@wizard/shared-types';
import type { GameSettings } from '@wizard/shared-types';
import type { ModeId } from '@wizard/game-engine';
import { fromController } from './keys.ts';
import { say } from './art/theme.ts';
import { ModeSign } from './modesign.tsx';
import { TWISTS } from './modes.ts';
import { WatchButton } from './watch.tsx';

type Props = {
  settings: GameSettings;
  /** Omitted: read-only (a player who isn't the host). */
  onChange?: (patch: Partial<GameSettings>) => void;
};

/** `mode`: one of the modes that have a sign and an example (D-158). */
function RuleToggle({ mode, ...props }: { mode?: ModeId; checked: boolean; disabled: boolean; onChange: (v: boolean) => void; title: string; on: string; off: string }) {
  const row = (
    <label className={`rule-toggle ${props.checked ? 'on' : ''}`}>
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      {mode && <ModeSign id={mode} />}
      <span className="rule-text">
        <b>{say(props.title)}</b>
        <span className="rule-desc">{say(props.checked ? props.on : props.off)}</span>
      </span>
    </label>
  );
  return mode ? <div className="mode-row">{row}<WatchButton id={mode} of={props.title} /></div> : row;
}

/** A number to type in; empty means the usual one. Too low becomes the lowest, too high the highest (D-103). */
function NumberField({ label, value, usual, normal, least, most, disabled, onChange }: { label: string; value: number | null; usual: string; /** The usual one as a number. */ normal: number; least: number; most: number; disabled: boolean; onChange: (n: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);
  const done = () => {
    const n = text === '' ? null : Math.min(most, Math.max(least, Number(text)));
    setText(n === null ? '' : String(n));
    if (n !== value) onChange(n);
  };
  /** A controller can't type: left and right make it one less or more. */
  const step = (e: KeyboardEvent) => {
    if (!fromController() || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const n = Math.min(most, Math.max(least, (value ?? normal) + (e.key === 'ArrowRight' ? 1 : -1)));
    onChange(n === normal ? null : n);
  };
  return (
    <label className="deck-row">
      <span className="deck-label">{label}</span>
      <input className="number-field" type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={text} placeholder={usual} disabled={disabled}
        onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); step(e); }} />
      <span className="muted small">{least} to {most}</span>
    </label>
  );
}

/** The base game in three lines: all the main part of a setup screen says about the rules (D-077). */
export function BaseRules({ children }: { children?: ReactNode }) {
  return (
    <div className="base-rules">
      <ul>
        <li><b>Bid</b> how many tricks you will win. Exactly right: 20 + 10 per trick. Wrong: −10 for each trick you were off.</li>
        <li><b>Follow</b> the colour that was led, or play trump. {say('Sorcerers and Jesters are always allowed.')}</li>
        <li><b>No trump</b> turned up? Then the colour that was led is the one to beat, trick by trick.</li>
      </ul>
      {children}
    </div>
  );
}

/** The four base rules a table may play differently: all off in our game, each says what it changes. */
function RuleVariants({ settings: s, onChange }: Props) {
  const ro = !onChange;
  return (
    <fieldset className="rule-choice modifiers">
      <legend>Change a base rule</legend>
      <RuleToggle
        title="The dealer picks trump"
        checked={s.trumpRule === 'standard'}
        disabled={ro}
        onChange={(v) => onChange?.({ trumpRule: v ? 'standard' : 'leadEachTrick' })}
        on="When a Sorcerer is turned up, the dealer chooses the trump colour. With a Jester, and in the last round, there is no trump."
        off="When a Sorcerer is turned up, the dealer chooses the trump colour."
      />
      <RuleToggle
        title="Trump only when you can't follow"
        checked={!s.mayTrumpInsteadOfFollowing}
        disabled={ro}
        onChange={(v) => onChange?.({ mayTrumpInsteadOfFollowing: !v })}
        on="If you have the colour that was led, you must play it (or a Sorcerer or Jester). Trump is only allowed when you don't."
        off="No trumping while you still have the colour that was led."
      />
      <RuleToggle
        title="Any card after a Sorcerer"
        checked={!s.colourAfterWizardLead}
        disabled={ro}
        onChange={(v) => onChange?.({ colourAfterWizardLead: !v })}
        on="When a trick opens with a Sorcerer, everyone after it may play any card. (After a Jester, the first colour still counts.)"
        off="When a trick opens with a Sorcerer, nobody has to follow a colour."
      />
      <RuleToggle
        title="Bids can't add up"
        checked={s.forbidBidSumEqualsHandSize}
        disabled={ro}
        onChange={(v) => onChange?.({ forbidBidSumEqualsHandSize: v })}
        on="The last bidder may not make the bids add up to the number of cards, so someone is sure to miss."
        off="The last bidder may not make the bids add up to the number of cards."
      />
    </fieldset>
  );
}

/** Names of the additional modes and options that are switched on (shown on the closed panel). */
export function activeOptions(s: GameSettings, playerCount: number): string[] {
  if (s.game === 'extreme') return ['Sealed Fate'];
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
    s.trumpRule === 'standard' && 'Dealer picks trump',
    !s.mayTrumpInsteadOfFollowing && "Trump only when you can't follow",
    !s.colourAfterWizardLead && say('Any card after a Sorcerer'),
    s.forbidBidSumEqualsHandSize && "Bids can't add up",
  ].filter((x): x is string => typeof x === 'string');
}

/**
 * The "Additional game modes and options" button and what it hides. Closed at first unless something
 * in it is already on (so nobody plays a rule they can't see).
 */
export function OptionsPanel({ active, forceOpen = false, onRules, children }: {
  active: string[];
  forceOpen?: boolean;
  /** Opens the rules guide; called with 'options' for the page on the modes and options. */
  onRules?: (page?: 'options') => void;
  children: ReactNode;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = forceOpen || (userOpen ?? active.length > 0);
  const id = useId();
  return (
    <section className={`experimental ${open ? 'open' : ''}`}>
      <button className="exp-toggle" aria-expanded={open} aria-controls={id} disabled={forceOpen} onClick={() => setUserOpen(!open)}>
        <span className="exp-arrow" aria-hidden="true">{open ? '▾' : '▸'}</span>
        Additional game modes and options
        {active.length > 0 && <span className="exp-count">{active.length} on</span>}
      </button>
      {!open && active.length > 0 && <p className="exp-summary">{active.join(' · ')}</p>}
      {!open && active.length === 0 && <p className="exp-signs" aria-hidden="true">{TWISTS.map((t) => <ModeSign key={t.id} id={t.id} />)}<ModeSign id="extreme" /></p>}
      {open && (
        <div className="exp-body" id={id}>
          <p className="muted small">
            Everything here is off unless you tick it, and it can be combined.
            {onRules && <> <button className="link" onClick={() => onRules('options')}>What they all do, with examples</button></>}
          </p>
          {children}
        </div>
      )}
    </section>
  );
}

const DECKS = [
  ['balanced', 'Balanced', '4 suits of 1–27, 6 Sorcerers, 6 Jesters'],
  ['proportional', 'More specials', '4 suits of 1–26, 8 Sorcerers, 8 Jesters'],
  ['conservative', 'Fewer specials', '4 suits of 1–28, 4 Sorcerers, 4 Jesters'],
] as const;

/** The game modes, deck and length, and changes to the base rules (inside the OptionsPanel). */
export function OptionFields({ settings: s, onChange, playerCount }: Props & { playerCount: number }) {
  const ro = !onChange;
  const set = (patch: Partial<GameSettings>) => onChange?.(patch);
  // How many rounds the chosen deck allows (for the "Rounds" choice).
  let limits: { standard: number; most: number } | null = null;
  let ranks = 13;
  try {
    limits = roundLimits({
      playerCount,
      ...(playerCount === 12 ? { preset: s.preset } : {}),
      ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, rounds: null }),
    });
    ranks = createConfig({ playerCount, ...(playerCount === 12 ? { preset: s.preset } : {}), ...deckOptions({ extraColours: s.extraColours, cardsPerColour: null, rounds: null }) }).deck.maxRank;
  } catch {
    /* not a valid game yet (e.g. too few players) */
  }
  return (
    <>
      <fieldset className="rule-choice modifiers">
        <legend>Game modes</legend>
        <RuleToggle
          title="The Jester's wheel"
          mode="wheel"
          checked={s.wild}
          disabled={ro}
          onChange={(v) => set({ wild: v })}
          on="From round 2, every round has one special rule, drawn when the cards are dealt: half-blind, side bets, the double-edged sword, chaos, or double points. A good way to try them all."
          off="A different special rule every round. Start here to try them all in one game."
        />
        <RuleToggle
          title="Half-blind bidding"
          mode="halfblind"
          checked={s.halfBlind}
          disabled={ro}
          onChange={(v) => set({ halfBlind: v })}
          on="While bidding, half your cards (rounded down, at most 3) lie face down for you, but everyone else can see them, and you see theirs. All cards turn over once the last bid is in."
          off="Bid with half your hand face down, while the others see it."
        />
        <RuleToggle
          title="Teams"
          mode="teams"
          checked={s.teams}
          disabled={ro}
          onChange={(v) => set({ teams: v })}
          on={`You play with the player sitting opposite you (seat 1 with seat ${Math.max(2, Math.floor(playerCount / 2) + 1)}, …). Everyone still bids and scores alone; the team with the highest total wins.${playerCount % 2 ? ` Needs an even number of players (now ${playerCount}).` : ''}`}
          off="Partners sit opposite each other; the team total wins. Even player counts."
        />
        <RuleToggle
          title="Side bets"
          mode="sidebets"
          checked={s.sideBets}
          disabled={ro}
          onChange={(v) => set({ sideBets: v })}
          on="With your bid you may also bet how many tricks one other player wins. It stays secret until the round ends. Right: +10. Wrong: −10."
          off="With your bid, secretly bet on another player's tricks."
        />
        <RuleToggle
          title="Double-edged sword"
          mode="sword"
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
          mode="chaos"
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
        <NumberField label="Cards per colour" value={s.cardsPerColour} usual="Standard" normal={ranks} least={MIN_CARDS_PER_COLOUR} most={MAX_CARDS_PER_COLOUR} disabled={ro}
          onChange={(n) => set({ cardsPerColour: n })} />
        <NumberField label="Rounds" value={s.rounds} usual={s.short && limits ? `Short (${gameLengths(s, playerCount).short})` : `Standard (${limits?.standard ?? '–'})`} normal={limits?.standard ?? 1} least={1} most={limits?.most ?? 1} disabled={ro || !limits}
          onChange={(n) => set(n !== null && n === limits?.standard ? { rounds: null, short: false } : { rounds: n })} />
      </fieldset>
      {playerCount === 12 && (
        <fieldset className="rule-choice">
          <legend>12-player deck (pick one)</legend>
          {DECKS.map(([value, title, desc]) => (
            <label key={value} className={`rule-toggle ${s.preset === value ? 'on' : ''}`}>
              <input type="radio" name="deck-preset" value={value} checked={s.preset === value} disabled={ro} onChange={() => set({ preset: value })} />
              <span className="rule-text">
                <b>{title}</b>
                <span className="rule-desc">{say(desc)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <RuleVariants settings={s} {...(onChange ? { onChange } : {})} />
    </>
  );
}

/** A rough length, to the nearest 5 minutes. */
function minutes(players: number, rounds: number): number {
  return Math.max(5, Math.round(gameMinutes(players, rounds) / 5) * 5);
}

/** Full or short game (NEW-9), on show in every setup screen. A number typed in under "Rounds" wins; then neither is on. */
export function GameLength({ settings: s, onChange, playerCount }: Props & { playerCount: number }) {
  const name = useId();
  let lengths: { full: number; short: number } | null = null;
  try {
    lengths = gameLengths(s, playerCount);
  } catch {
    /* not a game yet (e.g. too few players): the choice is there, without its numbers */
  }
  if (lengths && lengths.short === lengths.full) return null; // a tiny deck: there is nothing to choose
  return (
    <div className="deck-row game-length" role="radiogroup" aria-label="Length">
      {([['Full game', false, lengths?.full], ['Short game', true, lengths?.short]] as const).map(([label, short, rounds]) => {
        const on = s.rounds === null && s.short === short;
        return (
          <label key={label} className={`chip ${on ? 'on' : ''}`}>
            <input type="radio" name={name} checked={on} disabled={!onChange} onChange={() => onChange?.({ short, rounds: null })} />
            <span><b>{label}</b>{rounds !== undefined && <span className="length-desc"> {rounds} rounds, about&nbsp;{minutes(playerCount, rounds)}&nbsp;min</span>}</span>
          </label>
        );
      })}
    </div>
  );
}

/** One line under the settings: the deck and the number of rounds these settings give. */
export function DeckInfo({ playerCount, settings: s }: { playerCount: number; settings: GameSettings }) {
  try {
    const cfg = createConfig({
      playerCount,
      ...(playerCount === 12 ? { preset: s.preset } : {}),
      ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, rounds: chosenRounds(s, playerCount) }),
    });
    const colours = 4 + (cfg.deck.extraSuits?.length ?? 0);
    return (
      <p className="muted">
        {playerCount} players: {cfg.deckSize}-card deck ({colours} colours of 1–{cfg.deck.maxRank}, {say(`${cfg.deck.wizards} Sorcerers, ${cfg.deck.jesters} Jesters`)}) · {cfg.rounds} rounds, about {minutes(playerCount, cfg.rounds)} minutes{cfg.mode === 'expanded' ? ' · big-table deck' : ''}
      </p>
    );
  } catch (e) {
    return <p className="muted">{playerCount < 3 ? 'Games need at least 3 players.' : (e as Error).message}</p>;
  }
}
