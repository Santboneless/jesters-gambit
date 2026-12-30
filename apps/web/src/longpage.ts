// Pages that are longer than the window and only there to read: your statistics and your achievements.
import { useEffect } from 'react';
import { useKeys } from './keys.ts';

/** The arrows scroll as long as there is more to see; then they choose a button, as on the other pages. */
function scroll(way: 1 | -1): void | false {
  const page = document.documentElement;
  const left = way > 0 ? page.scrollHeight - page.clientHeight - window.scrollY : window.scrollY;
  if (left < 2) return false;
  window.scrollBy(0, way * 90);
}

/** It opens at its top, and Escape leads back. `turn`: a page with several parts, which left and right lead through. */
export function useLongPage(onBack: () => void, turn?: (way: 1 | -1) => void): void {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useKeys({ Escape: onBack, ArrowDown: () => scroll(1), ArrowUp: () => scroll(-1), ...(turn ? { ArrowRight: () => turn(1), ArrowLeft: () => turn(-1) } : {}) });
}
