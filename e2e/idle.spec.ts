// Somebody is there but doesn't play (D-156): real pages at the real server. The pages' clocks are wound on, the server doesn't wait at all.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  process.env['IDLE_AFTER_MS'] = '1'; // the server inherits it
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  delete process.env['IDLE_AFTER_MS'];
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

async function person(browser: Browser, size = { width: 1366, height: 625 }): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: size, hasTouch: size.height < 500 });
  open.push(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  });
  const page = await ctx.newPage();
  await page.clock.install();
  return page;
}
/** Ana (the host), Ben and Cem in one lobby. */
async function lobby(browser: Browser, size?: { width: number; height: number }): Promise<[Page, Page, Page]> {
  const [ana, ben, cem] = [await person(browser, size), await person(browser), await person(browser)];
  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=/);
  for (const [p, name] of [[ben, 'Ben'], [cem, 'Cem']] as const) {
    await p.goto(ana.url());
    await p.getByPlaceholder('e.g. Sam').fill(name);
    await p.getByRole('button', { name: 'Join', exact: true }).click();
  }
  await expect(ana.getByRole('heading', { name: 'Players (3)' })).toBeVisible();
  return [ana, ben, cem];
}
const ready = (p: Page) => p.getByRole('button', { name: "I'm ready", exact: true }).click();
const instead = (p: Page) => p.getByRole('button', { name: 'Let a bot play' });
const turnOf = (p: Page) => p.locator('.seat.active').getAttribute('data-seat');

test('in the lobby the host removes somebody who has gone away; they are told, and the invitation still works', async ({ browser }) => {
  const [ana, ben, cem] = await lobby(browser);
  await expect(ben.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await expect(ana.getByRole('button', { name: 'Remove Ana' })).toHaveCount(0);
  await ana.getByRole('button', { name: 'Remove Cem' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Keep' }).click();
  await expect(ana.getByRole('heading', { name: 'Players (3)' })).toBeVisible();
  await ana.getByRole('button', { name: 'Remove Cem' }).click();
  await ana.getByRole('dialog', { name: 'Remove Cem from the room?' }).getByRole('button', { name: 'Remove' }).click();
  await expect(ben.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  // Cem isn't looking: the words are still there when he is back.
  await cem.clock.fastForward(60_000);
  await expect(cem.getByText('The host took you out of the room (the invitation still works)')).toBeVisible();
  await cem.goto(ana.url());
  await cem.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ana.getByRole('heading', { name: 'Players (3)' })).toBeVisible();
});

for (const [game, size] of [['the game', { width: 1366, height: 625 }], ['the game on a phone', { width: 667, height: 331 }], ['Sealed Fate', { width: 1366, height: 768 }]] as const) {
  test(`${game}: somebody doesn't move, the host lets a bot play, and they take their seat back`, game === 'the game' ? { tag: '@quick' } : {}, async ({ browser }) => {
    const [ana, ben, cem] = await lobby(browser, size);
    if (game === 'Sealed Fate') {
      await ana.getByRole('button', { name: /Additional game modes and options/ }).click();
      await ana.getByText('Sealed Fate (3–5 players)').click();
      await expect(ben.getByText(/five colours/)).toBeVisible();
    }
    for (const p of [ana, ben, cem]) await ready(p);
    await ana.getByRole('button', { name: /^Start game/ }).click();
    const all = { ana, ben, cem };
    for (const p of Object.values(all)) await expect(p.locator('.topbar .round')).toBeVisible();
    // Ana plays; Ben is the one who has gone away.
    const mine = async (p: Page) => (await p.locator('.seat.me').getAttribute('data-seat'))!;
    const ids = { ana: await mine(ana), ben: await mine(ben), cem: await mine(cem) };
    const move = (p: Page) => p.locator('.prompt button.bid:enabled, .xpredict .primary:enabled').first().click();
    for (let i = 0; i < 2 && (await turnOf(ana)) !== ids.ben; i++) {
      const at = (await turnOf(ana))!;
      await move(at === ids.ana ? ana : cem);
      await expect(ana.locator(`.seat.active[data-seat="${at}"]`)).toHaveCount(0);
    }
    expect(await turnOf(ana)).toBe(ids.ben);
    await expect(ana.locator('.prompt h2')).toContainText('Waiting for Ben');
    await expect(instead(ana)).toHaveCount(0);
    for (const p of [ana, cem]) await p.clock.fastForward(20_000);
    await expect(instead(ana)).toHaveCount(0);
    for (const p of [ana, cem]) await p.clock.fastForward(12_000);
    await expect(instead(ana)).toBeInViewport({ ratio: 1 });
    await expect(instead(cem)).toHaveCount(0); // only the host
    await instead(ana).click();
    await expect(ana.locator(`.seat.active[data-seat="${ids.ben}"]`)).toHaveCount(0);
    await expect(ana.locator(`.seat[data-seat="${ids.ben}"]`).getByRole('img', { name: 'BOT PLAYING' })).toBeVisible();
    // Ben is back.
    const back = ben.getByRole('alert').getByRole('button', { name: "I'm back" });
    await expect(back).toBeInViewport({ ratio: 1 });
    await back.click();
    await expect(ben.getByText('a bot is playing for you')).toHaveCount(0);
    await expect(ana.getByRole('img', { name: 'BOT PLAYING' })).toHaveCount(0);
  });
}
