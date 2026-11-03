// End-to-end: real browsers against the real server and the built web app.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(3199 + info.workerIndex);
});
test.afterEach(async () => {
  await server.stop();
});

/**
 * Plays this page's turns through the UI until the given round starts: the lowest allowed bid,
 * the first legal card, the first suit, the first free duel number. Runs inside the page.
 */
async function autoplay(page: Page, untilRound: number) {
  await page.evaluate((stopAt) => {
    const w = window as unknown as { __auto?: number };
    clearInterval(w.__auto);
    w.__auto = window.setInterval(() => {
      const round = Number(document.querySelector('.round')?.textContent?.match(/Round (\d+)/)?.[1] ?? 0);
      if (round >= stopAt) return clearInterval(w.__auto);
      const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
      (pick('.duel-picks button') ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
    }, 200);
  }, untilRound);
}
const stopAutoplay = (page: Page) => page.evaluate(() => clearInterval((window as unknown as { __auto?: number }).__auto));
const handOf = (page: Page) => page.getByRole('region', { name: 'Your hand' }).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));

test('two players and a bot play online; the game survives a server crash', async ({ browser }) => {
  // Two separate browser profiles, like two friends on two computers.
  const ana = await (await browser.newContext()).newPage();
  const ben = await (await browser.newContext()).newPage();

  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=[A-Z0-9]{4}/);
  const code = new URL(ana.url()).searchParams.get('room')!;

  await ben.goto(`${server.url}/?room=${code}`);
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await ben.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ana.getByRole('heading', { name: 'Players (2/12)' })).toBeVisible();

  await ana.getByRole('button', { name: 'Add medium bot' }).click();
  await ana.getByRole('button', { name: "I'm ready" }).click();
  await ben.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  for (const p of [ana, ben]) await expect(p.getByText('Round 1 / 20')).toBeVisible();

  // Each player sees only their own hand.
  const [handA, handB] = [await handOf(ana), await handOf(ben)];
  expect(handA).toHaveLength(1);
  expect(handB).toHaveLength(1);
  expect(handA[0]).not.toEqual(handB[0]);

  // Round 1 is played (the bot takes its turn), the server deals round 2 after the break.
  await autoplay(ana, 2);
  await autoplay(ben, 2);
  for (const p of [ana, ben]) await expect(p.getByText('Round 2 / 20')).toBeVisible({ timeout: 30_000 });

  // The score sheet lists the finished round.
  await ana.getByRole('button', { name: 'Score sheet' }).click();
  await expect(ana.locator('#score-sheet tbody tr')).toHaveCount(1);

  // Wait until a human must act (so nothing changes any more), then crash the server.
  const prompts = async () => [await ana.locator('.prompt h2').textContent(), await ben.locator('.prompt h2').textContent()].join(' | ');
  await expect.poll(prompts).toContain('Your turn');
  await ana.waitForTimeout(1000); // the rooms file is written ~0.3 s after a change
  const before = await handOf(ana);
  await server.crash();
  for (const p of [ana, ben]) await expect(p.getByText('Connection lost, reconnecting…')).toBeVisible();

  // Back up: both pages reconnect by themselves, with the same cards, and the game goes on.
  await server.restart();
  for (const p of [ana, ben]) await expect(p.getByText('Connection lost, reconnecting…')).toBeHidden({ timeout: 30_000 });
  expect(await handOf(ana)).toEqual(before);
  await expect(ana.locator('#score-sheet tbody tr')).toHaveCount(1);
  await autoplay(ana, 3);
  await autoplay(ben, 3);
  for (const p of [ana, ben]) await expect(p.getByText('Round 3 / 20')).toBeVisible({ timeout: 40_000 });
  await stopAutoplay(ana);
  await stopAutoplay(ben);
});

test('solo against bots on a phone: round 1, then "Next round"', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 700 }, hasTouch: true })).newPage();
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByText('Round 1 / 15')).toBeVisible();

  await autoplay(page, 2);
  const next = page.getByRole('button', { name: /^Next round/ });
  await expect(next).toBeVisible({ timeout: 30_000 });
  // Solo waits for you (D-030); the summary shows every player.
  await expect(page.locator('.summary tbody tr')).toHaveCount(4);
  await next.click();
  await expect(page.getByText('Round 2 / 15')).toBeVisible();

  // Usable at 320 px: nothing sticks out sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await stopAutoplay(page);
});
