// The in-game screen layout shared by the classic table (table.tsx) and Sealed Fate (extreme.tsx):
//
// Phones on their side have the same four, laid out flatter: lowLayout, low.css (D-141). Low windows on a computer show the big table smaller (D-174).
//
//   top bar     round · trump chip · bid meter · mode badges · scoreboard, sound, Rules, Menu
//   arena       the table: everybody at its edge with their card in front of them (big rounds on phones: a strip of seat chips)
//   action bar  turn wheel + prompt + controls, in the middle of the table (short screens and lessons: a row below it)
//   hand dock   your cards in one overlapping row
//
// The whole screen is one viewport (no page scroll); see docs/DESIGN.md for the grid and the maths.
import { Tip } from './ruletips.tsx';
import { useTipState } from './tipstate.ts';
import type { Badge } from './ruletips.tsx';
import { useKeys } from './keys.ts';
import { leaveBehind, useFromHand } from './feel.ts';
import { rectOf } from './rect.ts';
import { LOW_QUERY, lowText, tableScale, textScale } from './scale.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lowLayout, phoneCards, phoneLayout, ringLayout, tableEllipse, TILT } from './tablelayout.ts';
import type { Ellipse, Place, Words } from './tablelayout.ts';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { Card, PlayedCard, Suit } from '@wizard/game-engine';
import { Sprite, SuitIcon, SUIT_NAME, suitVars } from './art/Pixel.tsx';
import { BOT_ICON } from './art/data.ts';
import { LivingCard } from './art/LivingCard.tsx';
import { setMusicScene } from './fx/audio.ts';
import { PixelCard, cardName } from './art/PixelCard.tsx';
import { reducedMotion } from './art/motion.ts';

/** Marks the page as a game screen (full viewport, no page scroll) while a table is mounted. */
export function useGameScreen(): void {
  useLayoutEffect(() => bodyClass('game-screen'), []);
}

// The tutorial can be open on top of a running game: two tables at once. The body classes and the table music go only
// when the last one leaves.
const classCount: Record<string, number> = {};
export function bodyClass(name: string): () => void {
  classCount[name] = (classCount[name] ?? 0) + 1;
  document.body.classList.add(name);
  return () => { if (--classCount[name]! === 0) document.body.classList.remove(name); };
}
let tables = 0;
/** At a table the calmer "thinking" music plays. Returns how to leave it. */
export function atTable(): () => void {
  tables++;
  setMusicScene('game');
  return () => { if (--tables === 0) setMusicScene('menu'); };
}

/** The page title as the app sets it (index.html). */
const BASE_TITLE = typeof document !== 'undefined' ? document.title : "Jester's Gambit";

/**
 * Online: while it is your turn and the tab is in the background, the tab title says so
 * ("● Your turn — Jester's Gambit"); it goes back as soon as you look or the turn passes.
 */
export function useTurnTitle(myTurn: boolean, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const update = () => {
      document.title = myTurn && document.hidden ? `● Your turn — ${BASE_TITLE}` : BASE_TITLE;
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      document.title = BASE_TITLE;
    };
  }, [myTurn, enabled]);
}

// ---- seat placement -------------------------------------------------------------------------
// Who sits where, in turn order from you: the player after you is on your left, as at a real table. The places
// themselves, in px, come from tablelayout.ts.

export type Spot = {
  /** Seats after you in turn order: 0 = you, 1 = next, … */
  k: number;
};

/** Every player's spot, by id. `meId` is you (or nobody: the first seat sits at the bottom). */
export function seatSpots(ids: string[], meId: string | null): Map<string, Spot> {
  const me = Math.max(0, ids.indexOf(meId ?? ''));
  return new Map(ids.map((id, i) => [id, { k: (i - me + ids.length) % ids.length }]));
}

/** CSS variables for a seat: its place at the table (useSeating) and its order in the chip strip (phones). */
export function seatVars(spot: Spot | undefined, n: number, place?: Place): CSSProperties {
  if (!spot) return {};
  return { '--k': spot.k === 0 ? n : spot.k, ...(place ? { '--x': `${place.x}px`, '--y': `${place.y}px`, '--card-x': `${place.cx - place.x}px`, '--card-y': `${place.cy - place.y}px` } : {}) } as CSSProperties;
}

