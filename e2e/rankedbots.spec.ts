// Bots at a ranked table (D-151): somebody waits alone, bots take the empty seats, and the match counts.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';

/** Instead of two minutes: long enough to read the page. */
const WAIT_MS = 6000;
let server: TestServer;
let context: BrowserContext;
test.beforeEach(async ({}, info) => {
  process.env['RANKED_BOTS_AFTER_MS'] = String(WAIT_MS); // the server inherits it
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + 50 + info.workerIndex);
});
test.afterEach(async () => {
  delete process.env['RANKED_BOTS_AFTER_MS'];
  await context.close();
  await server.stop();
});

async function openPage(browser: Browser, viewport: { width: number; height: number }): Promise<Page> {
  context = await browser.newContext({ viewport });
  await context.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  });
  return context.newPage();
}
/** Plays this page's turns: the lowest bid, the first legal card, the first suit, the first free number. */
const autoplay = (page: Page) => page.evaluate(() => {
  setInterval(() => {
    const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
    (pick('.coin-calls button') ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
  }, 200);
});

test('the ranked page while a match goes on without you: when it is over, there is a new rating and nothing to go back to', async ({ browser }) => {
  const page = await openPage(browser, { width: 844, height: 390 });
  // The server says so once, and the next time it is over.
  let asked = 0;
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const line = ws.connectToServer();
    line.onMessage((data) => {
      const m = JSON.parse(String(data));
      if (m.t !== 'ranking') return ws.send(data);
      asked += 1;
      const last = { at: 1, place: 4, of: 4, rating: 1180, change: -20 };
      ws.send(JSON.stringify(asked === 1 ? { ...m, inMatch: true } : { ...m, me: { ...m.me, rating: 1180, games: 1, place: 1, history: [last] } }));
    });
  });
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Ranked play' }).click();
  await expect(page.getByRole('button', { name: 'Back to your match' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Find a match' })).toBeVisible();
  await expect(page.locator('.rating-now')).toHaveText('1180');
  await expect(page.locator('.rating-chart figcaption')).toContainText('4th of 4');
  // It doesn't go on asking.
  await page.waitForTimeout(3500);
  expect(asked).toBe(2);
});
test('looking for a match with the keyboard: after stopping, Enter looks again', async ({ browser }) => {
  const page = await openPage(browser, { width: 1366, height: 625 });
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Ranked play' }).click();
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.keyboard.press('Enter');
  for (const key of ['Escape', 'Enter']) {
    await expect(page.getByRole('button', { name: 'Stop looking' })).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.getByRole('button', { name: 'Find a match' })).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('button', { name: 'Stop looking' })).toBeVisible();
});

const SIZES = [{ width: 1280, height: 720 }, { width: 375, height: 667 }, { width: 320, height: 568 }, { width: 667, height: 375 }, { width: 768, height: 1024 }];
for (const size of SIZES) {
  test(`ranked play with bots (R01), ${size.width} px: nobody comes, bots fill the table, are marked as bots, and the match counts`, async ({ browser }) => {
    const page = await openPage(browser, size);
    const shot = async (name: string) => { if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/bots-${size.width}-${name}.png` }); };
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.goto(server.url);
    await page.getByRole('button', { name: 'Ranked play' }).click();
    await expect(page.getByText('If nobody comes for 2 minutes, bots of about your strength fill the table.')).toBeVisible();
    await page.getByPlaceholder('e.g. Sam').fill('Ana');
    await shot('before');
    await page.getByRole('button', { name: 'Find a match' }).click();
    const promise = page.getByText(/If nobody else comes, bots rated 1200 take the empty seats in 0:0\d\./);
    await expect(promise).toBeVisible();
    await promise.scrollIntoViewIfNeeded();
    await shot('looking');
    await fits();

    // Three bots, each marked as one and with its rating.
    await expect(page.getByText('Round 1 / 10')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Bot, rating 1200' })).toHaveCount(3);
    await expect(page.locator('.seat-tag.bot')).toHaveCount(3);
    for (const tag of await page.locator('.seat-tag.bot').all()) await expect(tag).toBeVisible();
    await page.waitForTimeout(1500);
    await shot('table');

    // The match is made to end after its first round, with scores far apart, so that the coin has nothing to say.
    await server.crash();
    const saved = JSON.parse(readFileSync(server.roomsFile, 'utf8'));
    saved.rooms[0].game.config.rounds = 1;
    Object.keys(saved.rooms[0].game.scores).forEach((id, i) => (saved.rooms[0].game.scores[id] = 100 * i));
    writeFileSync(server.roomsFile, JSON.stringify(saved));
    await server.restart();
    await autoplay(page);
    const table = page.getByRole('table', { name: 'New ratings' });
    await expect(table.getByRole('row')).toHaveCount(5, { timeout: 60_000 });
    await expect(table.getByRole('row', { name: /bot .* 1200 –/ })).toHaveCount(3);
    await expect(page.getByText('A bot keeps its rating. Yours counts as usual.')).toBeVisible();
    expect(await page.locator('.summary-wrap').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    await fits();
    await page.waitForTimeout(500);
    await shot('result');
    await table.scrollIntoViewIfNeeded();
    await shot('result-table');

    // On the page: the match is in the history with its bots, and nobody but Ana is on the ladder.
    await page.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page.locator('.rating-chart figcaption')).toHaveText(/^Last match: \d(st|nd|rd|th) of 4 \(3 bots\), /);
    await expect(page.locator('.rank-list tbody tr')).toHaveCount(1);
    await expect(page.locator('.rank-list tbody')).toContainText('Ana (you)');
    await shot('page');
    await fits();
  });
}
