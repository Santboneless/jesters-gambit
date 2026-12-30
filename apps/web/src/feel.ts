// The small movements that make the table feel like one (D-159): the deal, the hand that closes up, the card that flies from
// where it lay, the tilt under the mouse, and things that go away instead of being gone. None of it changes what happens or
// when; with "less motion" nothing of it is there. Everything here moves what is on the page already (the browser's own
// animations), so that React doesn't have to draw in every frame.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, RefObject } from 'react';
import { reducedMotion } from './art/motion.ts';
import { rectOf } from './rect.ts';

// ---- the deal -----------------------------------------------------------------------------------
/** From the start of the round until the first card leaves the dealer (they are being shuffled), and until the last one lies. */
const SHUFFLED_MS = 330;
const DEALT_MS = 1480;
const FLIGHT_MS = 330;
/** On its place it turns over: this long until it stands on its edge, and the real card opens. */
const TURN_MS = 70;
/** No more than this many cards in the air for one deal: the others get a few, you get all of yours. */
const CROWD = 44;

type Deal = {
  /** Everybody, in the order in which they get cards: the dealer last. */
  order: readonly string[];
  you: string | null;
  /** How many you get. */
  cards: number;
};
/** One card after the other: to whom, and when it leaves the dealer. You get all of yours, the others a few. */
export function dealPlan({ order, you, cards }: Deal): { to: string; card: number; at: number }[] {
  const others = Math.max(1, order.length - 1);
  const laps = Math.max(1, Math.min(cards, Math.floor((CROWD - cards) / others)));
  const flights = Array.from({ length: cards }, (_, card) => order.filter((id, i) => id === you || (card < laps && i < order.length - 1)).map((to) => ({ to, card }))).flat();
  const step = Math.min(105, (DEALT_MS - SHUFFLED_MS - FLIGHT_MS) / Math.max(1, flights.length - 1));
  return flights.map((f, i) => ({ ...f, at: SHUFFLED_MS + step * i }));
}
/** When each of your cards lands, in ms after the round began. The sounds go by it, too. */
export const landings = (d: Deal): number[] => dealPlan(d).filter((f) => f.to === d.you).map((f) => Math.round(f.at + FLIGHT_MS));

/** Everybody from the dealer's left on, the dealer last. */
export function fromDealer(players: readonly { id: string; isDealer: boolean }[]): string[] {
  const d = players.findIndex((p) => p.isDealer);
  return players.map((_, i) => players[(d + 1 + i) % players.length]!.id);
}

const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/**
 * The dealer deals: one card after the other flies from the dealer's plate to everybody's plate and into your hand, where it
 * turns over. `back`: the back of a card, drawn once and copied. Your real cards wait until theirs has landed (--at, in the
 * style sheet: .hand.dealing).
 */
