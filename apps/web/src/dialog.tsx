// In-game dialogs drawn like the rest of the game (no browser confirm() / prompt() boxes).
// <Modal> is the frame: a dimmed backdrop, a parchment panel, Escape or a click outside closes it,
// focus moves into the panel and goes back where it was when the panel closes.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { leaveBehind } from './feel.ts';
import { KeyCap } from './keycaps.tsx';
import { useShortcuts } from './keymap.ts';
import type { ActionId } from './keymap.ts';
import { choose, nearest, onArrows, ready, useKeys } from './keys.ts';
import type { KeyName, Keys } from './keys.ts';

export function Modal({ title, onClose, children, className = '', labelledBy, keys }: {
  title?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** Use an id inside the children as the dialog's name instead of the title. */
  labelledBy?: string;
  /** Shortcuts that work while it is open. */
  keys?: Keys;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useKeys({
    // The arrows go from button to button, unless they have something to scroll.
    ...onArrows((a) => {
      const box = panel.current;
      const at = document.activeElement;
      if (!box || box.scrollHeight > box.clientHeight + 1 || !(at instanceof HTMLButtonElement)) return false;
      choose(nearest(at, [...box.querySelectorAll('button')].filter(ready), a));
    }),
    Escape: onClose,
    Start: onClose, // of a controller
    ...keys,
  }, { cover: true });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // The first button that isn't "danger" gets focus, so Enter never confirms something drastic by accident.
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current?.querySelector<HTMLElement>('button:not(.danger):not(:disabled)');
    (first ?? panel.current)?.focus({ preventScroll: true }); // a dialog that scrolls opens at its top
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && panel.current) {
        // Keep Tab inside the dialog.
        const items = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select, [tabindex="0"]')];
        if (!items.length) return;
        const [a, z] = [items[0]!, items.at(-1)!];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      before?.focus?.();
    };
  }, []);
  const whole = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = whole.current;
    return () => leaveBehind(el, [{ frames: [{}, { opacity: 0 }] }, { el: '.modal', frames: [{}, { transform: 'translateY(8px) scale(0.98)' }] }], 130);
  }, []);
  return createPortal(
    <div className="modal-backdrop" ref={whole} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? 'modal-title' : undefined)}
        ref={panel}
        tabIndex={-1}
      >
        {title && <h2 id="modal-title" className="modal-title">{title}</h2>}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** "Are you sure?" with two buttons. The safe choice is first and focused. */
export function ConfirmDialog({ title, message, confirmLabel, confirmKey, cancelLabel = 'Cancel', danger = true, onConfirm, onCancel }: {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  /** The shortcut that opened it: pressed again, it means yes. */
  confirmKey?: Extract<ActionId, KeyName>;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { aria } = useShortcuts();
  return (
    <Modal title={title} onClose={onCancel} className="confirm" {...(confirmKey ? { keys: { [confirmKey]: onConfirm } } : {})}>
      {message && <div className="modal-body">{message}</div>}
      <div className="modal-actions">
        <button onClick={onCancel}>{cancelLabel}</button>
        <button className={danger ? 'danger' : 'primary'} onClick={onConfirm} {...(confirmKey ? aria(confirmKey) : {})}>{confirmLabel}{confirmKey && <KeyCap of={confirmKey} />}</button>
      </div>
    </Modal>
  );
}
