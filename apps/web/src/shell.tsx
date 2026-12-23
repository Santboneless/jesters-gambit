// The in-game screen layout shared by the classic table (table.tsx) and Wizard Extreme (extreme.tsx):
//
//   top bar     round · trump chip · bid meter · mode badges · Menu
//   arena       seats around an oval table, the trick in the middle (phones: a strip of seat chips)
//   action bar  turn wheel + prompt + controls
//   hand dock   your cards in one overlapping row
//
// The whole screen is one viewport (no page scroll); see docs/DESIGN.md for the grid and the maths.
import { Tip } from './ruletips.tsx';
import type { Badge, RuleTip } from './ruletips.tsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { phoneLayout, ringLayout, tableEllipse } from './tablelayout.ts';
import type { Ellipse, Place } from './tablelayout.ts';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { Card, PlayedCard, Suit } from '@wizard/game-engine';
import { Sprite, SuitIcon, SUIT_NAME, suitVars } from './art/Pixel.tsx';
import { BOT_ICON } from './art/data.ts';
import { LivingCard } from './art/LivingCard.tsx';
import { setMusicScene } from './fx/audio.ts';
import { PixelCard, cardName } from './art/PixelCard.tsx';

/** Marks the page as a game screen (full viewport, no page scroll) while a table is mounted. */
export function useGameScreen(): void {
  useLayoutEffect(() => {
    const leave = bodyClass('game-screen');
    const fit = () => {
      const s = tableScale(window.innerWidth, window.innerHeight);
      const css = document.documentElement.style;
      css.setProperty('--s', s.toFixed(3));
      css.setProperty('--s-hand', (s ** 1.2).toFixed(3)); // the cards get more of the extra room than the words
      css.setProperty('--s-trick', (s ** 1.35).toFixed(3));
      css.setProperty('--s-text', textScale(s).toFixed(3));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); leave(); };
  }, []);
}

/**
 * How much bigger than on a 1366 x 768 laptop everything at the table is drawn (D-082), so that a big window is filled
 * with bigger cards instead of empty parchment. Phones, small windows and portrait tablets have layouts of their own.
 */
export function tableScale(width: number, height: number): number {
  if (width < 1180 || height > width) return 1;
  return Math.min(2.4, Math.max(1, Math.min(width / 1180, height / 768)));
}

/** Words and plates grow less than cards. */
const textScale = (s: number) => 1 + (s - 1) * 0.72;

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
// Seats sit on an ellipse around the table centre: you at the bottom centre, the others clockwise in
// turn order (the player after you on your left, as at a real table). The ellipse is inset by half
// a plaque, so a plaque never leaves the table area whatever its size (CSS, see .arena .seat).
// A played card lies part of the way from the centre toward its player's seat.

export type Spot = {
  /** Seats after you in turn order: 0 = you, 1 = next, … */
  k: number;
  /** Direction from the table centre: cos and sin of the seat's angle (y grows downwards). */
  cos: number;
  sin: number;
};

export function seatSpot(index: number, me: number, n: number): Spot {
  const k = (((index - me) % n) + n) % n;
  // 90° is straight down on screen; adding angle goes clockwise on screen.
  const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { k, cos: r(Math.cos(a)), sin: r(Math.sin(a)) };
}

/** Every player's spot, by id. `meId` is you (or nobody: the first seat sits at the bottom). */
export function seatSpots(ids: string[], meId: string | null): Map<string, Spot> {
  const me = Math.max(0, ids.indexOf(meId ?? ''));
  return new Map(ids.map((id, i) => [id, seatSpot(i, me, ids.length)]));
}

/** CSS variables for a seat: its place at the table (useSeating) and its order in the chip strip (phones). */
export function seatVars(spot: Spot | undefined, n: number, place?: Place): CSSProperties {
  if (!spot) return {};
  return { '--k': spot.k === 0 ? n : spot.k, ...(place ? { '--x': `${place.x}px`, '--y': `${place.y}px` } : {}) } as CSSProperties;
}

