// A card of your hand pulled onto the table with the mouse or a finger (D-193). Let go above your hand it is played, by the
// same click as ever: the rules, the locks and the online game know nothing about it. Let go anywhere else, or when anything
// changes meanwhile, it glides back. What moves is a copy in a layer of its own, because the hand scrolls and would cut the
// card off; and it moves without React, whatever the table is doing.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { reducedMotion } from './art/motion.ts';
import { takeKeys } from './keys.ts';
import { rectOf } from './rect.ts';

/** So far (in px) it is still a click or a tap. A finger is less exact, and browsers take as much for a tap. */
const START = { mouse: 8, finger: 12 };
const BACK_MS = 220;
/** Played, and the card still lies in your hand (a slow line, or it was refused): then the copy goes back. The hand's own lock is 1.2 s. */
const ANSWER_MS = 1400;
/** What can lie over the table. */
const DIALOG = '[role="dialog"], .modal-backdrop';

type Held = { /** After every drawing of the table: is it still this turn, and is the card still there? */ look: () => void; carried: () => boolean; /** Played, and not answered yet. */ busy: () => boolean; end: () => void };

/**
 * `turn`: a word for this very moment of the game while you may play a card, null while you may not. As soon as it is another
 * one, the card is let go.
 */
export function useDrag(hand: RefObject<HTMLElement | null>, turn: string | null): void {
  const now = useRef(turn);
  now.current = turn;
  const held = useRef<Held | null>(null);
  useLayoutEffect(() => held.current?.look());
  // A hand that is wider than the screen is swiped sideways as before, and its cards are only pulled up (styles.css).
  const measure = () => { const h = hand.current; h?.toggleAttribute('data-long', h.scrollWidth > h.clientWidth + 1); };
  useLayoutEffect(() => { if (turn !== null) measure(); }, [turn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = hand.current;
    if (!h) return;
    const down = (e: PointerEvent) => {
      const card = (e.target as Element).closest<HTMLButtonElement>('.cardbtn.legal');
      if (!card || e.button !== 0 || !e.isPrimary || now.current === null || held.current?.busy()) return;
      // In a lesson only the card that the Jester points at.
      if (h.querySelector('.cardbtn.pointed') && !card.matches('.pointed')) return;
      held.current?.end();
      held.current = hold(h, card, e, () => now.current, () => { held.current = null; });
    };
    // Otherwise Chrome takes a quick pull for a flick of the page, and swallows the next tap: with that it would stop the page.
    const touch = (e: TouchEvent) => { if (held.current?.carried() && e.cancelable) e.preventDefault(); };
    h.addEventListener('pointerdown', down);
    h.addEventListener('touchmove', touch, { passive: false });
    const ro = new ResizeObserver(measure);
    ro.observe(h);
    return () => { h.removeEventListener('pointerdown', down); h.removeEventListener('touchmove', touch); ro.disconnect(); held.current?.end(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

function hold(hand: HTMLElement, card: HTMLButtonElement, from: PointerEvent, turn: () => string | null, over: () => void): Held {
  const began = turn();
  const finger = from.pointerType !== 'mouse';
  const table = hand.closest<HTMLElement>('.table.game');
  let state: 'pressed' | 'carried' | 'played' | 'back' = 'pressed';
  /** The layer, what moves in it, and where that is now. */
  let air: HTMLElement | null = null;
  let box: HTMLElement | null = null;
  const lay = { x: 0, y: 0 };
  const at = { x: 0, y: 0 };
  /** Above this line the card would be played. */
  let edge = 0;
  let answer = 0;
  let giveKeys: (() => void) | null = null;

  /** Something else lies there (a dialog has opened, or the chat), or it is outside the window. */
  const covered = (x: number, y: number) => {
    const top = document.elementsFromPoint(x, y).find((el) => !air?.contains(el));
    const dialog = top?.closest(DIALOG);
    return !top || (!!dialog && !dialog.contains(hand));
  };
  const mayPlay = () => turn() === began && card.isConnected && card.matches('.legal:enabled');
  const light = (on: boolean) => { for (const el of [table, air]) el?.toggleAttribute('data-drop', on); };
  /** Let go here and it is played: anywhere above the hand. */
  const onTable = (e: PointerEvent) => e.clientY < edge && !covered(e.clientX, e.clientY);
  const place = (x: number, y: number) => { Object.assign(at, { x, y }); box!.style.transform = `translate(${x}px, ${y}px)`; };

  const pickUp = (e: PointerEvent) => {
    if (!mayPlay() || covered(e.clientX, e.clientY)) return end();
    state = 'carried';
    card.dataset['held'] = ''; // its place stays empty (styles.css), and it stands straight there: now it can be measured
    const r = rectOf(card);
    Object.assign(lay, { x: r.left, y: r.top });
    edge = rectOf(hand).top + (parseFloat(getComputedStyle(hand).paddingTop) || 0);
    air = document.createElement('div');
    air.className = `drag-air ${finger ? 'finger' : ''} ${hand.closest('.modal') ? 'in-dialog' : ''}`;
    air.setAttribute('aria-hidden', 'true');
    box = document.createElement('div');
    const copy = card.querySelector('.pcard')!.cloneNode(true) as HTMLElement;
    copy.dataset['id'] = card.dataset['id']; // feel.ts looks for it: the card flies from here
    copy.style.zoom = String(r.width / 150);
    box.append(copy);
    air.append(box);
    document.body.append(air);
    dialogs.observe(document.body, { childList: true });
    giveKeys = takeKeys({ Escape: back });
    noClick();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== from.pointerId) return;
    if (!finger && !(e.buttons & 1)) return drop(); // the button was let go where nobody could see it
    const [dx, dy] = [e.clientX - from.clientX, e.clientY - from.clientY];
    if (state === 'pressed') {
      if (Math.hypot(dx, dy) < START[finger ? 'finger' : 'mouse']) return;
      if (finger && hand.hasAttribute('data-long') && Math.abs(dx) > Math.abs(dy)) return; // sideways: a swipe
      pickUp(e);
    }
    if (state !== 'carried') return;
    place(lay.x + dx, lay.y + dy);
    light(onTable(e));
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== from.pointerId) return;
    if (state !== 'carried' || !onTable(e) || !mayPlay()) return drop();
    state = 'played';
    rest();
    answer = window.setTimeout(back, ANSWER_MS);
    card.click();
  };
  const cancel = (e: PointerEvent) => { if (e.pointerId === from.pointerId) drop(); };
  /** A finger that rests on a card before it pulls opens the browser's menu for pictures; the other button of the mouse opens its own. */
  const menu = (e: Event) => { if (finger) e.preventDefault(); else drop(); };
  const dialogs = new MutationObserver((all) => {
    if (all.some((m) => [...m.addedNodes].some((n) => n instanceof Element && (n.matches(DIALOG) || n.querySelector(DIALOG))))) drop();
  });

  const listen = (on: 'addEventListener' | 'removeEventListener') => {
    window[on]('pointermove', move as EventListener, true);
    window[on]('pointerup', up as EventListener, true);
    window[on]('pointercancel', cancel as EventListener, true);
    window[on]('contextmenu', menu, true);
    window[on]('blur', drop);
  };
  /** Nobody holds it any more. */
  const rest = () => {
    listen('removeEventListener');
    dialogs.disconnect();
    giveKeys?.();
    giveKeys = null;
    clearTimeout(answer);
    light(false);
    air?.classList.add('let-go');
  };
  const end = () => {
    rest();
    air?.remove();
    delete card.dataset['held'];
    over();
  };
  function drop() { if (state === 'carried') back(); else if (state === 'pressed') end(); }
  function back() {
    if (state === 'back') return;
    state = 'back';
    rest();
    if (!box || !card.isConnected || reducedMotion()) return end();
    // To where the card lies now; the copy may be a little above the finger.
    const [to, is] = [rectOf(card), rectOf(box.firstElementChild!)];
    const home = `translate(${at.x + to.left - is.left}px, ${at.y + to.top - is.top}px)`;
    box.animate([{ transform: box.style.transform }, { transform: home }], { duration: BACK_MS, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)', fill: 'forwards' }).onfinish = end;
  }

  listen('addEventListener');
  return {
    look: () => {
      if (!card.isConnected) end();
      else if (state === 'played') { if (turn() !== null && turn() !== began) back(); } // refused: the Jester has said no
      else if (!mayPlay()) drop();
    },
    carried: () => state === 'carried',
    busy: () => state === 'played',
    end,
  };
}

/** The mouse may be let go over the very card it has pulled: that is no click on it. The next press is one again. */
function noClick(): void {
  const stop = (e: MouseEvent) => {
    if (!e.isTrusted || !e.detail) return; // our own, or a key
    e.stopPropagation();
    e.preventDefault();
    done();
  };
  const done = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerdown', done, true);
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('pointerdown', done, true);
}
