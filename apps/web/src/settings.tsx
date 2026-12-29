// What is chosen before a game, alone (solo.tsx) and in the online lobby (online.tsx).
// On show: how long it takes and what is on the table, as values. Behind the "Additional game modes and options" button:
// the modes, deck and length, and changes to the base rules. Read-only without onChange.
//
// Whatever is changed, nothing on the page moves (D-172): every box has the same form, says always the same sentence, and
// what it means now stands below it in one line, "Off" or "On" with a few values. What can't be played is said in one place only,
// beside the Start button (`Problem`).
import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { MAX_CARDS_PER_COLOUR, MIN_CARDS_PER_COLOUR, cardsPerTrick, createConfig, roundLimits } from '@wizard/game-engine';
import type { GameConfig } from '@wizard/game-engine';
import { chosenRounds, deckOptions, gameLengths, gameMinutes } from '@wizard/shared-types';
import type { GameSettings } from '@wizard/shared-types';
import { fromController } from './keys.ts';
import { say } from './art/theme.ts';
import { ModeSign } from './modesign.tsx';
import { SEALED, TWISTS, twist } from './modes.ts';
import type { Twist } from './modes.ts';
import { LessonButton, WatchButton } from './watch.tsx';

type Props = {
  settings: GameSettings;
  /** Omitted: read-only (a player who isn't the host). */
  onChange?: ((patch: Partial<GameSettings>) => void) | undefined;
};
type Count = { playerCount: number };

// ---- the game these settings make ------------------------------------------------------------------------
/** Everything the engine needs. Throws if there is no such game. */
export function configOf(s: GameSettings, playerCount: number, firstDealer = 0): GameConfig {
  return createConfig({
    playerCount,
    ...(playerCount === 12 ? { preset: s.preset } : {}),
    forbidBidSumEqualsHandSize: s.forbidBidSumEqualsHandSize,
    trumpRule: s.trumpRule,
    mayTrumpInsteadOfFollowing: s.mayTrumpInsteadOfFollowing,
    colourAfterWizardLead: s.colourAfterWizardLead,
    ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, decks: s.decks, rounds: chosenRounds(s, playerCount) }),
    modifiers: { halfBlind: s.halfBlind, teams: s.teams, sideBets: s.sideBets, doubleEdge: s.doubleEdge, doubleEdgeOnce: s.doubleEdgeOnce, chaos: s.chaos, wild: s.wild, stacked: s.stacked },
    firstDealer,
  });
}
const orNull = <T,>(make: () => T): T | null => { try { return make(); } catch { return null; } };
/** How many rounds this deck allows. */
const limitsOf = (s: GameSettings, playerCount: number) => orNull(() => roundLimits({ playerCount, ...(playerCount === 12 ? { preset: s.preset } : {}), modifiers: { stacked: s.stacked }, ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, decks: s.decks, rounds: null }) }));

/** Why this can't be played, in one sentence; null: it can. */
export function problemOf(s: GameSettings, playerCount: number): string | null {
  if (playerCount < 3) return 'A game needs at least 3 players.';
  if (s.game === 'extreme') return playerCount > 5 ? 'Sealed Fate is for 3 to 5 players.' : null;
  if (s.teams && playerCount % 2) return `Teams need an even number of players, not ${playerCount}.`;
  const most = limitsOf(s, playerCount)?.most;
  if (most && s.rounds !== null && s.rounds > most) return `This deck is enough for ${most} rounds at most.`;
  try { configOf(s, playerCount); } catch (e) { return `This can't be played: ${(e as Error).message}.`; }
  return null;
}
/** The one place where that is said. It is always there, so that nothing moves when it has something to say. */
export const Problem = ({ children }: { children: ReactNode }) => <p className="setup-problem" role="status">{children}</p>;

/** A rough length, to the nearest 5 minutes. */
const minutes = (players: number, rounds: number, stacked: boolean): number => Math.max(5, Math.round(gameMinutes(players, rounds, cardsPerTrick({ modifiers: { stacked } })) / 5) * 5);
/** "15 rounds · about 35 min"; in narrow windows always on two lines. */
const Length = ({ rounds, more }: { rounds: number; more: string }) => <span className="length-desc"><span>{rounds} {rounds === 1 ? 'round' : 'rounds'}</span><span className="mid"> · </span><span>{more}</span></span>;

/** Sealed Fate by the number of players, as in the engine's createExtremeConfig: that would bring the whole game to the first page (D-107). */
const SEALED_TABLE: Partial<Record<number, { rounds: number; maxRank: number }>> = { 3: { rounds: 6, maxRank: 9 }, 4: { rounds: 4, maxRank: 12 }, 5: { rounds: 5, maxRank: 15 } };

