// The keyboard (D-098). One listener for the whole app; screens, tables and dialogs say what their keys do with
// `useKeys`. What was opened last is asked first, and a dialog or a page on top keeps keys away from what is under it.
// Shortcuts are written on the buttons themselves (<KeyCap> in keycaps.tsx) and listed in the game's Menu.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { rectOf } from './rect.ts';

/**
 * What the keys do: letters in lower case, digits (also from the number pad), "Space", "Enter", "Escape", "ArrowLeft"…
 * An answer of `false` means "not now": the key goes on to whatever lies below, or to the browser.
 */
export type Keys = Record<string, (() => void | false) | undefined>;
type Layer = { at: number; keys: RefObject<Keys>; kind: 'page' | 'cover' | 'always' };
const layers = new Set<Layer>();
let count = 0;

/**
 * `on`: listens only while this is true (a pop-up: while it is open). `cover`: lies over the rest, whose keys rest
 * meanwhile. `always`: works even under a cover (sound, full screen).
 */
export function useKeys(keys: Keys, { on = true, cover = false, always = false }: { on?: boolean; cover?: boolean; always?: boolean } = {}): void {
  const now = useRef(keys);
  now.current = keys;
  // Numbered while drawing: a page comes before what is in it, and a pop-up counts from when it opened.
  const at = useRef(0);
  if (on) at.current ||= ++count;
  else at.current = 0;
  useEffect(() => {
    if (!on) return;
    const layer: Layer = { at: at.current, keys: now, kind: always ? 'always' : cover ? 'cover' : 'page' };
    layers.add(layer);
    return () => { layers.delete(layer); };
  }, [on, cover, always]);
}

/** Probably a keyboard here: where there is a mouse. (Phones and tablets have none, and the lists of keys stay away.) */
export const hasKeys = typeof window !== 'undefined' && matchMedia('(any-hover: hover) and (any-pointer: fine)').matches;

// ---- playing with the keyboard ---------------------------------------------------------------------
type Mode = 'mouse' | 'keys' | 'pad';
let mode: Mode = 'mouse';
let before = false;
/** True while the player uses the keyboard (Tab, arrows, digits, Enter, Space) or a controller; a click or tap turns it off. */
export const usingKeyboard = (): boolean => mode !== 'mouse';
/** The same, without the key that is being pressed. */
export const usedKeyboard = (): boolean => before;
const watchers = new Set<() => void>();
export function setMode(to: Mode): void {
  if (mode === to) return;
  mode = to;
  document.documentElement.classList.toggle('keys', to === 'keys'); // the numbers on your cards
  document.documentElement.classList.toggle('pad', to === 'pad'); // the hints for a controller, and a thicker frame
  for (const w of watchers) w();
}
/** A controller was used last (controller.ts). */
export const usingController = (): boolean => mode === 'pad';
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const useController = (): boolean => useSyncExternalStore(watch, usingController);

let byPad = false;
/** The key that is being pressed comes from a controller. */
export const fromController = (): boolean => byPad;
/** A button of a controller presses a key, so that everything the keyboard can do needs no second set of rules. Did anybody want it? */
export function pressKey(name: string, repeat = false): boolean {
  const e = new KeyboardEvent('keydown', { key: name === 'Space' ? ' ' : name, code: name, bubbles: true, cancelable: true, repeat });
  byPad = true;
  try { (document.activeElement ?? document.body).dispatchEvent(e); } finally { byPad = false; }
  return e.defaultPrevented;
}
const isMove = (name: string) => /^(\d|Tab|Enter|Space|Arrow\w+)$/.test(name);

