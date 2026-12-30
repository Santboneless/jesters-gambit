// The way of story mode and its tale (D-193), and the help for those who are stuck (D-195). What is open, and when help is
// offered, is tested in apps/web/test/story.test.ts; here somebody plays the last card of a battle and goes on from there.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { BOSS_IDS, TALE, createRng, getPlayerView, sortHand } from '@wizard/game-engine';
import type { Difficulty, StoryBossId } from '@wizard/game-engine';
import { YOU, botMove } from '../apps/web/src/daily.ts';
import { begin, isOver, nextStep, write, yourMove } from '../apps/web/src/savegame.ts';
import { BATTLE, battleOf } from '../apps/web/src/savekinds.ts';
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
async function openPage(browser: Browser, saves: Record<string, unknown> = {}, { size = [1366, 625], still = true }: { size?: readonly [number, number]; still?: boolean } = {}): Promise<Page> {
  const phone = Math.min(...size) < 500;
  const ctx = await browser.newContext({ reducedMotion: still ? 'reduce' : 'no-preference', viewport: { width: size[0], height: size[1] }, hasTouch: phone });
  open.push(ctx);
  await ctx.addInitScript((saves) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    if (localStorage.getItem('test-saved')) return;
    localStorage.setItem('test-saved', '1');
    for (const [k, v] of Object.entries(saves)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, saves);
  const page = await ctx.newPage();
  if (still) await installSpeed(page, SKIP);
  return page;
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
const now = (page: Page) => page.locator('.story-now');
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-bosses')!) as Record<string, { losses: number; row: number; passed?: boolean }>);

/** A battle, saved just before the card that ends it, and the place of that card in the hand. */
function almost(boss: StoryBossId, level: Difficulty, winner: 'you' | 'boss'): { save: string; hand: number } {
  for (let seed = 1; seed < 200; seed++) {
    let t = begin(BATTLE, { boss, level, name: 'You', dealer: 1, seed });
    let last = { save: '', hand: -1 };
    const dice = createRng(seed);
    while (!isOver(BATTLE, t)) {
      const { game } = t.state;
      if (BATTLE.actor(t.state, t.from) !== YOU) { t = nextStep(BATTLE, t)!; continue; }
      const move = winner === 'you' && game.phase !== 'duel' ? botMove(game, YOU, `you ${seed}`, 'hard')! : BATTLE.quick(t.state, YOU, dice)!;
      last = { save: write(BATTLE, t), hand: 'cardId' in move ? sortHand(getPlayerView(game, YOU).hand).findIndex((c) => c.id === move.cardId) : -1 };
      const r = yourMove(BATTLE, t, move);
      if (!r.ok) throw new Error(r.error.message);
      t = r.table;
    }
    if (last.hand >= 0 && battleOf(t.state, t.from).winner === winner) return last;
  }
  throw new Error('no such battle');
}
async function lastCard(page: Page, hand: number) {
  await page.goto(`${server.url}/#story`);
  await button(page, 'Go on fighting').click();
  await expect(page.locator('.hand .cardbtn.legal').first()).toBeVisible();
  await page.locator('.hand .cardbtn').nth(hand).click();
  await expect(page.locator('.overlay-panel h2.ribbon')).toBeVisible({ timeout: 30_000 });
}

test('the tale: the letter, a win, what comes of it, and on to the next stop; every piece once', { tag: '@quick' }, async ({ browser }) => {
  const { save, hand } = almost('goblin', 'medium', 'you');
  const page = await openPage(browser, { 'jg-battle': save });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}/#story`);
  // The letter, page by page, with Enter alone.
  for (const text of TALE.begin) {
    await expect(now(page).locator('.tale .sr-only')).toHaveText(text);
    await page.keyboard.press('Enter');
  }
  await expect(now(page)).toContainText('Stop 1 of 16: Grik the Coin Thief');
  await lastCard(page, hand);
  await expect(page.locator('.overlay-panel h2.ribbon')).toContainText('Victory!');
  await button(page, 'Go on').click();
  // What Grik does then, the stop behind him marked, and the way there.
  await expect(now(page).locator('.tale .sr-only')).toHaveText(TALE.stops.goblin.after);
  await expect(page.locator('.boss-tile.next')).toContainText('Old Clod');
  await expect(page.locator('.boss-tile.beaten')).toHaveCount(1);
  await expect(page.locator('.boss-tile:disabled')).toHaveCount(14);
  await button(page, 'Go on').click();
  await button(page, 'On to the Quarry').click();
  await expect(page.getByRole('heading', { name: /Old Clod/ })).toBeVisible();
  await expect(page.locator('.meet-tale .sr-only')).toHaveText(TALE.stops.golem.arrive);
  // Once: but all of it can be read again.
  await button(page, 'All bosses').click();
  await expect(now(page)).toContainText('Stop 2 of 16');
  await button(page, /^Old Clod/).click();
  await expect(page.locator('.meet-place')).toHaveText('The Quarry');
  await expect(page.locator('.meet-tale')).toHaveCount(0);
  await page.reload();
  await button(page, 'The tale so far').click();
  for (const text of [...TALE.begin, TALE.stops.goblin.arrive, TALE.stops.goblin.after, TALE.stops.golem.arrive]) await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByText(TALE.stops.golem.after)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(now(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('letter by letter, and whoever is faster has it all at once', async ({ browser }) => {
  const page = await openPage(browser, {}, { still: false });
  await page.goto(`${server.url}/#story`);
  const said = now(page).locator('.said');
  await expect.poll(async () => (await said.textContent())!.length).toBeGreaterThan(3);
  const high = (await now(page).boundingBox())!.height;
  expect((await said.textContent())!.length).toBeLessThan(TALE.begin[0]!.length);
  await button(page, 'Go on').click();
  await expect(said).toHaveText(TALE.begin[0]!);
  expect((await now(page).boundingBox())!.height).toBe(high);
  await button(page, 'Skip').click();
  await expect(now(page)).toContainText('Stop 1 of 16');
  await page.reload();
  await expect(now(page)).toContainText('Stop 1 of 16');
});

test('five lost battles in a row: an easier one is offered, and on Easy the next boss, which counts as passed by', async ({ browser }) => {
  test.setTimeout(90_000);
  const before = (at: Difficulty) => ({ goblin: { stars: {}, losses: 4, row: 4, tried: [at] } });
  const told = { told: ['begin', 'goblin'], due: [] };
  const medium = almost('goblin', 'medium', 'boss');
  const one = await openPage(browser, { 'jg-battle': medium.save, 'jg-bosses': before('medium'), 'jg-tale': told }, { size: [667, 331] });
  await lastCard(one, medium.hand);
  await expect(one.locator('.battle-help')).toContainText('5 lost in a row.');
  if (process.env['SHOTS']) await one.screenshot({ path: `${process.env['SHOTS']}/help-667.png` });
  for (const name of ['Try again', 'Try it on Easy', 'All bosses']) await expect(button(one, name)).toBeInViewport({ ratio: 1 });
  await button(one, 'Try it on Easy').click();
  await expect(one.locator('.round')).toHaveText(/Round 1/);
  await button(one, 'Menu').click();
  await expect(one.getByText('Battle: Grik, Easy')).toBeVisible();

  const easy = almost('goblin', 'easy', 'boss');
  const two = await openPage(browser, { 'jg-battle': easy.save, 'jg-bosses': before('easy'), 'jg-tale': told, 'jg-boss-level': 'easy' });
  await lastCard(two, easy.hand);
  if (process.env['SHOTS']) await two.screenshot({ path: `${process.env['SHOTS']}/help-1366.png` });
  await button(two, 'Go on to the next boss').click();
  await expect(now(two).locator('.tale .sr-only')).toHaveText(TALE.by);
  await expect(two.locator('.boss-tile').first()).toContainText('Passed by');
  await button(two, 'Go on').click();
  await expect(button(two, 'On to the Quarry')).toBeFocused();
  await expect(two.getByText('You have passed by Grik.')).toBeVisible();
  await expect(two.getByText('0 of 16 beaten on Easy')).toBeVisible();
  expect((await kept(two))['goblin']).toMatchObject({ losses: 5, row: 5, passed: true });
  // And back whenever you like.
  await button(two, /^Grik/).click();
  await expect(button(two, 'Fight')).toBeVisible();

  // The fourth one says nothing.
  const three = await openPage(browser, { 'jg-battle': easy.save, 'jg-bosses': { goblin: { stars: {}, losses: 9, row: 3, tried: ['easy'] } }, 'jg-tale': told });
  await lastCard(three, easy.hand);
  await expect(button(three, 'All bosses')).toBeVisible();
  await expect(three.locator('.battle-help, button.help')).toHaveCount(0);
});

test('where the way goes on is in sight at once in every window, and nothing sticks out', async ({ browser }) => {
  test.setTimeout(90_000);
  const stars = Object.fromEntries(BOSS_IDS.slice(0, 13).map((id) => [id, { stars: { medium: 2 }, losses: 0, row: 0, tried: ['medium'] }]));
  for (const size of [[1366, 768], [1366, 625], [844, 390], [667, 331], [390, 844], [320, 568]] as const) for (const look of ['medieval', 'clockwork']) {
    const page = await openPage(browser, { 'jg-bosses': stars, 'jg-look': look, 'jg-tale': { told: ['begin'], due: ['king'] } }, { size });
    await page.goto(`${server.url}/#story`);
    await expect(button(page, 'Go on'), `${size} ${look}: after the last win`).toBeInViewport({ ratio: 1 });
    await button(page, 'Go on').click();
    await expect(button(page, /^On to the/), `${size} ${look}: the next stop`).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => {
      const wide = document.documentElement.clientWidth;
      const over = [...document.querySelectorAll('.story-page *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > wide + 1 || r.left < -1); }).map((e) => e.className);
      const cut = [...document.querySelectorAll<HTMLElement>('.boss-tile, .story-now, .story-now button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
      return [...over, ...cut];
    }), `${size} ${look}`).toEqual([]);
  }
});

test('the arrows follow the way: to the right, down, and back to the left', async ({ browser }) => {
  const stars = Object.fromEntries(BOSS_IDS.slice(0, 9).map((id) => [id, { stars: { medium: 1 }, losses: 0, row: 0, tried: [] }]));
  const page = await openPage(browser, { 'jg-bosses': stars, 'jg-tale': { told: ['begin'], due: [] } });
  await page.goto(`${server.url}/#story`);
  await button(page, /^Wanda/).focus();
  await page.keyboard.press('ArrowRight');
  await expect(button(page, /^The Hydra/)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(button(page, /^Ignara/)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(button(page, /^Little Dot/)).toBeFocused();
});
