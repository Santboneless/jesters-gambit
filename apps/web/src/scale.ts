// How big everything is drawn, by the window: the numbers behind the CSS variables --s… (the table), --low-hand (your cards
// on phones on their side) and --page (menus, dialogs, How to play). Set once for the whole page, also for its first picture.

/** Phones on their side: they have a flat table of their own (D-141; keep in step with low.css). */
export const LOW_QUERY = '(min-aspect-ratio: 13/10) and (max-height: 520px)';

/**
 * How much bigger than on a 1366 x 768 laptop everything at the table is drawn (D-082), so that a big window is filled
 * with bigger cards instead of empty parchment. A lower window, like a browser's that is not on full screen, shows the same
 * table smaller: everything stays in its place (D-174). Phones and portrait tablets have layouts of their own.
 */
export function tableScale(width: number, height: number): number {
  if (height > 520 && height <= 760 && width >= height * 1.3) return Math.min(1, Math.max(0.66, Math.min(width / 1180, height / 768)));
  if (width < 1180 || height > width) return 1;
  return Math.min(2.4, Math.max(1, Math.min(width / 1180, height / 768)));
}

/** Words and plates grow less than cards; in a low window they get smaller with everything else, or the cards would pay for both. */
export const textScale = (s: number) => (s < 1 ? Math.max(0.74, s) : 1 + (s - 1) * 0.72);
/** Phones on their side: plates, words and buttons get smaller with the height, but never too small to read. */
export const lowText = (height: number) => Math.min(1, Math.max(0.74, height / 640));

/** Whoever has set larger text in the browser gets larger menus and dialogs, as far as five bosses still fit side by side (D-144). The table follows only the browser's zoom. */
function largerText(): number {
  const probe = document.body.appendChild(document.createElement('span'));
  probe.style.cssText = 'position: absolute; font-size: medium';
  const size = parseFloat(getComputedStyle(probe).fontSize) / 16;
  probe.remove();
  return Math.min(2, Math.max(1, size));
}

export function installScale(): void {
  const larger = largerText();
  const fit = () => {
    const [w, h] = [window.innerWidth, window.innerHeight];
    const s = tableScale(w, h);
    const css = document.documentElement.style;
    css.setProperty('--s', s.toFixed(3));
    css.setProperty('--s-hand', (s ** 1.2).toFixed(3)); // the cards get more of the extra room than the words
    css.setProperty('--s-text', (matchMedia(LOW_QUERY).matches ? lowText(h) : textScale(s)).toFixed(3));
    css.setProperty('--low-hand', Math.min(0.62, Math.max(0.3, h / 1100)).toFixed(3));
    // On small laptops and on phones on their side the menus get smaller, so that their main button is in sight without scrolling.
    const page = w >= 1100 && h < 700 ? Math.max(0.82, h / 735) : h <= 520 && w > h * 1.3 ? 0.85 : textScale(Math.max(1, s));
    css.setProperty('--page', (larger > 1 && w >= 1100 ? Math.max(page, Math.min(page * larger, w / 1050)) : page).toFixed(3));
  };
  fit();
  window.addEventListener('resize', fit);
}