/** A full or a short game (NEW-9), on show in every setup screen. A number typed in under "Rounds" wins; then neither is on. */
export function GameLength({ settings: s, onChange, playerCount }: Props & Count) {
  const name = useId();
  const extreme = s.game === 'extreme';
  const lengths = extreme ? null : orNull(() => gameLengths(s, playerCount));
  return (
    <div className="game-length"><div className="length-ways" role="radiogroup" aria-label="Length">
      {([['Full game', false, extreme ? SEALED_TABLE[playerCount]?.rounds : lengths?.full], ['Short game', true, lengths?.short]] as const).map(([label, short, rounds]) => {
        const on = extreme ? !short : s.rounds === null && s.short === short;
        return (
          <label key={label} className={`chip ${on ? 'on' : ''}`}>
            <input type="radio" name={name} checked={on} disabled={!onChange || extreme || (short && lengths !== null && lengths.short === lengths.full)} onChange={() => onChange?.({ short, rounds: null })} />
            <span><b>{label}</b>{rounds ? <Length rounds={rounds} more={extreme ? '15 cards each' : `about ${minutes(playerCount, rounds, s.stacked)} min`} /> : <span className="length-desc"><span>–</span><span className="mid"> </span><span>–</span></span>}</span>
          </label>
        );
      })}
    </div></div>
  );
}

/** What lies on the table with these settings: always the same six values, in the same places. */
export function GameFacts({ playerCount, settings: s }: Count & { settings: GameSettings }) {
  let facts: [name: string, value: string | number][];
  if (s.game === 'extreme') {
    const c = SEALED_TABLE[playerCount];
    facts = [['Rounds', c?.rounds ?? '–'], ['Cards each', 15], ['Cards', c ? 5 * c.maxRank : '–'], ['Colours', c ? `5, from 1 to ${c.maxRank}` : 5], ['Trump', 'Crimson'], ['Points', 'fewest win']];
  } else {
    const c = orNull(() => configOf({ ...s, teams: false }, playerCount));
    facts = [
      ['Rounds', c?.rounds ?? '–'],
      ['Time', c ? `about ${minutes(playerCount, c.rounds, s.stacked)} min` : '–'],
      ['Cards', c?.deckSize ?? '–'],
      ['Colours', c ? `${4 + (c.deck.extraSuits?.length ?? 0)}, from 1 to ${c.deck.maxRank}` : '–'],
      [say('Sorcerers'), c ? c.deck.wizards * (c.deck.decks ?? 1) : '–'],
      [say('Jesters'), c ? c.deck.jesters * (c.deck.decks ?? 1) : '–'],
    ];
  }
  return <dl className="game-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

// ---- the boxes -------------------------------------------------------------------------------------------
/** A box to tick, always in the same form: its name, what it is, and then what it means now. Room for all of it is there from the start. */
export function OptionBox({ title, what, on, off = '', checked, onChange, mode, big = false }: {
  title: string; what: string;
  /** What it means now: a few words after "On", and after "Off" where the game does something else instead. */
  on: string; off?: string;
  checked: boolean;
  /** Missing: it can't be changed (here, or now). */
  onChange?: ((v: boolean) => void) | undefined;
  /** One of the modes: with its sign, its example and its lesson (D-158). */
  mode?: Twist['id'];
  /** The one mode a game is being set up with. */
  big?: boolean;
}) {
  const now = checked ? on : off;
  return (
    <div className={`opt ${mode ? 'opt-mode' : ''} ${big ? 'opt-big' : ''} ${checked ? 'on' : ''}`} data-option={title}>
      <label className="rule-toggle">
        <input type="checkbox" checked={checked} disabled={!onChange} onChange={(e) => onChange?.(e.target.checked)} />
        {mode && <ModeSign id={mode} />}
        <span className="rule-text">
          <b>{say(title)}</b>
          <span className="rule-desc">{say(what)}</span>
          <span className="rule-now"><b>{checked ? 'On' : 'Off'}</b>{now && ` · ${now}`}</span>
        </span>
      </label>
      {mode && (
        <div className="opt-ways">
          <WatchButton id={mode} of={title}>{big ? 'Watch an example' : 'Watch'}</WatchButton>
          <LessonButton id={mode} of={title}>{big ? 'Play the lesson' : 'Lesson'}</LessonButton>
        </div>
      )}
    </div>
  );
}

/** All there is to choose for Sealed Fate. */
export const SealedOptions = ({ five, onChange }: { five: boolean; onChange?: ((v: boolean) => void) | undefined }) => (
  <OptionBox title="Doomsayer starts at 5" what="Fewer penalty points for the doomsayer, so more players will want to be the one." on="5 points" off="7 points" checked={five} onChange={onChange} />
);

/** What switches a mode on. The big table isn't a rule but a number of players. */
const KEY = { wheel: 'wild', halfblind: 'halfBlind', sidebets: 'sideBets', chaos: 'chaos', sword: 'doubleEdge', teams: 'teams', stacked: 'stacked' } as const;
/** `onPlayers`: alone you choose how many play; in a room it is who comes. */
export function ModeBox({ id, settings: s, onChange, onPlayers, playerCount, big = false }: Props & Count & { id: Twist['id']; onPlayers?: ((n: number) => void) | undefined; big?: boolean }) {
  const t = twist(id)!;
  const same = { mode: id, title: t.name, what: t.line, on: t.on(playerCount), big };
  if (id === 'big') return <OptionBox {...same} off={onPlayers ? '3 to 6 players' : 'needs 7 players'} checked={playerCount > 6} onChange={onPlayers && ((v) => onPlayers(v ? t.seats! : 4))} />;
  const key = KEY[id];
  return <OptionBox {...same} checked={s[key]} onChange={onChange && ((v) => onChange({ [key]: v }))} />;
}

/** A line with something to choose, always in the same form: its name, the field, and what is possible. */
function OptionRow({ label, note, children }: { label: string; note: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="opt-row"><label htmlFor={id}>{label}</label>{children(id)}<span className="muted">{note}</span></div>;
}
/** A number to type in; empty means the usual one. Too low becomes the lowest, too high the highest (D-103). */
function NumberField({ id, value, usual, normal, least, most, disabled, onChange }: { id: string; value: number | null; usual: string; /** The usual one as a number. */ normal: number; least: number; most: number; disabled: boolean; onChange: (n: number | null) => void }) {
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
    <input id={id} className="number-field" type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={text} placeholder={usual} disabled={disabled}
      onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); step(e); }} />
  );
}

