// When a tip is open: the rules at hand and the keepsakes (ruletips.tsx) and the trump card (shell.tsx). Between two of them
// nothing closes and opens again: while one is open and the mouse or the keyboard goes on to the next, that one shows its words
// at once, without an entrance of its own. Only the first one waits a moment, and the last one stays a moment longer.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useKeys, usingKeyboard } from './keys.ts';
import { mouseMoved } from './mouse.ts';

const OPEN_MS = 120;
/** Enough for the gap between two of them, and for the way from a chip into its pop-up. */
const CLOSE_MS = 240;

type Shown = { pinned: boolean; close: () => void };
/** What is open now: one under the mouse or the keyboard, and perhaps one that was clicked. */
const shown = new Set<Shown>();

/**
 * Open while the mouse is over it or the keyboard is on it, or, once it was clicked or tapped (`pinned`), until the next click
 * elsewhere. `inside`: is this a part of it? `onPin`: it was opened (or closed) with a click. `goesOn`: another one was open before.
 */
export function useTipState(inside: (n: Node) => boolean, onPin?: (open: boolean) => void) {
  const [open, setOpen] = useState<{ pinned: boolean; goesOn: boolean } | null>(null);
  const timer = useRef(0);
  const [me] = useState<Shown>(() => ({ pinned: false, close: () => { clearTimeout(timer.current); setOpen(null); } }));
  const pinned = !!open?.pinned;
  const now = useRef({ inside, onPin });
  now.current = { inside, onPin };

  const later = (ms: number, then: () => void) => { clearTimeout(timer.current); timer.current = window.setTimeout(then, ms); };
  /** What the mouse had opened makes room. The keyboard takes a pinned one along: it has no click elsewhere. */
  const show = (pin: boolean, byKeys = false) => {
    clearTimeout(timer.current);
    const others = [...shown].filter((s) => s !== me);
    const over = others.filter((s) => byKeys || !s.pinned);
    for (const s of over) s.close();
    const pinned = pin || over.some((s) => s.pinned);
    setOpen((o) => (o && (o.pinned || !pinned) ? o : { pinned, goesOn: o?.goesOn ?? others.length > 0 }));
  };
  const stay = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    if (shown.size) show(false);
    else later(OPEN_MS, () => show(false));
  };
  const leaveSoon = () => later(CLOSE_MS, () => setOpen((o) => (o?.pinned ? o : null)));
  /** Only a mouse that moves opens it: a table that appears under a mouse at rest (after "Try it", "Start") doesn't. */
  const moves = useRef(false);

  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!open) return;
    me.pinned = open.pinned;
    shown.add(me);
    return () => { shown.delete(me); };
  }, [open, me]);
  useEffect(() => {
    if (!pinned) return;
    now.current.onPin?.(true);
    return () => now.current.onPin?.(false);
  }, [pinned]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!now.current.inside(e.target as Node)) me.close(); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', me.close);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', me.close);
    };
  }, [open, me]);
  useKeys({ Escape: me.close }, { on: !!open });

  return {
    open, close: me.close,
    toggle: () => { if (pinned) me.close(); else show(true); },
    /** For the chip. */
    chip: {
      onPointerMove: (e: ReactPointerEvent) => { if (!moves.current && mouseMoved()) { moves.current = true; stay(e); } },
      onPointerLeave: (e: ReactPointerEvent) => { moves.current = false; if (e.pointerType === 'mouse') leaveSoon(); },
      onFocus: () => { if (usingKeyboard()) show(false, true); },
      onBlur: () => { if (usingKeyboard()) leaveSoon(); },
    },
    /** For the pop-up, if it isn't a part of the chip. */
    pop: { onPointerEnter: stay, onPointerLeave: (e: ReactPointerEvent) => { if (e.pointerType === 'mouse') leaveSoon(); } },
  };
}