export type Seating = {
  /** Null: no places around the table (phones with 6 or more players: a strip of chips, the cards in rows). */
  places: Map<string, Place> | null;
  table: Ellipse | null;
  /** The plates' width on phones. */
  plateW?: number;
};
/** Who sits where, measured from the arena; it changes only with the window and the number of players. */
export function useSeating(arena: RefObject<HTMLElement | null>, spots: Map<string, Spot>, compact: boolean, plate: { w: number; h: number }): Seating {
  const [box, setBox] = useState<{ w: number; h: number; below: number; s: number } | null>(null);
  useLayoutEffect(() => {
    const el = arena.current;
    if (!el) return;
    const measure = () => {
      const game = el.closest<HTMLElement>('.table.game')!;
      const next = { w: el.clientWidth, h: el.clientHeight, below: game.offsetHeight - el.offsetTop - el.offsetHeight + 12, s: tableScale(window.innerWidth, window.innerHeight) };
      setBox((b) => (b && b.w === next.w && b.h === next.h && b.below === next.below && b.s === next.s ? b : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [arena, spots.size, compact]);
  const ids = [...spots].sort((a, b) => a[1].k - b[1].k).map(([id]) => id);
  if (!box || !box.w) return { places: null, table: null };
  const n = ids.length;
  const of = (l: { places: Place[] }) => new Map(ids.map((id, i) => [id, l.places[i]!]));
  if (!compact) {
    const l = ringLayout(n, box.w, box.h, box.below, { w: plate.w * textScale(box.s), h: plate.h * textScale(box.s) }, box.s);
    return { places: of(l), table: l.table };
  }
  if (n <= 5 && box.w < 700 && box.h >= 300) {
    const l = phoneLayout(n, box.w, box.h, box.below, 48);
    return { places: of(l), table: l.table, plateW: l.plateW };
  }
  return { places: null, table: tableEllipse(box.w, box.h, box.below, 60, box.w < 700) };
}

/** Phones and short screens: seats as a strip of chips (keep in step with styles.css). */
export const COMPACT_QUERY = '(max-width: 699px), (max-height: 520px)';
export function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(() => matchMedia(COMPACT_QUERY).matches);
  useEffect(() => {
    const mq = matchMedia(COMPACT_QUERY);
    const on = () => setCompact(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return compact;
}

/** A trick area at least this tall (phones) keeps its bottom edge free for the turn wheel. */
const WHEEL_EDGE_MIN_PX = 200;
/**
 * Where the turn wheel goes: 'bar' (centred above the prompt: desktop, tablet, and phones whose
 * table is too short) or 'edge' (phones: on the table's bottom edge, which the trick keeps free).
 */
export function useWheelPlace(trick: RefObject<HTMLElement | null>, compact: boolean): 'bar' | 'edge' {
  const [tall, setTall] = useState(true);
  useLayoutEffect(() => {
    const el = trick.current;
    if (!compact || !el) return;
    const check = () => setTall(el.clientHeight >= WHEEL_EDGE_MIN_PX);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [trick, compact]);
  return compact && tall ? 'edge' : 'bar';
}

/**
 * The action bar has a fixed place (D-085): the table never moves for it. What needs more room than that grows upwards
 * over the table's edge; then the bar gets a background of its own (class "over").
 */
export function useBarOverflow(bar: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const check = () => el.classList.toggle('over', el.offsetHeight > parseFloat(getComputedStyle(el).minHeight) + 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bar]);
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
    el.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [strip, activeId]);
}

// ---- top bar ---------------------------------------------------------------------------------

export function TopBar({ round, rounds, title, children, badges, rules, onRulesOpen, menu }: {
  round: number;
  rounds: number;
  /** Instead of "Round 3 / 20" (the tutorial). */
  title?: string;
  /** Chips after the round: trump, bid meter, … */
  children?: ReactNode;
  badges?: readonly Badge[];
  /** Everything that applies at this table, behind the Rules chip. */
  rules?: readonly RuleTip[];
  onRulesOpen?: ((open: boolean) => void) | undefined;
  /** The Menu button (GameMenu). */
  menu: ReactNode;
}) {
  return (
    <header className="bar topbar">
      <span className="round">{title ?? `Round ${round} / ${rounds}`}</span>
      {children}
      {badges && badges.length > 0 && <ModeBadges badges={badges} />}
      <div className="bar-extra">
        {rules && <Tip className="rules-chip" label="Rules" tips={rules} wide {...(onRulesOpen ? { onPin: onRulesOpen } : {})}><span aria-hidden="true">?</span> <span className="rules-chip-label">Rules</span></Tip>}
        {menu}
      </div>
    </header>
  );
}

/** The special modes in play. Phones show the first one and a "+N" chip that opens the rest. */
function ModeBadges({ badges }: { badges: readonly Badge[] }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={`mod-badges ${open ? 'open' : ''}`}>
      {badges.map((b) => (
        <Tip key={b.label} className="mod-badge" tips={b.tips}>{b.label}</Tip>
      ))}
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
export function TrumpChip({ suit, card, label, why, roundKey }: {
  suit: Suit | null;
  card: Card | null;
  /** Shown instead of a suit name, e.g. "No trump". */
  label?: string;
  why?: string | null;
  roundKey: string | number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  useEffect(() => setOpen(false), [roundKey]);
  const name = suit ? SUIT_NAME[suit] : (label ?? 'No trump');
  return (
    <span className={`trump-chip-wrap ${open ? 'open' : ''}`} ref={ref}>
      <button className="trump-chip" aria-expanded={open} aria-label={`Trump: ${name}. ${card ? 'Show the trump card' : 'Details'}`}
        style={suit ? suitVars(suit) : undefined} onClick={() => setOpen(!open)}>
        <span className="trump-chip-label" aria-hidden="true">Trump</span>
        {card ? <span className="cardwrap trump-pic" key={`${roundKey}-${card.id}`} aria-hidden="true"><PixelCard card={card} /></span> : !suit && <span className="mcard none" aria-hidden="true">–</span>}
        {suit && <SuitIcon suit={suit} size={18} />}
        <span className="trump-name">{name}</span>
      </button>
      <span className="trump-pop" role="tooltip">
        {card ? (
          <span className="cardwrap trump-card" title={cardName(card)}><PixelCard card={card} /></span>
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

/** A small robot head; its label says the level ("BOT · MEDIUM") or "BOT PLAYING". */
export function BotBadge({ tag }: { tag: string }) {
  const standIn = /PLAYING/i.test(tag);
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
 * More than six: "won/bid" as text. Screen readers get "bid 2 · won 1".
 */
export function BidPips({ bid, won }: { bid: number | null; won: number }) {
  const text = <span className="sr-only">bid {bid ?? '-'} · won {won}</span>;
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

export function TrickCards({ cards, places, you, winner, leading, sweeping, nameOf }: {
  cards: PlayedCard[];
  places: Map<string, Place> | null;
  /** Your seat: it is the one in front. */
  you: string | null;
  winner: string | null;
  /** Whose card would win if the trick ended now: it carries the "Winning" tag. */
  leading: string | null;
  sweeping: boolean;
  nameOf: (id: string) => string;
}) {
  const w = winner ? places?.get(winner) : undefined;
  const best = useLeadingCard(cards.find((c) => c.playerId === leading)?.card.id ?? null, cards.length);
  return (
    <div className={`trick-cards ${places ? 'placed' : ''} ${sweeping ? 'sweep' : ''}`}>
      {cards.map((pc) => {
        const s = places?.get(pc.playerId);
        const mine = pc.playerId === you;
        const style = s
          ? ({
              '--x': `${s.cx}px`, '--y': `${s.cy}px`, '--cz': s.z, '--rot': `${tilt(pc.card.id) * 0.3}deg`, zIndex: Math.round(s.cy),
              // Where it comes from: its player, small and far away; yours, big, from your hand.
              '--fx': mine ? '0px' : `${(s.x - s.cx) * 0.9}px`, '--fy': mine ? `${216 * s.z * 1.15}px` : `${s.y - s.cy - 34 * s.z}px`, '--fs': mine ? 1.5 : 0.34,
              ...(w ? { '--wx': `${w.x - s.cx}px`, '--wy': `${(winner === you ? w.cy + 60 : w.y) - s.cy}px`, '--ws': winner === you ? 1.25 : 0.28 } : {}),
            } as CSSProperties)
          : ({ '--rot': `${tilt(pc.card.id)}deg` } as CSSProperties);
        return (
          <figure key={pc.card.id} data-card={pc.card.id} className={`${winner === pc.playerId ? 'won' : best === pc.card.id ? 'best' : ''} ${mine ? 'mine' : ''}`} style={style}>
            <span className="card-shadow" aria-hidden="true" />
            <span className="cardwrap">
              <LivingCard card={pc.card} delay={CARD_LAND_MS - 60} fx />
            </span>
            <figcaption>{nameOf(pc.playerId)}</figcaption>
          </figure>
        );
      })}
      {best && <WinningTag card={best} count={cards.length} final={winner !== null && cards.find((c) => c.card.id === best)?.playerId === winner} />}
    </div>
  );
}

/** The card that is ahead, as the table should show it: a new one only once it has landed and struck. */
function useLeadingCard(id: string | null, count: number): string | null {
  const [best, setBest] = useState(id);
  useEffect(() => {
    if (id === best) return;
    const t = setTimeout(() => setBest(id), CARD_LAND_MS + (count > 1 ? 380 : 120));
    return () => clearTimeout(t);
  }, [id, best, count]);
  return id === null ? null : best;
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
      const b = box.getBoundingClientRect();
      const t = target.getBoundingClientRect();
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

/** A panel over the table area (round summary, game over). The top bar and its Menu stay usable. */
/** `whole`: over the action bar and the empty hand as well (nothing to do there at the end of a round). A child of the table, not of the arena. */
export function TableOverlay({ children, label, whole }: { children: ReactNode; label: string; whole: boolean }) {
  return (
    <div className={`table-overlay ${whole ? 'whole' : ''}`}>
      <section className="overlay-panel" aria-label={label}>{children}</section>
    </div>
  );
}