/** The four base rules a table may play differently. All off is our game. */
const VARIANTS: readonly { title: string; what: string; on: string; off: string; is: (s: GameSettings) => boolean; set: (v: boolean) => Partial<GameSettings> }[] = [
  { title: 'The dealer picks trump', what: 'When a Sorcerer is turned up, the dealer chooses the trump colour.', on: 'the dealer chooses', off: 'no trump in that round', is: (s) => s.trumpRule === 'standard', set: (v) => ({ trumpRule: v ? 'standard' : 'leadEachTrick' }) },
  { title: "Trump only when you can't follow", what: 'Whoever has the colour that was led may not play trump.', on: 'follow first', off: 'trump at any time', is: (s) => !s.mayTrumpInsteadOfFollowing, set: (v) => ({ mayTrumpInsteadOfFollowing: !v }) },
  { title: 'Any card after a Sorcerer', what: 'When a Sorcerer opens a trick, nobody has to follow a colour.', on: 'everybody is free', off: 'the first colour counts', is: (s) => !s.colourAfterWizardLead, set: (v) => ({ colourAfterWizardLead: !v }) },
  { title: "Bids can't add up", what: 'The last bidder may not make the bids add up to the number of tricks.', on: 'somebody always misses', off: 'every bid is allowed', is: (s) => s.forbidBidSumEqualsHandSize, set: (v) => ({ forbidBidSumEqualsHandSize: v }) },
];

/** Names of the additional modes and options that are switched on. */
export function activeOptions(s: GameSettings, playerCount: number): string[] {
  if (s.game === 'extreme') return [SEALED.name];
  return [
    ...TWISTS.filter((t) => (t.id === 'big' ? playerCount > 6 : s[KEY[t.id]])).map((t) => (t.id === 'stacked' && s.decks > 2 ? `${t.name} (${s.decks})` : t.name)),
    s.extraColours > 0 && (s.extraColours === 1 ? 'Pearl' : 'Pearl & Onyx'),
    s.cardsPerColour !== null && `${s.cardsPerColour} per colour`,
    s.rounds !== null && `${s.rounds} rounds`,
    ...VARIANTS.map((v) => v.is(s) && say(v.title)),
  ].filter((x): x is string => typeof x === 'string');
}

/**
 * The "Additional game modes and options" button and what it hides. Closed at first unless something in it is already on
 * (so nobody plays a rule they can't see); `seen`: that one stands above, where it is seen.
 */