export function useDeal({ on, round, table, back, order, you }: Omit<Deal, 'cards'> & {
  on: boolean; round: number; table: RefObject<HTMLElement | null>; back: RefObject<HTMLElement | null>;
}): void {
  useLayoutEffect(() => {
    const t = table.current;
    const proto = back.current?.firstElementChild;
    if (!on || !t || !proto || reducedMotion()) return;
    const cards = [...t.querySelectorAll<HTMLElement>('.hand.dock .cardbtn')];
    const seat = (id: string | undefined) => (id ? t.querySelector<HTMLElement>(`[data-seat="${CSS.escape(id)}"]`) : null);
    const dealer = seat(order.at(-1));
    if (!cards.length || !dealer) return;
    const from = middle(rectOf(dealer));
    /** The others' are as much smaller than yours as they sit further away. */
    const own = slotOf(cards[0]!).width / 150;
    const far = own * 0.34;
    const air = document.createElement('div');
    air.className = 'deal-air';
    air.setAttribute('aria-hidden', 'true');
    if (t.closest('.modal')) air.classList.add('in-dialog'); // an example (showcase.tsx)
    dealPlan({ order, you, cards: cards.length }).forEach(({ to, card: k, at }, n) => {
      const mine = to === you ? cards[k]! : null;
      const plate = mine ?? seat(to);
      if (!plate) return;
      const card = proto.cloneNode(true) as HTMLElement;
      air.append(card);
      const box = mine ? slotOf(mine) : rectOf(plate);
      const goal = middle(box);
      const size = mine ? own : far;
      const lean = mine ? -12 + ((n * 47) % 24) : ((n * 71) % 60) - 30;
      const place = (x: number, y: number, s: number, r: number, turn = 0) => `translate(${x}px, ${y}px) translate(-50%, -50%) perspective(700px) rotate(${r}deg) rotateY(${turn}deg) scale(${s})`;
      const flight = [
        { transform: place(from.x, from.y, far, lean * 2), opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { transform: place((from.x + goal.x) / 2, (from.y + goal.y) / 2 - 22, (far + size) / 2 * 1.12, lean), offset: 0.5, easing: 'ease-out' },
        { transform: place(goal.x, goal.y, size, 0), opacity: 1, offset: mine ? 0.99 : 0.84 },
      ];
      // A card that stays face down (half-blind) lies there now; the others stand up on their edge, and the real one opens.
      const turns = !!mine && !mine.classList.contains('facedown');
      if (mine) mine.style.setProperty('--at', `${Math.round(at + FLIGHT_MS + (turns ? TURN_MS : 0))}ms`);
      card.animate([...flight, { transform: place(goal.x, goal.y, size, 0), opacity: mine ? 1 : 0 }], { duration: FLIGHT_MS, delay: at, fill: 'both' }).onfinish = () => {
        if (!turns) return card.remove();
        card.animate([{ transform: place(goal.x, goal.y, size, 0) }, { transform: place(goal.x, goal.y, size, 0, 88) }], { duration: TURN_MS, fill: 'forwards' }).onfinish = () => card.remove();
      };
    });
    document.body.append(air);
    const over = window.setTimeout(() => air.remove(), DEALT_MS + 400);
    return () => { clearTimeout(over); air.remove(); };
  }, [on, round]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Where a card of your hand will lie: it is turned on its edge just now, so its own box says nothing. */
function slotOf(card: HTMLElement): DOMRect {
  const hand = card.parentElement!;
  const h = rectOf(hand);
  const own = card.offsetParent === hand;
  return new DOMRect(h.left + card.offsetLeft - (own ? 0 : hand.offsetLeft) - hand.scrollLeft, h.top + card.offsetTop - (own ? 0 : hand.offsetTop), card.offsetWidth, card.offsetHeight);
}

// ---- your hand ------------------------------------------------------------------------------------
/** A card has gone: the others slide to their new places instead of standing there at once. */
export function useCloseUp(hand: RefObject<HTMLElement | null>, ids: string): void {
  const at = useRef(new Map<string, number>());
  const look = () => {
    const cards = [...(hand.current?.querySelectorAll<HTMLElement>('.cardbtn[data-id]') ?? [])];
    return { cards, places: new Map(cards.map((c) => [c.dataset['id']!, c.offsetLeft])) };
  };
  useLayoutEffect(() => {
    const before = at.current;
    const { cards, places } = look();
    at.current = places;
    // Only when it is the same hand: a new one is dealt.
    if (reducedMotion() || places.size >= before.size || ![...places.keys()].every((id) => before.has(id))) return;
    for (const c of cards) {
      const dx = before.get(c.dataset['id']!)! - c.offsetLeft;
      if (Math.abs(dx) >= 1) c.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1.12)' });
    }
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another size of the window: they lie somewhere else now.
  useEffect(() => {
    if (!hand.current) return;
    const ro = new ResizeObserver(() => { at.current = look().places; });
    ro.observe(hand.current);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Under the mouse a card leans towards it, up to this many degrees. */
const LEAN = 9;
export function leanTo(e: PointerEvent<HTMLElement>): void {
  if (e.pointerType !== 'mouse') return;
  const card = (e.target as Element).closest<HTMLElement>('.cardbtn');
  if (!card || reducedMotion()) return;
  const r = rectOf(card);
  card.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width - 0.5) * 2 * LEAN).toFixed(1)}deg`);
  card.style.setProperty('--rx', `${(((e.clientY - r.top) / r.height - 0.5) * -2 * LEAN * 0.7).toFixed(1)}deg`);
}

// ---- a card leaves your hand ------------------------------------------------------------------------
let taken: { id: string; r: DOMRect; at: number } | null = null;
/** Called as it is played, while it still lies in your hand, or where you let go of it (drag.ts). */
export const takeFrom = (id: string, el: Element): void => { taken = { id, r: rectOf(document.querySelector(`.drag-air [data-id="${id}"]`) ?? el), at: performance.now() }; };
/**
 * The card on the table comes from exactly there: how far that is, and how much bigger it lay there, for the style sheet.
 * Without a place to come from (somebody else pressed) it comes from the middle of your hand.
 */
export function useFromHand(ref: RefObject<HTMLElement | null>, id: string, mine: boolean): CSSProperties | null {
  const [from, setFrom] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const card = el?.querySelector<HTMLElement>('.cardwrap');
    const box = el?.offsetParent;
    const lay = taken;
    if (!mine || !el || !card || !box || lay?.id !== id || performance.now() - lay.at > 3000 || reducedMotion()) return;
    taken = null;
    const place = rectOf(box);
    const a = middle(lay.r);
    // (offsetLeft and offsetTop are where its middle lies: the style sheet moves it up and left by half.)
    setFrom({
      '--fx': `${a.x - place.left - el.offsetLeft}px`, '--fy': `${a.y - place.top - el.offsetTop}px`,
      '--fs': lay.r.width / (card.offsetWidth * (Number(getComputedStyle(card).zoom) || 1)),
    } as CSSProperties);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return from;
}

// ---- going away -------------------------------------------------------------------------------------
/**
 * What is taken off the page is not gone at once: a picture of it stays for a moment and goes. Nobody can press it, read it
 * or reach it with the keyboard. To be called while it is still there (when an effect of its component ends).
 */
export function leaveBehind(el: HTMLElement | null, moves: { el?: string; frames: Keyframe[] }[], ms: number): void {
  if (!el?.parentElement || reducedMotion() || document.hidden) return;
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.classList.add('leaving');
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  for (const x of [ghost, ...ghost.querySelectorAll<HTMLElement>('[id], [role], button, input, select')]) {
    x.removeAttribute('id');
    x.removeAttribute('role');
    if (x.matches('button, input, select')) (x as HTMLButtonElement).disabled = true;
    x.classList.remove('next-round-btn'); // the keys and the browser tests look for the real one by this name
  }
  // A copy of a painted sheet is empty.
  const painted = [...el.querySelectorAll('canvas')];
  ghost.querySelectorAll('canvas').forEach((c, i) => { if (painted[i]?.width) c.getContext('2d')?.drawImage(painted[i], 0, 0); });
  // As far down as it was.
  const scrolled = [...el.querySelectorAll<HTMLElement>('*')].map((x, i) => [i, x.scrollTop] as const).filter(([, top]) => top);
  el.parentElement.append(ghost);
  const all = ghost.querySelectorAll<HTMLElement>('*');
  for (const [i, top] of scrolled) if (all[i]) all[i].scrollTop = top;
  for (const { el: what, frames } of moves) (what ? ghost.querySelector(what) : ghost)?.animate(frames, { duration: ms, easing: 'ease-in', fill: 'forwards' });
  setTimeout(() => ghost.remove(), ms);
}
