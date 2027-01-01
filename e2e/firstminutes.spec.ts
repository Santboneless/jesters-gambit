// The first minutes of somebody who has never seen the game (D-143), three ways in: who knows no such games learns at the
// table and goes on to a first game; who knows them has a card on the table after four clicks; who was invited needs a name
// and one button, and is called to the table while still learning.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { LESSONS } from '@wizard/game-engine';
import type { LessonMove } from '@wizard/game-engine';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

/** Nothing in the browser's memory but silence. `clicks`: how often a button was pressed. */
async function newcomer(browser: Browser, opts: BrowserContextOptions = {}, speed = SKIP) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    const w = window as unknown as { clicks: number };
    w.clicks = 0;
    addEventListener('click', () => w.clicks++, true);
  });
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  return { page, clicks: () => page.evaluate(() => (window as unknown as { clicks: number }).clicks) };
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const bid = (page: Page) => page.locator('.bids .bid:enabled');
const card = (page: Page) => page.locator('.hand .cardbtn.legal');
const COLOUR: Record<string, string> = { H: 'Crimson', S: 'Azure', C: 'Verdant', D: 'Gold', Z: 'Sorcerer', N: 'Jester' };
const makeMove = (page: Page, m: LessonMove) => ('bid' in m ? page.locator('.bids .bid').nth(m.bid).click()
  : 'play' in m ? page.locator(`.hand .cardbtn.legal[aria-label^="${/[ZN]/.test(m.play) ? COLOUR[m.play[0]!]! : `${COLOUR[m.play[0]!]} ${m.play.slice(1)},`}"]`).first().click()
  : Promise.reject(new Error('the first seven lessons only bid and play')));

test('knows no such games (D-143): the first trick is won after five clicks, and the tutorial leads on to a short first game', async ({ browser }) => {
  const { page, clicks } = await newcomer(browser);
  await page.goto(server.url);
  await button(page, 'Play').click();
  await button(page, 'Show me how').click();
  for (const [i, lesson] of LESSONS.entries()) {
    await expect(page.getByText(`Lesson ${i + 1} / ${LESSONS.length}`)).toBeVisible();
    for (const [k, step] of lesson.steps.entries()) {
      if ('you' in step) await makeMove(page, step.you);
      else if ('next' in step) {
        await expect(page.locator('.coach-next')).toHaveText(step.next);
        await expect(page.locator('.coach-next')).toBeEnabled();
        if (i === 0 && k === lesson.steps.length - 1) expect(await clicks()).toBe(5);
        await page.locator('.coach-next').click();
      }
    }
  }
  const on = button(page, 'Play a short game');
  await expect(async () => {
    if (!await on.isVisible()) await bid(page).or(card(page)).first().click({ timeout: 300 });
    await expect(on).toBeVisible({ timeout: 50 });
  }).toPass({ timeout: 30_000, intervals: [30] });
  await on.click();
  await expect(page.locator('.round')).toContainText('Round 1 / 5');
  await expect(page.locator('body')).toHaveClass(/in-game/);
  // Back leads home, not into the lesson again.
  await page.goBack();
  await expect(button(page, /^Story mode/)).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Set up a game' })).toBeVisible();
});

test('knows such games (D-143): a first card after four clicks, against two easy bots, and you never wait for the others first', { tag: '@quick' }, async ({ browser }) => {
  const { page, clicks } = await newcomer(browser);
  await page.goto(server.url);
  await button(page, 'Play').click();
  await button(page, 'Deal me in').click();
  await expect(page.locator('.round')).toContainText('Round 1 / 5');
  await expect(page.locator('.seat')).toHaveCount(3);
  await bid(page).first().click();
  await card(page).first().click();
  expect(await clicks()).toBe(4);
  // To the end of the round, then out: the home page, and no Jester any more.
  await expect(button(page, 'Next round: deal 2 cards')).toBeVisible();
  await button(page, /Menu/).click();
  await button(page, 'Main menu').click();
  await page.getByRole('dialog').getByRole('button', { name: /Leave|Main menu/ }).last().click();
  await expect(button(page, /^Story mode/)).toBeVisible();
  const again = await page.context().newPage();
  await again.goto(server.url);
  await button(again, 'Play').click();
  await expect(again.locator('.intro')).toHaveCount(0);
  // Free play from the menu still has its settings.
  await again.goto(`${server.url}/#free`);
  await expect(button(again, /^Start: you vs/)).toBeVisible();
});

