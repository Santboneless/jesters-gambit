// Measuring inside the page, the same in every browser.
import type { BrowserContext } from '@playwright/test';

declare global {
  interface Window {
    /**
     * For code inside the page: where an element is on the screen. Cards are scaled with the CSS `zoom`, and WebKit leaves
     * that out of getBoundingClientRect (D-113). The game has its own (rect.ts); this one is written separately on purpose.
     */
    rectOf(el: Element): DOMRect;
  }
}

export async function installRectOf(ctx: BrowserContext): Promise<void> {
  await ctx.addInitScript(() => {
    window.rectOf = (el) => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.cssText = 'position: fixed; width: 10px; zoom: 2';
      const wide = probe.getBoundingClientRect().width;
      probe.remove();
      const r = el.getBoundingClientRect();
      if (wide === 20) return r;
      let z = 1;
      for (let e: Element | null = el; e; e = e.parentElement) z *= Number(getComputedStyle(e).zoom);
      return new DOMRect(r.x * z, r.y * z, r.width * z, r.height * z);
    };
  });
}
