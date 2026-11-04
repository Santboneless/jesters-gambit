// In-game dialogs drawn like the rest of the game (no browser confirm() / prompt() boxes).
// <Modal> is the frame: a dimmed backdrop, a parchment panel, Escape or a click outside closes it,
// focus moves into the panel and goes back where it was when the panel closes.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Modal({ title, onClose, children, className = '', labelledBy }: {
  title?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** Use an id inside the children as the dialog's name instead of the title. */
  labelledBy?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // The first button that isn't "danger" gets focus, so Enter never confirms something drastic by accident.
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus], button:not(.danger):not(:disabled)');
    (first ?? panel.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab' && panel.current) {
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
  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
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
export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancel', danger = true, onConfirm, onCancel }: {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal title={title} onClose={onCancel} className="confirm">
      {message && <div className="modal-body">{message}</div>}
      <div className="modal-actions">
        <button onClick={onCancel}>{cancelLabel}</button>
        <button className={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}
