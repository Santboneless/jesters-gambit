// All that a browser keeps, seen from outside: whatever is damaged in it, every page opens. And the pages that show it: with
// everything on them, the way back is in sight (D-140). How each part reads its own saves: apps/web/test.
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
test.afterEach(async () => { await server.stop(); });

async function openPage(browser: Browser, saves: Record<string, unknown> = {}, width = 1366, height = 768): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height } });
  await ctx.addInitScript((saves) => {
    try {
      sessionStorage.setItem('jg-entered', '1');
      for (const [k, v] of Object.entries(saves)) localStorage.setItem(k, JSON.stringify(v));
    } catch { /* about:blank keeps nothing */ }
  }, saves);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 1, 21, 0));
  await installSpeed(page, SKIP);
  return page;
}

const KEYS = ['jg-daily-4', 'jg-daily', 'jg-daily-played', 'jg-weekly', 'jg-achievements', 'jg-stats', 'jg-bosses', 'jg-road', 'jg-road-level', 'jg-bossrun', 'jg-back', 'jg-cloth', 'jg-look', 'wizard.name', 'wizard.sound.v2'];
const DAMAGED = [
  '{', 'null', '[null]', '5',
  '{"have":{"win":null,"nope":1},"modes":[1,null]}',
  '{"goblin":5,"witch":null,"hydra":{"stars":null}}',
  '{"2026-12-01":{"moves":[{"type":"bid","bid":99},{"type":"?"}],"steps":1e9},"2026-11-30":{"moves":5},"2026-13-45":3}',
  '{"run":{"bosses":2,"damage":5,"began":3,"seed":7,"kit":["purse","purse","?"],"picked":9,"life":-3,"moves":[{"at":0,"move":{"type":"power","id":"crown"}}],"steps":1e12},"best":5,"last":{"bosses":-1}}',
  '{"bots":null,"people":{"bids":[null,[1]]},"row":-4,"longestRow":"x","counted":null}',
];
test('damaged saves: every page still opens, and a run and a deal can be played', async ({ browser }) => {
  const page = await openPage(browser);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  for (const bad of DAMAGED) {
    await page.evaluate(([keys, bad]) => { for (const k of keys) localStorage.setItem(k, bad); }, [KEYS, bad] as const);
    for (const [hash, sign] of [['', page.getByRole('button', { name: 'Play solo' })], ['#solo', page.getByRole('heading', { name: /^Daily deal/ })], ['#stats', page.getByRole('heading', { name: 'Statistics' })], ['#achievements', page.locator('.achievements li').first()],
      ['#story', page.locator('.boss-tile').first()], ['#daily', page.locator('.round')], ['#weekly', page.locator('.round')], ['#road', page.getByRole('button', { name: 'Set out', exact: true }).or(page.getByRole('button', { name: 'Fight', exact: true })).or(page.locator('.offer').first()).or(page.locator('.round'))]] as const) {
      await page.goto('about:blank');
      await page.goto(`${server.url}/${hash}`);
      await expect(sign, `${hash} with ${bad}`).toBeVisible();
    }
  }
  expect(errors).toEqual([]);
});

const OLD = {
  'jg-daily-played': { '2026-11-02': 5, '2026-11-28': 3 },
  'jg-bosses': { goblin: { stars: { medium: 2 }, losses: 0 } },
  'jg-road': { run: null, best: { bosses: 4, damage: 512 }, last: { bosses: 2, damage: 180, began: 5 } },
};
for (const [width, height] of [[1366, 768], [1366, 650], [390, 844]] as const) {
  test(`Solo, the statistics and the achievements at ${width} x ${height}: Back is in sight without scrolling`, { tag: '@quick' }, async ({ browser }) => {
    const page = await openPage(browser, OLD, width, height);
    for (const hash of ['#solo', '#stats', '#achievements']) {
      await page.goto(`${server.url}/${hash}`);
      await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeInViewport({ ratio: 1 });
    }
    if (height !== 768) return;
    // All four ways to play as well, with everything that can stand in their panels.
    await page.goto(`${server.url}/#solo`);
    await expect(page.getByText('Best (Medium): 4 of 9 bosses')).toBeVisible();
    for (const name of ['Continue the story', 'Set up a game', 'Set out', "Play today's deal", "This week's challenge"]) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    // The week with the longest name, for somebody with a streak.
    await page.clock.setFixedTime(new Date(2027, 1, 24, 21, 0));
    await page.addInitScript(() => localStorage.setItem('jg-daily-played', '{"2026-11-02":5,"2027-02-21":3}'));
    await page.reload();
    await expect(page.getByText('Half-blind bidding and the double-edged sword')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeInViewport({ ratio: 1 });
  });
}

test('the home page fits the smallest phone', async ({ browser }) => {
  const page = await openPage(browser, {}, 320, 568);
  await page.goto(server.url);
  const right = (sel: string) => page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().right);
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
  expect(await right('.panel.choice')).toBeLessThanOrEqual(await right('.setup.home'));
});