/** Tables narrower than this (tablets) have smaller plates: the same as `max-width: 1100px` in styles.css. */
const NARROW = 1070;

export type Seating = {
  /** Null: no plates around the table (phones with 6 or more players: a strip of chips above it). */
  places: Map<string, Place> | null;
  /** Where the played cards lie. Null: in rows (the shortest screens). */
  cards: Map<string, Place> | null;
  table: Ellipse | null;
  /** For the table's element: where the words go, and the plates' size on phones. */
  vars?: CSSProperties;
  /** Phones on their side with many players: narrow plates without the shield. */
  slim?: boolean;
  /** Phones on their side with few players: everybody's card lies beside their plate. */
  beside?: boolean;
  /** Small tables: the cards need the turn wheel's room (class `wheel-away`); plates and prompt say whose turn it is. */
  wheelAway?: boolean;
};
/**
 * Who sits where, measured from the arena; it changes only with the window and the number of players.
 * `apart`: the words are not on the table, but in a row of their own between table and hand.
 * `low`: the flat layout for phones on their side; `talk` when somebody speaks there (lessons).
 */
export function useSeating(arena: RefObject<HTMLElement | null>, spots: Map<string, Spot>, compact: boolean, apart: boolean, low: false | 'play' | 'talk', plate: { w: number; h: number; /** What only your own plate has, and how wide it is (a fight, D-197): the others' are narrower by that. */ shield?: number; /** Its height on phones. */ phone: number; /** The question is high, and what the others have must stay in sight above it: where the table is lower than this, their plates go up. */ high?: number }): Seating {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const el = arena.current;
    if (!el) return;
    const game = el.closest<HTMLElement>('.table.game')!;
    const bar = game.querySelector<HTMLElement>('.actionbar');
    const measure = () => {
      const chips = el.querySelector<HTMLElement>('.seats');
      const bars = apart || !bar ? null : getComputedStyle(bar);
      const next = {
        w: el.clientWidth, h: el.clientHeight, below: game.offsetHeight - el.offsetTop - el.offsetHeight + 12,
        words: bars ? parseFloat(bars.minHeight) || 0 : 0,
        wheel: bars ? parseFloat(bars.gridTemplateRows) || 0 : 0,
        chips: el.classList.contains('strip') && chips ? chips.offsetHeight + 6 : 0,
        s: low ? lowText(window.innerHeight) : tableScale(window.innerWidth, window.innerHeight),
      };
      setBox((b) => (b && (Object.keys(next) as (keyof typeof next)[]).every((k) => b[k] === next[k]) ? b : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // The strip of chips comes and goes with this very layout: its height is known only afterwards.
    const chips = el.querySelector('.seats');
    if (chips) ro.observe(chips);
    return () => ro.disconnect();
  }, [arena, spots.size, compact, apart, low]);
  // Worked out once for a window and a number of players, not for every card.
  const { w: plateW, h: plateH, phone, high = 0, shield = 0 } = plate;
  const n = spots.size;
  const l = useMemo(() => (box?.w ? layOut(n, box, compact, low, { w: plateW, h: plateH, phone, high, shield }) : null), [n, box, compact, low, plateW, plateH, phone, high, shield]);
  if (!l) return { places: null, cards: null, table: null };
  const ids = [...spots].sort((a, b) => a[1].k - b[1].k).map(([id]) => id);
  const of = (places: Place[] | null) => places && new Map(ids.map((id, i) => [id, places[i]!]));
  return { ...l, places: of(l.places), cards: of(l.cards) };
}
/** Cards smaller than this are hard to read: then the turn wheel goes. */
const SMALLEST = 0.24;
type Box = { w: number; h: number; below: number; /** The height kept for the words, with the turn wheel. */ words: number; /** The turn wheel's part of it. */ wheel: number; /** The strip of chips. */ chips: number; s: number };
function layOut(n: number, { w, h, below, words, wheel, chips, s }: Box, compact: boolean, low: false | 'play' | 'talk', plate: { w: number; h: number; phone: number; high: number; shield: number }): { places: Place[] | null; cards: Place[] | null; table: Ellipse; vars?: CSSProperties; wheelAway?: boolean; slim?: boolean; beside?: boolean } {
  const vars = (at: Words, more: object = {}) => ({ '--words-b': `${at.bottom}px`, '--words-w': `${at.w}px`, '--words-wide': `${at.wide}px`, ...more }) as CSSProperties;
  if (low) {
    // The plates' text has a least size, so they can't get lower than two lines of it. In a fight these lines are close together (fight.css): the life bars have taken the room.
    const l = lowLayout(n, w, h, below, { w: plate.w * s, h: Math.max(plate.shield ? 37 : 48, plate.h * s - (plate.shield ? 12 : 0)), shield: plate.shield * s }, { w: 118 * s, h: Math.min(plate.phone * 0.9, 56) }, s, low === 'talk', plate.high);
    const px = (v: number) => `${v.toFixed(1)}px`;
    return { places: l.places, cards: l.places, table: l.table, slim: l.slim, beside: l.beside, vars: vars(l.words, { '--words-w': '100%', '--words-wide': '100%', '--plate-me': px(l.row.plate), '--plate-w': px(l.plate.w), '--plate-h': px(l.plate.h), '--row-h': px(l.row.h), '--wheel-w': px(l.row.wheel), '--me-w': px(l.row.me), '--me-w-bidding': px(l.row.meBidding) }) };
  }
  if (!compact) {
    const t = textScale(s);
    // A low window is a big one made smaller, not a narrow one. The notes on a plate (a third line: from 70 px) are the smallest words there are and don't shrink any more.
    const narrow = w / Math.min(1, s) < NARROW;
    const lay = (high: number) => ringLayout(n, w, h, below, { w: (narrow ? Math.min(plate.w, 172) : plate.w) * t, shield: plate.shield * t, h: plate.h * t + (plate.h > 70 ? Math.max(0, 1 - t) * 16 : 0) }, s, high ? { w: (narrow ? 520 : 640) * t, h: high } : null);
    let l = lay(words);
    const wheelAway = words > 0 && l.zoom < SMALLEST * s;
    if (wheelAway) l = lay(words - wheel);
    return { places: l.places, cards: l.places, table: l.table, vars: vars(l.words), wheelAway };
  }
  if (n <= 5 && w < 700 && h - words >= (words ? 200 : 280)) {
    const l = phoneLayout(n, w, h, below, plate.phone, words);
    return { places: l.places, cards: l.places, table: l.table, vars: vars(l.words, { '--plate-w': `${l.plateW}px`, '--plate-h': `${plate.phone}px` }) };
  }
  const table = tableEllipse(w, h, below, chips ? chips - 4 : 60, w < 700);
  if (!words) return { places: null, cards: null, table };
  const l = phoneCards(n, w, h - chips, words);
  return { places: null, cards: l.places, table, vars: vars(l.words) };
}

export function useLowWindow(): boolean {
  return useMedia(LOW_QUERY);
}

/** Narrow windows, and small ones that are not wide: seats as a strip of chips (keep in step with styles.css). */
export const COMPACT_QUERY = '(max-width: 699px) and (max-aspect-ratio: 1299/1000), (max-height: 520px) and (max-aspect-ratio: 1299/1000)';
export function useCompactLayout(): boolean {
  return useMedia(COMPACT_QUERY);
}
function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const check = () => setOn(mq.matches);
    check();
    mq.addEventListener('change', check);
    return () => mq.removeEventListener('change', check);
  }, [query]);
  return on;
}