test('invited on a phone (D-143): a name and one button, the rules while waiting, and the game calls you to the table', async ({ browser }) => {
  const chromium = browser.browserType().name() === 'chromium';
  const host = await newcomer(browser, {}, 1);
  await host.page.goto(server.url);
  await button(host.page, 'Play').click();
  await button(host.page, 'I know the rules').click();
  await expect(host.page.locator('.intro')).toHaveCount(0);
  await host.page.getByPlaceholder('e.g. Sam').fill('Ana');
  await button(host.page, 'Create room').click();
  await expect(host.page).toHaveURL(/room=[A-Z0-9]{4}/);
  await button(host.page, 'Add medium bot').click();
  await button(host.page, "I'm ready").click();

  const guest = await newcomer(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, ...(chromium ? { isMobile: true } : {}) }, 1);
  const { page } = guest;
  await page.goto(host.page.url());
  // Nothing to choose, and nothing that belongs to somebody without an invitation.
  await expect(page.getByRole('heading', { name: /^You are invited to room [A-Z0-9]{4}$/ })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(1);
  for (const name of ['Create room', /^Story mode/, /^Daily deal/]) await expect(button(page, name)).toHaveCount(0);
  await expect(button(page, 'Join')).toBeInViewport({ ratio: 1 });
  await page.getByPlaceholder('e.g. Sam').fill('Ben');
  await button(page, 'Join').click();
  for (const name of ["I'm ready", 'Show me how']) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
  // Ready first: the offer stays, because now there is time for it.
  await button(page, "I'm ready").click();
  await button(page, 'Show me how').click();
  expect(await guest.clicks()).toBeLessThanOrEqual(4); // one of them into the field
  await expect(page.locator('body')).toHaveClass(/game-screen/);
  await expect(page.getByText('Lesson 1 / 7')).toBeAttached();
  await button(host.page, /^Start game with 3/).click();
  await expect(page.getByText('Lesson 1 / 7')).toHaveCount(0);
  await expect(page.locator('.round')).toContainText('Round 1 / 20');
  await page.setViewportSize({ width: 844, height: 390 });
  // What you open during a game stays open.
  await button(page, /Menu/).click();
  await button(page, 'How to play').click();
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
});

test('an invitation on a slow line: Enter before the line is there is not forgotten', async ({ browser }) => {
  const { page } = await newcomer(browser, {}, 1);
  let open = () => {};
  const ready = new Promise<void>((done) => { open = done; });
  await page.routeWebSocket(/.*/, async (ws) => { await ready; ws.connectToServer(); });
  await page.goto(`${server.url}/?room=QQQQ`);
  await page.getByPlaceholder('e.g. Sam').fill('Ben');
  await page.getByPlaceholder('e.g. Sam').press('Enter');
  await expect(button(page, 'Join')).toBeDisabled();
  await expect(page.locator('.link-note')).toContainText('Connecting');
  open();
  await expect(page.locator('.link-note .error')).toContainText(/no room with that code/i); // so it was asked for
});

test('an invitation can be put off (D-143): the menu is one click away, and a room that is gone says so', async ({ browser }) => {
  const { page } = await newcomer(browser, {}, 1);
  await page.goto(`${server.url}/?room=QQQQ`);
  await page.getByPlaceholder('e.g. Sam').fill('Ben');
  await page.getByPlaceholder('e.g. Sam').press('Enter');
  await expect(page.locator('.link-note .error')).toBeVisible();
  await button(page, 'Not now: to the menu').click();
  await expect(button(page, 'Create room')).toBeEnabled(); // the name is still there
  await expect(page).not.toHaveURL(/room=/);
  await expect(page.getByLabel('Room code')).toHaveValue('');
});
