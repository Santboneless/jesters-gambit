// Can a player get to it? (D-127) What the browser tests of the bid panel and the results measure, inside the page.
import type { Page } from '@playwright/test';

/** The windows this game has to work in: a laptop, the same one with the browser's bars, and phones, one of them on its side. */
export const WINDOWS = [[1366, 768], [1366, 650], [390, 844], [844, 390], [320, 568]] as const;

/** `scrolls`: the player may have to swipe up or turn the wheel for it; nothing may lie off to the side, where nobody looks. `now`: it has to be in sight without that.
 * `peeks`: at least half of it is in sight and it isn't too small to be made out (cards in the trick lie close together). */
export type Ask = { what: string; how: 'now' | 'scrolls' | 'peeks' };

/**
 * Which of these can't be got at, and why. Only boxes that a player can scroll count (`overflow: auto` or `scroll`), and in
 * the end a click in the middle of it has to hit it (on a button also near its corners), with nothing over it and no edge cut off.
 */
export function unreachable(page: Page, asks: readonly Ask[]): Promise<string[]> {
  return page.evaluate((asks) => {
    const wrong: string[] = [];
    const visible = (e: HTMLElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const scrollers = (e: HTMLElement) => {
      const all: HTMLElement[] = [];
      for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/auto|scroll/.test(s.overflowY)) all.push(p);
      }
      return all;
    };
    const trouble = (e: HTMLElement): string => {
      const r = e.getBoundingClientRect();
      const at = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return `outside the window: ${at}`;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue;
        const b = p.getBoundingClientRect();
        if (r.left < b.left - 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.bottom > b.bottom + 1) return `cut off by .${p.className.split(' ').join('.')}: ${at}`;
      }
      const own = e.matches('button') ? e : e.parentElement!;
      for (const [x, y] of [[0.5, 0.5], ...(e.matches('button, h2') ? [[0.12, 0.2], [0.88, 0.2], [0.12, 0.8], [0.88, 0.8]] : [])] as [number, number][]) {
        const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
        if (!hit || !(own.contains(hit) || e.contains(hit))) return `covered by .${hit?.className ?? 'nothing'}: ${at}`;
      }
      return e.matches('h2') && e.scrollWidth > e.clientWidth + 1 ? `words cut off: ${at}` : '';
    };
    const peek = (e: HTMLElement): string => {
      const r = e.getBoundingClientRect();
      let [top, bottom, left, right] = [Math.max(0, r.top), Math.min(innerHeight, r.bottom), Math.max(0, r.left), Math.min(innerWidth, r.right)];
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue;
        const b = p.getBoundingClientRect();
        [top, bottom, left, right] = [Math.max(top, b.top), Math.min(bottom, b.bottom), Math.max(left, b.left), Math.min(right, b.right)];
      }
      const seen = Math.max(0, bottom - top) * Math.max(0, right - left);
      const words = document.querySelector('.actionbar .action-main')!.getBoundingClientRect();
      const under = Math.max(0, Math.min(right, words.right) - Math.max(left, words.left)) * Math.max(0, Math.min(bottom, words.bottom) - Math.max(top, words.top));
      const at = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      return r.width < 16 ? `too small: ${at}` : seen - under < (r.width * r.height) / 2 ? `mostly hidden: ${at}` : '';
    };
    for (const { what, how } of asks) {
      const all = [...document.querySelectorAll<HTMLElement>(what)].filter(visible);
      if (!all.length) wrong.push(`${what}: not there`);
      for (const e of all) {
        const boxes = scrollers(e);
        const were = boxes.map((b) => b.scrollTop);
        if (how === 'scrolls') for (const b of boxes) {
          const [r, c] = [e.getBoundingClientRect(), b.getBoundingClientRect()];
          if (r.top < c.top || r.bottom > c.bottom) b.scrollTop += r.top + r.height / 2 - c.top - c.height / 2;
        }
        const why = how === 'peeks' ? peek(e) : trouble(e);
        if (why) wrong.push(`${what} "${e.textContent?.trim().slice(0, 24)}" ${why}`);
        boxes.forEach((b, i) => { b.scrollTop = were[i]!; });
      }
    }
    return wrong;
  }, asks);
}