/** Screens with hardly any height: the words get a row of their own below the table (keep in step with styles.css). */
const SHORT_QUERY = '(max-height: 520px) and (max-aspect-ratio: 1299/1000)';
export function useShortScreen(): boolean {
  return useMedia(SHORT_QUERY);
}

/**
 * The action bar has a fixed place (D-085): the table never moves for it. What needs more room than that grows upwards
 * over the table (class "over"), as far as the top bar and no further (`max-height` in styles.css, D-127). A panel that
 * is higher than that gets the turn wheel's room and lies down on your hand ("tight"); if that isn't enough either, it scrolls.
 */
export function useBarOverflow(bar: RefObject<HTMLElement | null>): void {
  const again = useRef<() => void>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const check = () => {
      const game = el.parentElement!;
      const main = el.querySelector<HTMLElement>('.action-main');
      const panel = el.querySelector<HTMLElement>(PANELS);
      const arena = game.querySelector<HTMLElement>('.arena');
      if (main && arena) {
        const css = getComputedStyle(el);
        const least = parseFloat(css.minHeight) || 0;
        // Phones on their side: a boss battle's lives lie at the top of the arena.
        const lives = game.querySelector('.battle-bar')?.getBoundingClientRect().bottom ?? 0;
        const has = arena.offsetHeight - Math.max(0, lives - arena.getBoundingClientRect().top) + (game.classList.contains('apart') ? least : -(parseFloat(game.style.getPropertyValue('--words-b')) || 0));
        // Its height if nothing had to scroll: the same whether it is tight or not.
        const needs = main.scrollHeight + main.offsetHeight - main.clientHeight + (panel ? panel.scrollHeight - panel.clientHeight : 0);
        const slot = el.querySelector<HTMLElement>('.wheel-slot');
        el.classList.toggle('tight', needs + (slot ? parseFloat(getComputedStyle(slot).height) || 0 : 0) > has);
      }
      for (const box of [main, panel]) if (box) moreHints(box);
      el.classList.toggle('over', el.offsetHeight > parseFloat(getComputedStyle(el).minHeight) + 2);
      // A tall panel (side bets, many bids) can push the turn wheel up to the plates: then it stays away.
      // Measured by its place: the wheel itself may turn up only later.
      const slot = el.querySelector('.wheel-slot')?.getBoundingClientRect();
      const half = slot ? Math.min(slot.width, 520 * (Number(getComputedStyle(document.documentElement).getPropertyValue('--s-text')) || 1)) / 2 : 0;
      const wheel = slot && { left: slot.left + slot.width / 2 - half, right: slot.left + slot.width / 2 + half, top: slot.top, bottom: slot.bottom };
      const plates = [...(el.parentElement?.querySelectorAll('.arena.ring .seat') ?? [])].map((p) => p.getBoundingClientRect());
      el.classList.toggle('high', !!wheel && plates.some((p) => p.left < wheel.right && p.right > wheel.left && p.top < wheel.bottom && p.bottom > wheel.top));
    };
    check();
    again.current = check;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    // What scrolls in it changes from move to move; `scroll` doesn't bubble, but it can be caught on its way down.
    const scrolled = (e: Event) => moreHints(e.target as HTMLElement);
    el.addEventListener('scroll', scrolled, { passive: true, capture: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', scrolled, true); };
  }, [bar]);
  // A panel that is as high as it can be doesn't change its size when something is added to it.
  useLayoutEffect(() => again.current?.());
}
/** What gives way in a panel that is too high: this part scrolls, while the question above and the bids below it stay. */
const PANELS = '.side-bet, .de-panel, .xpredict';

