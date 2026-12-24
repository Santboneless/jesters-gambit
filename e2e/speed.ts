// Faster time for the browser tests (D-090). Most of a test's minutes are the game being polite: bots that think, cards
// that act, a trick that stays on the table. `openPage(browser, options, 5)` makes all clocks of that page run five times as
// fast: timers, Date.now, performance.now, the time animation frames are told, and CSS animations. The app knows nothing
// about it and goes through the same steps in the same order, so there is no "test mode" that could end up in a real game.
// SKIP goes further, for every test that isn't about an animation: openPage also asks for "reduce motion", so the game leaves
// its animations out as it does for players who want that, and the pauses that are left (bots, a finished trick) take no time.
// Tests about timing itself, and online games (the server keeps real time), stay at speed 1.
import type { Page } from '@playwright/test';

/** No animations, and next to no pauses: a bot thinks for 25 ms. */
export const SKIP = 40;

type Warped = { __speed?: (rate: number) => void };

export async function installSpeed(page: Page, speed: number): Promise<void> {
  await page.addInitScript(([first, chromium]) => {
    let rate = first;
    const now = performance.now.bind(performance);
    const date = Date.now.bind(Date);
    // Warped time = base + (real time since `from`) × rate; a new rate goes on from where the clock stands.
    let from = now();
    let base = from;
    const lead = date() - from;
    const warp = (t: number) => base + (t - from) * rate;
    performance.now = () => warp(now());
    Date.now = () => Math.round(lead + warp(now()));
    const later = window.setTimeout.bind(window);
    const again = window.setInterval.bind(window);
    const frame = window.requestAnimationFrame.bind(window);
    window.setTimeout = ((f: TimerHandler, ms = 0, ...a: unknown[]) => later(f, ms / rate, ...a)) as typeof window.setTimeout;
    window.setInterval = ((f: TimerHandler, ms = 0, ...a: unknown[]) => again(f, ms / rate, ...a)) as typeof window.setInterval;
    // Chromium's switch for CSS animations (below) speeds up the time a frame is told too: there it is the clock's.
    window.requestAnimationFrame = (f) => frame((t) => f(warp(chromium ? now() : t)));
    (window as Warped).__speed = (r) => {
      const t = now();
      base = warp(t);
      from = t;
      rate = r;
    };
    // CSS animations, where Chromium's switch for them is missing: every new one gets the rate in the frame it starts in.
    const css = () => {
      for (const a of document.getAnimations()) if (a.playbackRate !== rate) a.playbackRate = rate;
      frame(css);
    };
    if (!chromium) frame(css);
  }, [speed, isChromium(page)] as const);
  await cssSpeed(page, speed);
}

const isChromium = (page: Page) => page.context().browser()?.browserType().name() === 'chromium';
const sessions = new WeakMap<Page, Awaited<ReturnType<ReturnType<Page['context']>['newCDPSession']>>>();
/** Chromium has a switch for the speed of all CSS animations; in the others the page does it (installSpeed). */
async function cssSpeed(page: Page, rate: number) {
  if (!isChromium(page)) return;
  let cdp = sessions.get(page);
  if (!cdp) {
    sessions.set(page, (cdp = await page.context().newCDPSession(page)));
    await cdp.send('Animation.enable');
  }
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
}

/** From now on this fast (1: real time), for the part of a test where a moment has to be seen. */
export async function setSpeed(page: Page, rate: number): Promise<void> {
  await page.evaluate((r) => (window as Warped).__speed?.(r), rate);
  await cssSpeed(page, rate);
}

/**
 * Skips up to a moment: real time from when there are `count` of these on the page. It is noticed inside the page, before
 * the game goes on; a call from the test would come too late. Choose a moment just before the one to look at.
 */
export async function stopAt(page: Page, selector: string, count: number): Promise<void> {
  await page.evaluate(([sel, n]) => {
    const seen = new MutationObserver(() => {
      if (document.querySelectorAll(sel).length < n) return;
      seen.disconnect();
      (window as Warped).__speed?.(1);
    });
    seen.observe(document.body, { childList: true, subtree: true });
  }, [selector, count] as const);
}
