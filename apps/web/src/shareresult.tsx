// The button that sends a result to your friends: the daily deal (D-130), the weekly challenge and the Road (D-178).
import { useEffect, useState } from 'react';
import { Modal } from './dialog.tsx';
import './shareresult.css';

/** Phones and tablets have a window of their own for sharing. (So has Windows, but there pasting is quicker.) */
const canShare = typeof navigator.share === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** Shares or copies the text for the group chat, which stands with the results as it will be sent. */
export function ShareResult({ text, className = 'primary' }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  /** The clipboard is blocked: show the text to copy by hand, as the lobby does with its link. */
  const [copyBox, setCopyBox] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopyBox(true);
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text });
    } catch (e) {
      // Closed without sending, or pressed twice: nothing to do. Anything else: this browser can't, so copy.
      if (!(e instanceof DOMException && (e.name === 'AbortError' || e.name === 'InvalidStateError'))) await copy();
    }
  };
  return (
    <>
      <button className={`${className} daily-send`} onClick={canShare ? share : copy}>{copied ? 'Copied!' : canShare ? 'Share result' : 'Copy result'}</button>
      <span className="sr-only" role="status">{copied && 'Copied'}</span>
      {copyBox && (
        <Modal title="Copy your result" onClose={() => setCopyBox(false)}>
          <p className="modal-body">Your browser didn't let us copy it. Select the text and copy it, then send it to your friends.</p>
          <textarea className="daily-by-hand" readOnly rows={text.split('\n').length} value={text} tabIndex={0} data-autofocus onFocus={(e) => e.target.select()} aria-label="Your result" />
          <div className="modal-actions">
            <button className="primary" onClick={() => setCopyBox(false)}>Done</button>
          </div>
        </Modal>
      )}
    </>
  );
}