/** Marks where a box that scrolls has more to show: it fades at that edge (styles.css). */
function moreHints(box: HTMLElement): void {
  const more = box.scrollHeight > box.clientHeight + 1;
  box.classList.toggle('more-up', more && box.scrollTop > 2);
  box.classList.toggle('more-down', more && box.scrollTop + box.clientHeight < box.scrollHeight - 2);
}

/**
 * On phones the seats are a scrolling strip of chips. It snaps to whole chips, fades at an edge
 * where more chips hide, and keeps the active chip in view with its left neighbour before it, so
 * the strip never starts with a chip cut in half.
 */
export function useActiveChipInView(strip: RefObject<HTMLElement | null>, activeId: string | null): void {
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const edges = () => {
      const more = el.scrollWidth > el.clientWidth + 1;
      el.classList.toggle('more-left', more && el.scrollLeft > 2);
      el.classList.toggle('more-right', more && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    };
    edges();
    el.addEventListener('scroll', edges, { passive: true });
    const ro = new ResizeObserver(edges);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', edges);
      ro.disconnect();
    };
  }, [strip]);
  useEffect(() => {
    const el = strip.current;
    if (!el || !activeId || el.scrollWidth <= el.clientWidth + 1) return;
    // The chips' visual order (CSS order), left to right.
    const chips = [...el.querySelectorAll<HTMLElement>('[data-seat]')].sort((a, b) => a.offsetLeft - b.offsetLeft);
    const i = chips.findIndex((c) => c.dataset.seat === activeId);
    const chip = chips[i];
    if (!chip) return;
    const pad = chips[0]!.offsetLeft;
    let left = (chips[i - 1] ?? chip).offsetLeft - pad;
    if (chip.offsetLeft + chip.offsetWidth - left > el.clientWidth) left = chip.offsetLeft - pad;
    left = Math.min(left, el.scrollWidth - el.clientWidth);
    el.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [strip, activeId]);
}

