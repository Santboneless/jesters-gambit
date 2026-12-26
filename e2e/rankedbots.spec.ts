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
    await expect(page.locator('.rank-ladder tbody tr')).toHaveCount(1);
    await expect(page.locator('.rank-ladder tbody')).toContainText('Ana (you)');
    await shot('page');
    await fits();
  });
}
