// The small movements (D-159, apps/web/src/feel.ts): the deal, the card that flies from where it lay, the hand that closes up,
// and things that go away instead of being gone. And that none of it is there with less motion.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

/** The daily deal of one day: always the same cards. */
async function table(browser: Browser, { quiet = false, width = 1366, height = 768 } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: quiet ? 'reduce' : 'no-preference', hasTouch: height < 420 });
  open.push(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
    // The deal, looked at in every frame: how many are in the air, and how many of your cards have opened.
    const seen: { air: number; open: number; at: number }[] = [];
    /** When each of your cards is to open, in ms after the deal begins: exact, however few frames a busy computer finds the time for. */
    const plan: number[] = [];
    Object.assign(window, { seen, plan });
    const look = () => {
      const hand = [...document.querySelectorAll('.hand.dock .cardbtn')];
      if (!seen.length) plan.push(...hand.flatMap((c) => c.getAnimations().map((a) => Number(a.effect!.getComputedTiming().delay))));
      if (hand.length) seen.push({ air: document.querySelectorAll('.deal-air > *').length, open: hand.filter((c) => getComputedStyle(c).opacity === '1').length, at: performance.now() });
      requestAnimationFrame(look);
    };
    look();
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 24, 21, 0));
  await page.goto(`${server.url}/#daily`);
  return page;
}
type Seen = { air: number; open: number; at: number }[];
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);
const hand = (page: Page) => page.locator('.hand.dock .cardbtn');
const legal = (page: Page) => page.locator('.hand.dock .cardbtn.legal');
/** Bids until it is your turn to play. */
async function toPlay(page: Page) {
  await page.locator('.prompt button.bid:enabled').first().click({ timeout: 30_000 });
  await legal(page).first().waitFor({ timeout: 30_000 });
}

for (const [width, height] of [[1366, 768], [844, 390]] as const) {
  test(`the deal at ${width} x ${height}: your cards open one after the other as theirs land, and nothing is left in the air`, { tag: height === 768 ? '@quick' : [] }, async ({ browser }) => {
    const page = await table(browser, { width, height });
    await page.locator('.prompt button.bid:enabled').first().waitFor({ timeout: 30_000 });
    const all = await seen(page);
    const cards = await hand(page).count();
    expect(all[0]!.open, 'not there before they are dealt').toBe(0);
    expect(Math.max(...all.map((s) => s.air))).toBeGreaterThanOrEqual(cards);
    // One after the other, a good moment apart, and never one less open than before.
    const plan = await page.evaluate(() => (window as unknown as { plan: number[] }).plan);
    expect(plan).toHaveLength(cards);
    for (const [i, at] of plan.entries()) if (i) expect(at - plan[i - 1]!, JSON.stringify(plan)).toBeGreaterThan(80);
    const steps = all.map((s) => s.open).filter((n, i, a) => n !== a[i - 1]);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.at(-1)).toBe(cards);
    expect(all.at(-1)!.air).toBe(0);
    await expect(page.locator('.deal-air')).toHaveCount(0);
  });
}

test('your card flies from exactly where it lay, and the others close the gap', async ({ browser }) => {
  const page = await table(browser);
  await toPlay(page);
  const n = await legal(page).count();
  const card = legal(page).nth(n - 1);
  const others = await hand(page).count() - 1;
  // Stop the two movements where they begin, and measure.
  const found = await card.evaluate(async (el) => {
    const id = (el as HTMLElement).dataset['id']!;
    const middle = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2, r.width];
    const lay = middle(el.getBoundingClientRect());
    const were = new Map([...document.querySelectorAll<HTMLElement>('.hand.dock .cardbtn')].map((c) => [c.dataset['id']!, c.getBoundingClientRect().left]));
    (el as HTMLButtonElement).click();
    for (let i = 0; i < 60; i++) {
      const figure = document.querySelector(`.trick figure[data-card="${id}"]`);
      if (figure) {
        const flight = figure.getAnimations().find((a) => (a as CSSAnimation).animationName === 'card-from-hand')!;
        flight.pause();
        flight.currentTime = 0;
        const from = middle(figure.querySelector('.cardwrap')!.getBoundingClientRect());
        const slides = [...document.querySelectorAll<HTMLElement>('.hand.dock .cardbtn')].map((c) => {
          for (const a of c.getAnimations()) if (!('animationName' in a) && !('transitionProperty' in a)) { a.pause(); a.currentTime = 0; }
          return Math.abs(c.getBoundingClientRect().left - were.get(c.dataset['id']!)!);
        });
        return { lay, from, slides };
      }
      await new Promise(requestAnimationFrame);
    }
    return null;
  });
  expect(found).not.toBeNull();
  for (let i = 0; i < 3; i++) expect(Math.abs(found!.from[i]! - found!.lay[i]!), `${found!.from} instead of ${found!.lay}`).toBeLessThan(6);
  expect(found!.slides).toHaveLength(others);
  for (const d of found!.slides) expect(d).toBeLessThan(3);
});