// ---- top bar ---------------------------------------------------------------------------------

export function TopBar({ round, rounds, title, children, badges, menu }: {
  round: number;
  rounds: number;
  /** Instead of "Round 3 / 20" (the tutorial). */
  title?: string;
  /** Chips after the round: trump, bid meter, … */
  children?: ReactNode;
  badges?: readonly Badge[];
  /** The buttons on the right: scoreboard, sound, Rules, Menu (GameMenu). */
  menu: ReactNode;
}) {
  const bar = useRef<HTMLElement>(null);
  useOneLine(bar, round);
  return (
    <header className="bar topbar" ref={bar}>
      <span className="round">{title ?? `Round ${round} / ${rounds}`}</span>
      {children}
      {badges && badges.length > 0 && <ModeBadges badges={badges} />}
      {menu}
    </header>
  );
}

/**
 * The top bar has one line (D-141). What doesn't fit is said more shortly, step by step (`data-short`, styles.css): without the
 * names of the teams' players, then with all modes but one behind "+N", then without the words "over" and "under", without
 * the words on the buttons, without the name of the trump colour, without the modes and with only a letter for each team, and at last with narrower buttons and scores of the teams that scroll. It gets longer again only with a new round or another
 * window, so that nothing jumps during a round. Narrow windows have two lines and rules of their own.
 */
function useOneLine(bar: RefObject<HTMLElement | null>, round: number): void {
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    let k = 0;
    const steps = () => { el.dataset['short'] = Array.from({ length: k }, (_, i) => i + 1).join(' '); };
    const fit = () => {
      if (matchMedia(COMPACT_QUERY).matches) k = 0;
      steps();
      while (!matchMedia(COMPACT_QUERY).matches && k < 7 && el.scrollWidth > el.clientWidth) { k++; steps(); }
    };
    const start = () => { k = 0; fit(); };
    start();
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; start(); } });
    ro.observe(el);
    const mo = new MutationObserver(fit);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    let live = true;
    void document.fonts?.ready.then(() => { if (live) start(); });
    return () => { live = false; ro.disconnect(); mo.disconnect(); };
  }, [bar, round]);
}

/** The special modes in play. Where they don't all fit, the first one and a "+N" chip that opens the rest. */
function ModeBadges({ badges }: { badges: readonly Badge[] }) {
  const [open, setOpen] = useState(false);
  const one = (b: Badge) => <Tip key={b.label} className="mod-badge" tips={b.tips}>{b.label}</Tip>;
  return (
    <span className={`mod-badges ${open ? 'open' : ''}`}>
      {badges.slice(0, 1).map(one)}
      {badges.length > 1 && <span className="mod-rest">{badges.slice(1).map(one)}</span>}
      {badges.length > 1 && (
        <button className="mod-more" aria-expanded={open} aria-label={open ? 'Show fewer modes' : `Show all ${badges.length} modes`}
          onClick={() => setOpen(!open)}>
          {open ? '−' : `+${badges.length - 1}`}
        </button>
      )}
    </span>
  );
}

/**
 * Trump at the top left: a small picture of the turned-up card and the name of its colour (D-083). Hover, focus or tap shows the whole card and why
 * it is trump.
 */