export function OptionsPanel({ active, seen, forceOpen = false, children }: { active: string[]; seen?: string | undefined; forceOpen?: boolean; children: ReactNode }) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const [atFirst] = useState(() => active.some((name) => name !== seen));
  const open = forceOpen || (userOpen ?? (atFirst || (!seen && active.length > 0)));
  const id = useId();
  return (
    <section className={`experimental ${open ? 'open' : ''}`}>
      <button className="exp-toggle" aria-expanded={open} aria-controls={id} disabled={forceOpen} onClick={() => setUserOpen(!open)}>
        <span className="exp-arrow" aria-hidden="true">{open ? '▾' : '▸'}</span>
        Additional game modes and options
        <span className={`exp-count ${active.length ? '' : 'none'}`}>{active.length} on</span>
      </button>
      {!open && <p className="exp-summary">{active.length > 0 ? active.join(' · ') : <span className="exp-signs" aria-hidden="true">{TWISTS.map((t) => <ModeSign key={t.id} id={t.id} />)}</span>}</p>}
      {open && <div className="exp-body" id={id}>{children}</div>}
    </section>
  );
}

/** The game modes, deck and length, and changes to the base rules (inside the OptionsPanel). `without`: this mode stands above already. */
export function OptionFields({ settings: s, onChange, onPlayers, playerCount, without }: Props & Count & { onPlayers?: ((n: number) => void) | undefined; without?: Twist['id'] | undefined }) {
  const limits = limitsOf(s, playerCount);
  const ranks = orNull(() => createConfig({ playerCount, ...(playerCount === 12 ? { preset: s.preset } : {}), ...deckOptions({ extraColours: s.extraColours, cardsPerColour: null, decks: s.decks, rounds: null }) }).deck.maxRank);
  const same = { settings: s, onChange, onPlayers, playerCount };
  return (
    <>
      <fieldset className="opts">
        <legend>Game modes</legend>
        {TWISTS.filter((t) => t.id !== without).map((t) => <ModeBox key={t.id} id={t.id} {...same} />)}
        <OptionBox title="Sword: only once each" what="With the double-edged sword: nobody's bid may be changed twice in a round." on="once per player" off="as often as they like"
          checked={s.doubleEdgeOnce} onChange={s.doubleEdge && onChange ? (v) => onChange({ doubleEdgeOnce: v }) : undefined} />
      </fieldset>
      <fieldset className="opts">
        <legend>Change a base rule</legend>
        {VARIANTS.map(({ is, set, ...v }) => <OptionBox key={v.title} {...v} checked={is(s)} onChange={onChange && ((to) => onChange(set(to)))} />)}
      </fieldset>
      <fieldset className="opts opt-rows">
        <legend>Deck and length</legend>
        <OptionRow label="Extra colours" note="up to 2">
          {(id) => (
            <select id={id} value={s.extraColours} disabled={!onChange} onChange={(e) => onChange?.({ extraColours: Number(e.target.value) })}>
              {['None', 'Pearl', 'Pearl & Onyx'].map((name, n) => <option key={name} value={n}>{name}</option>)}
            </select>
          )}
        </OptionRow>
        <OptionRow label="Cards per colour" note={`${MIN_CARDS_PER_COLOUR} to ${MAX_CARDS_PER_COLOUR}`}>
          {(id) => <NumberField id={id} value={s.cardsPerColour} usual={`Usual${ranks ? ` (${ranks})` : ''}`} normal={ranks ?? 13} least={MIN_CARDS_PER_COLOUR} most={MAX_CARDS_PER_COLOUR} disabled={!onChange} onChange={(n) => onChange?.({ cardsPerColour: n })} />}
        </OptionRow>
        <OptionRow label="Rounds" note={`1 to ${limits?.most ?? '–'}`}>
          {(id) => (
            <NumberField id={id} value={s.rounds} usual={s.short && limits ? `Short (${gameLengths(s, playerCount).short})` : `Usual${limits ? ` (${limits.standard})` : ''}`} normal={limits?.standard ?? 1} least={1} most={limits?.most ?? 1} disabled={!onChange || !limits}
              onChange={(n) => onChange?.(n !== null && n === limits?.standard ? { rounds: null, short: false } : { rounds: n })} />
          )}
        </OptionRow>
        <OptionRow label="Decks" note="if stacked">
          {(id) => (
            <select id={id} value={s.stacked ? s.decks : 1} disabled={!onChange || !s.stacked} onChange={(e) => onChange?.({ decks: Number(e.target.value) })}>
              {!s.stacked && <option value={1}>One</option>}
              <option value={2}>Two</option><option value={3}>Three</option>
            </select>
          )}
        </OptionRow>
        <OptionRow label="Special cards" note="12 players">
          {(id) => (
            <select id={id} value={playerCount === 12 ? s.preset : 'balanced'} disabled={!onChange || playerCount !== 12} onChange={(e) => onChange?.({ preset: e.target.value as GameSettings['preset'] })}>
              {([['balanced', 'Usual (6 and 6)'], ['proportional', 'More (8 and 8)'], ['conservative', 'Fewer (4 and 4)']] as const).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          )}
        </OptionRow>
      </fieldset>
    </>
  );
}