test('under the mouse a card rises and leans towards it, all of it in sight; the table above the hand can still be clicked', async ({ browser }) => {
  const page = await table(browser);
  await toPlay(page);
  const card = legal(page).first();
  await page.mouse.move(4, 4);
  await page.waitForTimeout(400);
  const before = (await card.boundingBox())!;
  await page.mouse.move(before.x + 12, before.y + 30);
  await page.waitForTimeout(400);
  const after = (await card.boundingBox())!;
  expect(before.y - after.y).toBeGreaterThan(10);
  expect(await card.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--ry'))).toMatch(/^-\d/);
  // Not cut off by its row, and the row catches nothing above the cards.
  const row = (await page.locator('.hand.dock').boundingBox())!;
  expect(after.y).toBeGreaterThanOrEqual(row.y - 1);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.hand') === null, [row.x + 20, row.y + 8])).toBe(true);
});

test('a dialog goes away instead of being gone: what is left of it can not be pressed or found, and soon it is gone', async ({ browser }) => {
  const page = await table(browser);
  await toPlay(page);
  await page.keyboard.press('Escape');
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  const left = await page.evaluate(() => {
    const more = new Promise<{ ghosts: number; dead: boolean; roles: number; ids: number }>((done) => {
      new MutationObserver((_, o) => {
        const g = document.querySelector<HTMLElement>('.modal-backdrop.leaving');
        if (!g) return;
        o.disconnect();
        done({ ghosts: document.querySelectorAll('.leaving').length, dead: g.inert && [...g.querySelectorAll('button')].every((b) => b.disabled), roles: g.querySelectorAll('[role="dialog"]').length, ids: g.querySelectorAll('[id]').length });
      }).observe(document.body, { childList: true });
    });
    [...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent!.startsWith('Resume'))!.click();
    return more;
  });
  expect(left).toEqual({ ghosts: 1, dead: true, roles: 0, ids: 0 });
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.leaving')).toHaveCount(0);
  await expect(legal(page).first()).toBeEnabled(); // the game goes on
});

test('back in the middle of a round: no "Round 1", nothing is dealt again, the cards simply lie there', async ({ browser }) => {
  const page = await table(browser);
  await toPlay(page);
  await page.addInitScript(() => {
    new MutationObserver(() => { if (document.querySelector('.herald')) Object.assign(window, { heralded: true }); }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await legal(page).first().waitFor({ timeout: 30_000 });
  const all = await seen(page);
  const cards = await hand(page).count();
  expect(all.every((s) => s.air === 0 && s.open === cards)).toBe(true);
  expect(await page.evaluate(() => 'heralded' in window)).toBe(false);
});

test('with less motion nothing of it is there', { tag: '@quick' }, async ({ browser }) => {
  const page = await table(browser, { quiet: true });
  await page.locator('.prompt button.bid:enabled').first().waitFor({ timeout: 30_000 });
  const all = await seen(page);
  const cards = await hand(page).count();
  expect(all.every((s) => s.air === 0 && s.open === cards)).toBe(true);
  await toPlay(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Resume/ }).click();
  expect(await page.locator('.leaving').count()).toBe(0);
  await legal(page).first().click();
  await expect(page.locator('.trick figure.mine')).toBeVisible();
  expect(await page.locator('.from-hand').count()).toBe(0);
});