export function TrumpChip({ suit, card, said = false, label, why, roundKey }: {
  suit: Suit | null;
  card: Card | null;
  /** Somebody said the colour, whatever the card was: then the card would only mislead. */
  said?: boolean;
  /** Shown instead of a suit name, e.g. "No trump". */
  label?: string;
  why?: string | null;
  roundKey: string | number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const { open, close, toggle, chip } = useTipState((n) => !!ref.current?.contains(n));
  useEffect(close, [roundKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = suit ? SUIT_NAME[suit] : (label ?? 'No trump');
  return (
    <span className={`trump-chip-wrap ${open ? 'open' : ''}`} ref={ref} {...chip}>
      <button className="trump-chip" aria-expanded={!!open} aria-label={`Trump: ${name}. ${card ? 'Show the trump card' : 'Details'}`}
        style={suit ? suitVars(suit) : undefined} onClick={toggle}>
        <span className="trump-chip-label" aria-hidden="true">Trump</span>
        {card && !said ? <span className="cardwrap trump-pic" key={`${roundKey}-${card.id}`} aria-hidden="true"><PixelCard card={card} /></span> : !suit && <span className="mcard none" aria-hidden="true">–</span>}
        {suit && <SuitIcon suit={suit} size={18} />}
        <span className="trump-name">{name}</span>
      </button>
      <span className="trump-pop" role="tooltip">
        {card ? (
          <span className="cardwrap trump-card" role="img" aria-label={cardName(card)} title={cardName(card)}><PixelCard card={card} /></span>
        ) : (
          <span className="trump-empty">No card</span>
        )}
        <span className="trump-pop-name" style={suit ? suitVars(suit) : undefined}>
          {suit && <SuitIcon suit={suit} size={18} />} {name}
        </span>
        {why && <span className="trump-why">{why}</span>}
      </span>
    </span>
  );
}

// ---- seats -----------------------------------------------------------------------------------

/** A small robot head; its label says the level ("BOT · MEDIUM"), "BOT PLAYING", or in a ranked match the rating ("BOT · 1200"). */
export function BotBadge({ tag }: { tag: string }) {
  const standIn = /PLAYING/i.test(tag);
  const rating = /^BOT · (\d+)$/.exec(tag)?.[1];
  if (rating) return <span className="seat-tag rating bot" title="Bot, with its rating" aria-label={`Bot, rating ${rating}`} role="img"><Sprite rows={BOT_ICON} smooth />{rating}</span>;
  if (/^\d+$/.test(tag)) return <span className="seat-tag rating" title="Rating" aria-label={`Rating ${tag}`} role="img">{tag}</span>;
  if (tag === 'BOSS' || tag === 'HEAD') return <span className="seat-tag boss">{tag.toLowerCase()}</span>;
  return (
    <span className={`seat-tag ${standIn ? 'stand-in' : ''}`} role="img" aria-label={tag} title={tag}>
      <Sprite rows={BOT_ICON} smooth />
      {standIn && <span aria-hidden="true">bot</span>}
    </span>
  );
}

/**
 * Bid and tricks as pips: ● won (toward the bid), ○ still needed, ✕ won beyond the bid.
 * More than six: "won/bid" as text. Screen readers get "bid 2, won 1".
 */
export function BidPips({ bid, won }: { bid: number | null; won: number }) {
  const text = <span className="sr-only">{bid === null ? 'no bid yet' : `bid ${bid}`}, won {won}</span>;
  if (bid === null) {
    return <span className="pips">{text}<span className="pips-wait" aria-hidden="true">{won ? `won ${won}` : 'bidding…'}</span></span>;
  }
  const n = Math.max(bid, won);
  const many = n > 6;
  return (
    <span className={`pips ${many ? 'many' : ''}`} title={`Bid ${bid}, won ${won}`}>
      {text}
      <span className="pips-num" aria-hidden="true">{won}/{bid}</span>
      {!many && (
        <span className="pips-row" aria-hidden="true">
          {n === 0 ? <span className="pips-zero">bid 0</span> : Array.from({ length: n }, (_, i) => (
            <i key={i} className={`pip ${i < Math.min(bid, won) ? 'won' : i < bid ? 'need' : 'over'}`} />
          ))}
        </span>
      )}
    </span>
  );
}

// ---- trick -----------------------------------------------------------------------------------

/** A small, steady tilt per card (−7° … 7°), so the pile looks dropped rather than lined up. */
function tilt(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 15) - 7;
}

/**
 * The played cards. Each stands beside its player's name plate, in front of the table, and is as big as it is near.
 * It flies in from its player (yours from your hand) and, when the trick is over, away to the winner: into the distance
 * or towards you. Without places (phones, many players) they are centred rows with names.
 */
/** A played card has slid in from its seat after this long; then its character comes to life. */
export const CARD_LAND_MS = 420;
/**
 * A finished trick is decided for the eye this long after its last card was played: the card has landed. The gold frame, the
 * tag and the words change then, all three at once (D-096).
 */
export const TRICK_SAID_MS = CARD_LAND_MS + 130;

/** Two cards from everybody (stacked decks, EX10): smaller, and one lying half over the other, in the place of one card. */
const PAIR = { size: 0.76, x: 0.14 * 158, y: 0.1 * 224 };

export function TrickCards({ cards, places, you, winner, leading, sweeping, nameOf, pairs = false }: {
  cards: PlayedCard[];
  places: Map<string, Place> | null;
  /** Your seat: it is the one in front. */
  you: string | null;
  winner: string | null;
  /** The id of the card that would win if the trick ended now: it carries the "Winning" tag. */
  leading: string | null;
  sweeping: boolean;
  nameOf: (id: string) => string;
  /** Everybody plays two cards to a trick. */
  pairs?: boolean;
}) {
  const w = winner ? places?.get(winner) : undefined;
  const best = useLeadingCard(leading, cards.length, winner !== null);
  return (
    <div className={`trick-cards ${places ? 'placed' : ''} ${pairs ? 'pairs' : ''} ${sweeping ? 'sweep' : ''}`}>
      {cards.map((pc, i) => {
        const at = places?.get(pc.playerId);
        const second = pairs && cards.findIndex((c) => c.playerId === pc.playerId) < i;
        const covered = pairs && cards.findLastIndex((c) => c.playerId === pc.playerId) > i;
        const side = second ? 1 : -1;
        const s = at && pairs ? { ...at, z: at.z * PAIR.size, cx: at.cx + side * PAIR.x * at.z, cy: at.cy + side * PAIR.y * at.z } : at;
        const mine = pc.playerId === you;
        const style = s
          ? ({
              '--x': `${s.cx}px`, '--y': `${s.cy}px`, '--cz': Math.max(0.1, s.z), // never 0: a card with `zoom: 0` is drawn in its full size
              '--rot': `${(tilt(pc.card.id) / 7) * TILT}deg`, zIndex: Math.round(s.cy),
              // Where it comes from: its player, small and far away; yours, big, from your hand.
              '--fx': mine ? '0px' : `${(s.x - s.cx) * 0.9}px`, '--fy': mine ? `${216 * s.z * 1.15}px` : `${s.y - s.cy - 34 * s.z}px`, '--fs': mine ? 1.5 : 0.34,
              ...(w ? { '--wx': `${w.x - s.cx}px`, '--wy': `${(winner === you ? w.cy + 60 : w.y) - s.cy}px`, '--ws': winner === you ? 1.25 : 0.28 } : {}),
            } as CSSProperties)
          : ({ '--rot': `${tilt(pc.card.id)}deg` } as CSSProperties);
        return (
          <Played key={pc.card.id} pc={pc} mine={mine} look={`${winner === pc.playerId && (!pairs || best === pc.card.id) ? 'won' : best === pc.card.id ? 'best' : ''} ${covered ? 'covered' : ''}`} style={style}>
            <span className="card-shadow" aria-hidden="true" />
            <span className="cardwrap" role="img" aria-label={`${cardName(pc.card)}${best === pc.card.id ? ', winning' : ''}`}>
              <LivingCard card={pc.card} delay={CARD_LAND_MS - 60} fx />
            </span>
            <figcaption>{nameOf(pc.playerId)}</figcaption>
          </Played>
        );
      })}
      {best && <WinningTag card={best} count={cards.length} final={winner !== null && cards.find((c) => c.card.id === best)?.playerId === winner} />}
    </div>
  );
}

/** A card on the table. Yours comes from where it lay in your hand (feel.ts). */
function Played({ pc, mine, look, style, children }: { pc: PlayedCard; mine: boolean; look: string; style: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const from = useFromHand(ref, pc.card.id, mine);
  return <figure ref={ref} data-card={pc.card.id} data-by={pc.playerId} className={`${look} ${mine ? 'mine' : ''} ${from ? 'from-hand' : ''}`} style={{ ...style, ...from }}>{children}</figure>;
}

/** How long after card number `count` was played the table shows that it is ahead: it has landed and struck. */
export const leadsAfter = (count: number) => CARD_LAND_MS + (count > 1 ? 380 : 120);

/** The card that is ahead, as the table should show it: a new one only once it has landed and struck. */
function useLeadingCard(id: string | null, count: number, over: boolean): string | null {
  const [best, setBest] = useState<string | null>(null);
  useEffect(() => {
    if (id === best) return;
    const t = setTimeout(() => setBest(id), leadsAfter(count));
    return () => clearTimeout(t);
  }, [id, best, count]);
  return id === null ? null : over ? id : best;
}

/** The gold tag on the card that is ahead (D-081). There is only one: it jumps to the next card when that one takes over. */
function WinningTag({ card, count, final }: { card: string; count: number; final: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [there, setThere] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent as HTMLElement | null;
    const target = box?.querySelector<HTMLElement>(`[data-card="${card}"] .cardwrap`);
    if (!el || !box || !target) return;
    const place = () => {
      const fig = target.closest<HTMLElement>('figure')!;
      if (box.classList.contains('placed')) {
        // Where the card will stand, also while it is still in the air (its place is its middle).
        el.style.left = `${fig.offsetLeft}px`;
        // On the card's lower edge, where it covers nobody's plate and no character's face. Not where the player's name is there.
        const low = !!box.closest('.arena.ring');
        el.classList.toggle('low', low);
        el.style.top = `${fig.offsetTop + (low ? 0.5 : -0.5) * fig.offsetHeight}px`;
        el.classList.toggle('small', fig.offsetWidth < 66);
        return;
      }
      const b = box.getBoundingClientRect();
      const t = rectOf(target);
      if (!t.width) return;
      el.style.left = `${t.left + t.width / 2 - b.left - box.clientLeft}px`;
      el.style.top = `${t.top - b.top - box.clientTop}px`;
      el.classList.toggle('small', t.width < 66);
    };
    place();
    setThere(true); // from now on it moves, instead of appearing somewhere else
    const ro = new ResizeObserver(place);
    ro.observe(box);
    const t = setTimeout(place, CARD_LAND_MS + 120); // a new card may push the others aside (phones)
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [card, count]);
  return (
    <span className={`winning-tag ${there ? 'there' : ''} ${final ? 'final' : ''}`} ref={ref} aria-hidden="true">
      <span className="winning-in" key={card}><i>★</i><span>{final ? 'Wins!' : 'Winning'}</span></span>
    </span>
  );
}

// ---- overlay -----------------------------------------------------------------------------------

/**
 * A panel over the table area (round summary, game over). The top bar and its Menu stay usable. A child of the table, not of
 * the arena. What there is to read scrolls when the window is too low for it; the buttons (`foot`) stay in sight (D-127).
 * `whole`: over the action bar and the empty hand as well (nothing to do there at the end of a round).
 */
/** `under`: something lies over it, and it can't be used meanwhile. */
export function TableOverlay({ children, foot, label, whole, under = false }: { children: ReactNode; foot?: ReactNode; label: string; whole: boolean; under?: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const all = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = all.current;
    return () => leaveBehind(el, [{ el: '.overlay-panel', frames: [{}, { transform: 'translateY(26px) scale(0.96)', opacity: 0 }] }], 170);
  }, []);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const look = () => moreHints(el);
    look();
    const ro = new ResizeObserver(look);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, []);
  return (
    <div className={`table-overlay ${whole ? 'whole' : ''}`} ref={all} inert={under}>
      <section className="overlay-panel" aria-label={label}>
        <div className="overlay-body" ref={body} onScroll={(e) => moreHints(e.currentTarget)}>{children}</div>
        {foot && <div className="overlay-foot">{foot}</div>}
      </section>
    </div>
  );
}
