// Does anything lie on something else, is any text cut off, or too small to read? (TEST-31) Measured inside the page, for whatever
// is on the screen at the moment, without a list of what may be there.
import type { Page } from '@playwright/test';

export type Fault = {
  /** `short`: a long name that ends in "…". */
  kind: 'covered' | 'cut' | 'short' | 'small' | 'outside';
  /** What it is, by its classes, and what lies on it or cuts it off. */
  what: string; by: string;
  text: string;
  /** How much of it, 0 to 1; for `small` the size in px; for `cut` how many px are missing. */
  much: number;
  at: string;
};

/** Text smaller than this is hard to read. */
export const LEAST = 12;

export function faults(page: Page, least = LEAST): Promise<Fault[]> {
  return page.evaluate((least) => {
    const found: Fault[] = [];
    // What lets clicks through is seen all the same.
    const all = document.head.appendChild(document.createElement('style'));
    all.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
    const name = (e: Element | null): string => {
      if (!e) return '?';
      const own = (x: Element) => [...x.classList].filter((c) => !/^(more-|your-|active|legal|illegal|over|tight|high)/.test(c)).slice(0, 2).join('.');
      let at: Element | null = e;
      const path: string[] = [];
      while (at && path.length < 2) { const c = own(at); if (c || !path.length) path.unshift(c ? `.${c}` : at.tagName.toLowerCase()); at = at.parentElement; }
      return path.join(' ');
    };
    const alpha = (colour: string) => { const m = colour.match(/[\d.]+/g); return !m ? 0 : m.length > 3 ? Number(m[3]) : 1; };
    /** Something to see here, that hides what lies below. */
    const paints = (e: Element): boolean => {
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden') return false;
      for (let p: Element | null = e; p; p = p.parentElement) if (Number(getComputedStyle(p).opacity) < 0.3) return false;
      if (/^(img|canvas|path|rect|polygon|image)$/i.test(e.tagName)) return true;
      return alpha(s.backgroundColor) > 0.35 || (s.backgroundImage !== 'none' && !/^linear-gradient|^radial-gradient/.test(s.backgroundImage));
    };
    const shown = (e: Element): boolean => {
      for (let p: Element | null = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (Number(s.opacity) < 0.1 || s.visibility === 'hidden' || s.display === 'none') return false; if (/^(inset\(50%\)|inset\(100%\))/.test(s.clipPath) || s.clip === 'rect(0px, 0px, 0px, 0px)') return false; if (s.visibility === 'visible' && p.classList.contains('sr-only')) return false; }
      return true;
    };
    /** What lies on `e` at this point, if anything. */
    const over = (e: Element, x: number, y: number): Element | null => {
      for (const top of document.elementsFromPoint(x, y)) {
        if (top === e || e.contains(top) || top.contains(e)) return null;
        // The parts of a picture belong to it.
        if (paints(top)) return top;
      }
      return null;
    };
    const at = (r: { left: number; top: number; width: number; height: number }) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    // Results, the coin and dialogs lie over the table on purpose: then only they count, and the top bar.
    const front = document.querySelector('.coin-stage') ?? document.querySelector('.table-overlay');
    const counts = (e: Element) => !front || front.contains(e) || !!e.closest('.topbar');
    /** The part that isn't cut off by a box around it; `scrolls`: it can be scrolled to. */
    const inside = (e: Element, r: DOMRect) => {
      let [l, t, right, b] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
      let by: Element | null = null;
      let scrolls = false;
      for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.display === 'inline' || s.display === 'contents' || (s.overflowX === 'visible' && s.overflowY === 'visible')) continue;
        const c = p.getBoundingClientRect();
        if (c.left > l + 0.5 || c.top > t + 0.5 || c.right < right - 0.5 || c.bottom < b - 0.5) { by ??= p; if (/auto|scroll/.test(s.overflowX + s.overflowY)) scrolls = true; }
        [l, t, right, b] = [Math.max(l, c.left), Math.max(t, c.top), Math.min(right, c.right), Math.min(b, c.bottom)];
      }
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) by ??= document.documentElement;
      return { l, t, r: right, b, by, scrolls };
    };
    // ---- texts
    const texts = document.createTreeWalker(document.querySelector('.table.game')!, NodeFilter.SHOW_TEXT);
    for (let n = texts.nextNode(); n; n = texts.nextNode()) {
      const e = n.parentElement!;
      const text = n.textContent!.trim();
      if (!text || !counts(e) || !shown(e) || e.closest('svg, .sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const size = parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom ?? 1);
      let hidden = 0, points = 0, by: Element | null = null, lost = 0, cutter: Element | null = null, reach = false;
      let box: DOMRect | null = null;
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        box ??= r;
        const v = inside(e, r);
        // Letters are lower than their line: a few px of the line above and below are empty.
        const miss = Math.max(v.l - r.left, r.right - v.r, (Math.max(v.t - r.top, r.bottom - v.b) - r.height * 0.18));
        if (miss > 1.5 && miss > lost) { lost = miss; cutter = v.by; reach = v.scrolls; }
        if (v.r - v.l < 2 || v.b - v.t < 2) continue;
        for (const fx of [0.04, 0.27, 0.5, 0.73, 0.96]) for (const fy of [0.35, 0.65]) {
          points++;
          const o = over(e, v.l + (v.r - v.l) * fx, v.t + (v.b - v.t) * fy);
          if (o) { hidden++; by ??= o; }
        }
      }
      if (!box) continue;
      if (size < least - 0.05 && !e.closest('.pcard')) found.push({ kind: 'small', what: name(e), by: '', text, much: Math.round(size * 10) / 10, at: at(box) });
      if (hidden) found.push({ kind: 'covered', what: name(e), by: name(by), text, much: Math.round((hidden / points) * 100) / 100, at: at(box) });
      const dots = cutter && getComputedStyle(cutter).textOverflow === 'ellipsis';
      if (lost && !reach) found.push({ kind: dots ? 'short' : cutter === document.documentElement ? 'outside' : 'cut', what: name(e), by: name(cutter), text, much: Math.round(lost), at: at(box) });
    }
    // ---- plates, cards, buttons
    for (const q of ['.seat', '.trick figure', '.seat-hidden .mcard', '.topbar > *', '.prompt button', '.xseal', '.hand .cardbtn', '.wheel-slot', '.beside-hand button', '.battle-bar > *', '.overlay-foot button', '.coin-half li', '.coin-calls button']) {
      for (const e of document.querySelectorAll(q)) {
        const r = e.getBoundingClientRect();
        if (r.width < 2 || !counts(e) || !shown(e)) continue;
        const v = inside(e, r);
        const bar = q.startsWith('.hand'); // your own cards lie on each other on purpose, and below the window's edge
        let hidden = 0, points = 0, by: Element | null = null;
        if (v.r > v.l && v.b > v.t) for (const fx of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) for (const fy of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
          points++;
          const o = over(e, v.l + (v.r - v.l) * fx, v.t + (v.b - v.t) * fy);
          if (o && !(bar && o.closest('.hand'))) { hidden++; by ??= o; }
        }
        const text = e.textContent!.trim().slice(0, 24);
        if (hidden / Math.max(1, points) > 0.04) found.push({ kind: 'covered', what: q, by: name(by), text, much: Math.round((hidden / points) * 100) / 100, at: at(r) });
        const lost = 1 - (Math.max(0, v.r - v.l) * Math.max(0, v.b - v.t)) / (r.width * r.height);
        if (!bar && !v.scrolls && lost > 0.03) found.push({ kind: v.by === document.documentElement ? 'outside' : 'cut', what: q, by: name(v.by), text, much: Math.round(lost * 100) / 100, at: at(r) });
      }
    }
    all.remove();
    return found;
  }, least);
}