function nameOf(e: KeyboardEvent): string {
  // On a French keyboard the digits need Shift: the key counts, not the sign.
  const digit = /^Digit(\d)$/.exec(e.code)?.[1];
  if (digit && !e.shiftKey) return digit;
  return e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key;
}
/** Keys that belong to the field somebody is in: nearly all of them while typing, the arrows of a slider or a row of choices. */
function isTheirs(target: EventTarget | null, name: string): boolean {
  const el = target instanceof HTMLElement ? target : null;
  // With a controller nobody types, and no field holds you: only a number is changed with left and right.
  if (byPad) return !!el?.matches('.number-field') && (name === 'ArrowLeft' || name === 'ArrowRight');
  if (!el || (name === 'Escape' && !el.matches('select'))) return false;
  if (el.matches('textarea, select')) return true;
  // Up and down lead out of a line of text.
  if (el.matches('input:not([type=checkbox], [type=radio], [type=range])')) return name !== 'ArrowUp' && name !== 'ArrowDown';
  return name.startsWith('Arrow') && el.matches('input[type=radio], input[type=range]');
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => setMode('mouse'), true);
  // A screen reader or voice control presses a button without a mouse and without a key (D-144). The button goes away with the
  // move, and whoever can't see where the next one is needs the focus there.
  window.addEventListener('click', (e) => { if (e.isTrusted && e.detail === 0 && mode === 'mouse' && !(e as PointerEvent).pointerType) setMode('keys'); }, true);
  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const name = nameOf(e);
    before = byPad || mode !== 'mouse';
    const theirs = isTheirs(e.target, name);
    if (!byPad && (mode === 'pad' || (isMove(name) && (!theirs || name === 'Tab' || name === 'Enter')))) setMode('keys');
    if (theirs) return;
    // A key that is held down moves on, but it doesn't play one card after the other.
    if (e.repeat && !name.startsWith('Arrow')) {
      if (name === 'Enter') e.preventDefault();
      return;
    }
    let covered = false;
    for (const l of [...layers].sort((a, b) => b.at - a.at)) {
      if (covered && l.kind !== 'always') continue;
      const run = l.keys.current[name];
      if (run && run() !== false) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (l.kind === 'cover') covered = true;
    }
  }, true);
}

// ---- choosing with the arrows ------------------------------------------------------------------------
export type Arrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
export const ARROWS: readonly Arrow[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
/** The same for all four arrows. */
export const onArrows = (go: (a: Arrow) => void | false): Keys => Object.fromEntries(ARROWS.map((a) => [a, () => go(a)]));

export const choose = (el: HTMLElement | null | undefined): void => el?.focus({ focusVisible: true } as FocusOptions);
/** Can be pressed now, and is on the screen. */
export const ready = (el: HTMLElement): boolean => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0;

/** Where it is. A box to tick is as big as the line it stands in, and buttons that stay at the lower edge (of a phone, of the theme page) belong below everything. */
function spot(el: HTMLElement): DOMRect {
  const r = rectOf(el.closest('.rule-toggle, .chip') ?? el);
  const bar = el.closest('.setup-actions, .look-picker > .modal-actions');
  const box = bar?.parentElement;
  if (!box || getComputedStyle(bar).position !== 'sticky') return r;
  const below = bar.matches('.modal-actions') ? box.scrollHeight - box.scrollTop - box.clientHeight : 0; // the dialog scrolls inside
  return new DOMRect(r.x, r.y + rectOf(box).bottom + below - rectOf(bar).bottom, r.width, r.height);
}
/** The nearest of these in the direction of the arrow. */
export function nearest(from: HTMLElement, all: readonly HTMLElement[], arrow: Arrow): HTMLElement | undefined {
  const a = spot(from);
  const flat = arrow === 'ArrowLeft' || arrow === 'ArrowRight';
  const sign = arrow === 'ArrowRight' || arrow === 'ArrowDown' ? 1 : -1;
  let best: HTMLElement | undefined;
  let least = Infinity;
  let beside = false; // left and right stay in the row as long as there is anything in it
  for (const el of all) {
    if (el === from) continue;
    const b = spot(el);
    const [dx, dy] = [b.left + b.width / 2 - a.left - a.width / 2, b.top + b.height / 2 - a.top - a.height / 2];
    const ahead = sign * (flat ? dx : dy);
    if (ahead <= (flat ? a.width : a.height) / 2) continue; // its middle lies past our edge, or it isn't on that side
    const gap = flat ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const far = ahead + gap * 4 + Math.abs(flat ? dy : dx) * 0.3;
    const row = flat && gap === 0;
    if (row === beside ? far < least : row) [best, least, beside] = [el, far, row];
  }
  return best;
}
