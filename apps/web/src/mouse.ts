let last: { x: number; y: number } | null = null;
let moved = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    moved = !!last && (last.x !== e.clientX || last.y !== e.clientY);
    last = { x: e.clientX, y: e.clientY };
  }, { capture: true, passive: true });
}

/**
 * Whether the mouse really moved with the last pointermove: browsers also send one when the page changes under a mouse at
 * rest. Compared by hand, because movementX was always 0 in the WebKit of the browser tests (D-113, D-119).
 */
export const mouseMoved = (): boolean => moved;
