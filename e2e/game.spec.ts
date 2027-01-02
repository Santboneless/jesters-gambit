// End-to-end: real browsers against the real server and the built web app.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page, Route } from '@playwright/test';
import { BOSS_IDS, LESSONS, MODE_LESSONS, answerTo } from '@wizard/game-engine';
import type { LessonMove } from '@wizard/game-engine';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installRectOf } from './rect.ts';
import { SKIP, installSpeed, setSpeed, stopAt } from './speed.ts';
import { skipTale } from './told.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
/** Closed after each test: pages left open keep playing and slow down the tests after them. */
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

/**
 * How a test gets through a game against bots (speed.ts). SKIP is the normal choice: no animations at all, and no pauses.
 * FAST and SLOW play every animation, only faster: for tests that look at one, or at every frame of a game.
 */
const FAST = 6;
const SLOW = 3;

/**
 * A page in its own browser profile (like a separate computer), with the game's sound and music off. Unless it is `fresh`,
 * it is past the title page and knows the Jester already (D-093).
 */
async function openPage(browser: Browser, opts: BrowserContextOptions = {}, speed = 1, fresh = false): Promise<Page> {
  const ctx = await browser.newContext({ ...(speed === SKIP ? { reducedMotion: 'reduce' } : {}), ...opts });
  await skipTale(ctx);
  open.push(ctx);
  await installRectOf(ctx);
  await ctx.addInitScript((known) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    if (!known) return;
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  }, !fresh);
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  return page;
}

/**
 * Plays this page's turns through the UI until the given round starts: the lowest allowed bid,
 * the first legal card, the first suit, the crown for a tie, "Decline" for the double-edged
 * sword. Runs inside the page.
 */
async function autoplay(page: Page, untilRound: number) {
  await page.evaluate((stopAt) => {
    const w = window as unknown as { __auto?: number };
    clearInterval(w.__auto);
    w.__auto = window.setInterval(() => {
      const round = Number(document.querySelector('.round')?.textContent?.match(/Round (\d+)/)?.[1] ?? 0);
      if (round >= stopAt) return clearInterval(w.__auto);
      const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
      const decline = [...document.querySelectorAll<HTMLButtonElement>('.de-panel button')].find((b) => b.textContent === 'Decline');
      (pick('.coin-calls button') ?? decline ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
    }, 200);
  }, untilRound);
}
const stopAutoplay = (page: Page) => page.evaluate(() => clearInterval((window as unknown as { __auto?: number }).__auto));
const handOf = (page: Page) => page.getByRole('region', { name: 'Your hand' }).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));

/** The themes are a page of Settings, which open from the home page and from the Menu of a game (D-170). */
async function openLook(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Look' }).click();
}
/** A value on the setup page: "Rounds", "Time", "Cards"… (D-172) */
const fact = (page: Page, name: string) => page.locator('.game-facts > div', { has: page.getByText(name, { exact: true }) }).locator('dd');

test('two players and a bot play online; the game survives a server crash', async ({ browser }) => {
  // Two separate browser profiles, like two friends on two computers.
  const ana = await openPage(browser);
  const ben = await openPage(browser);

  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=[A-Z0-9]{4}/);
  const code = new URL(ana.url()).searchParams.get('room')!;

  await ben.goto(`${server.url}/?room=${code}`);
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await ben.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ana.getByRole('heading', { name: 'Players (2)' })).toBeVisible();

  await ana.getByRole('button', { name: 'Add medium bot' }).click();
  await ana.getByRole('button', { name: "I'm ready" }).click();
  await ben.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  for (const p of [ana, ben]) await expect(p.getByText('Round 1 / 20')).toBeVisible();

  // Each player sees only their own hand.
  const [handA, handB] = [await handOf(ana), await handOf(ben)];
  expect(handA).toHaveLength(1);
  expect(handB).toHaveLength(1);
  // Every number card exists once; Sorcerers and Jesters don't, so both may hold one.
  if (!/Sorcerer|Jester/.test(handA[0]!)) expect(handA[0]).not.toEqual(handB[0]);

  // Round 1 is played (the bot takes its turn), the server deals round 2 after the break.
  await autoplay(ana, 2);
  await autoplay(ben, 2);
  for (const p of [ana, ben]) await expect(p.getByText('Round 2 / 20')).toBeVisible({ timeout: 30_000 });

  // The score sheet (the cup in the top bar) lists the finished round.
  await ana.getByRole('button', { name: 'Scoreboard' }).click();
  await expect(ana.locator('#score-sheet thead [data-round]')).toHaveCount(1);
  await ana.getByRole('button', { name: 'Resume game' }).click();

  // Wait until a human must act (so nothing changes any more), then crash the server.
  const prompts = async () => [await ana.locator('.prompt h2').textContent(), await ben.locator('.prompt h2').textContent()].join(' | ');
  await expect.poll(prompts).toMatch(/Your turn|You begin/);
  await ana.waitForTimeout(1000); // the rooms file is written ~0.3 s after a change
  const before = await handOf(ana);
  await server.crash();
  for (const p of [ana, ben]) await expect(p.getByText('Connection lost, reconnecting…')).toBeVisible();

  // Back up: both pages reconnect by themselves, with the same cards, and the game goes on.
  await server.restart();
  for (const p of [ana, ben]) await expect(p.getByText('Connection lost, reconnecting…')).toBeHidden({ timeout: 30_000 });
  expect(await handOf(ana)).toEqual(before);
  await ana.getByRole('button', { name: 'Scoreboard' }).click();
  await expect(ana.locator('#score-sheet thead [data-round]')).toHaveCount(1);
  await ana.getByRole('button', { name: 'Resume game' }).click();
  await autoplay(ana, 3);
  await autoplay(ben, 3);
  for (const p of [ana, ben]) await expect(p.getByText('Round 3 / 20')).toBeVisible({ timeout: 40_000 });
  await stopAutoplay(ana);
  await stopAutoplay(ben);
});

test('solo against bots on a phone: menus upright, the table sideways; round 1, then "Next round" (D-141)', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: browser.browserType().name() !== 'firefox' }, SKIP);
  const turn = page.getByRole('heading', { name: 'Turn your phone sideways' });
  await page.goto(server.url);
  await page.getByRole('button', { name: /^Free play/ }).click();
  await page.getByRole('button', { name: 'Set up a game' }).click();
  await expect(turn).toBeHidden();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  // Upright there is nothing but the request to turn it. Turning it is enough.
  await expect(turn).toBeVisible();
  expect(await page.evaluate(() => document.elementsFromPoint(innerWidth / 2, innerHeight - 40)[0]?.closest('.turn-phone') !== null)).toBe(true);
  await page.setViewportSize({ width: 700, height: 320 });
  await expect(turn).toBeHidden();
  await expect(page.getByText('Round 1 / 15')).toBeVisible();

  await autoplay(page, 2);
  const next = page.getByRole('button', { name: /^Next round/ });
  await expect(next).toBeVisible({ timeout: 30_000 });
  // Solo waits for you (D-030); the summary shows every player.
  await expect(page.locator('.summary tbody tr')).toHaveCount(4);
  await next.click();
  await expect(page.getByText('Round 2 / 15')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await stopAutoplay(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(turn).toBeVisible();
});

test('keyboard only: a solo round played with Tab and Enter (D02)', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  const focused = () => page.evaluate(() => {
    const e = document.activeElement as HTMLButtonElement | null;
    return e && e !== document.body ? `${e.className}|${e.textContent?.trim()}|${e.disabled}` : '';
  });

  // Tab to the start button and press Enter. The page is a part of its own that is loaded first (later.tsx): twenty Tabs are
  // pressed in less time than that can take, and on the empty page they lead nowhere.
  await expect(page.getByRole('button', { name: /^Start: you vs/ })).toBeVisible();
  for (let i = 0; i < 20 && !(await focused()).includes('Start: you vs'); i++) await page.keyboard.press('Tab');
  expect(await focused()).toContain('Start: you vs');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Round 1 / 15')).toBeVisible();

  // From here on only Enter: on each of your turns focus moves to your first possible move by itself.
  const actionFocused = () =>
    page.waitForFunction(() => {
      const e = document.activeElement as HTMLButtonElement | null;
      return !!e && !e.disabled && e.matches('.prompt button.bid, .hand .cardbtn.legal, .next-round-btn');
    }, null, { timeout: 30_000 });
  for (let presses = 0; !(await page.getByText('Round 2 / 15').isVisible()); presses++) {
    expect(presses, 'too many turns for round 1').toBeLessThan(5);
    await actionFocused();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
  }
  // Round 2: Tab picks another bid, and focus stays where you put it.
  await actionFocused();
  await page.keyboard.press('Tab');
  expect(await focused()).toMatch(/^bid\|1\|false$/);
  await page.waitForTimeout(300); // 12 s for the game
  expect(await focused()).toMatch(/^bid\|1\|false$/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.seat').filter({ has: page.locator('.seat-name', { hasText: /^You/ }) }).locator('.seat-stats')).toContainText('bid 1');
});

test('keyboard (D-098): a number chooses and Space plays, R and Q pressed twice restart a battle and leave it', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(server.url);
  const keys = page.keyboard;
  const dialog = page.getByRole('dialog');
  const focus = () => page.evaluate(() => document.activeElement?.textContent ?? '');

  // From the home page to the table with arrows and Enter; Escape goes back a page. While you type, letters are letters.
  const name = page.getByPlaceholder('e.g. Sam');
  await name.click();
  await keys.type('Mrs Quick 5');
  await expect(name).toHaveValue('Mrs Quick 5');
  await keys.press('ArrowDown'); // out of the field
  await expect.poll(focus).toContain('Create room');
  await keys.press('ArrowLeft'); // what lies beside it: today's deal
  await expect(page.getByRole('region', { name: /^Today/ }).getByRole('button').first()).toBeFocused();
  await keys.press('ArrowLeft');
  await expect(page.getByRole('region', { name: 'Solo' }).locator('button:focus')).toHaveCount(1);
  await page.getByRole('button', { name: /^Free play/ }).focus();
  await keys.press('Enter');
  await expect(page.getByRole('button', { name: 'Set up a game' })).toBeVisible();
  await keys.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Set up a game' })).toBeFocused();
  await keys.press('Escape');
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  await page.goto(`${server.url}/#story`);
  await page.getByRole('button', { name: /^Grik/ }).click();
  await expect(page.locator('.be')).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Fight' }).click();

  // Your bid: a number only chooses, Space sends it. No key does anything to the table while the Menu is open.
  const bid = page.locator('button.bid');
  await expect(bid.first()).toBeEnabled({ timeout: 20_000 });
  await keys.press('1');
  await expect(bid.nth(1)).toBeFocused();
  await keys.press('ArrowLeft');
  await expect(bid.nth(0)).toBeFocused();
  await keys.press('Escape');
  await expect(dialog).toContainText('Battle: Grik');
  await keys.press('1');
  await keys.press('ArrowDown');
  await expect(dialog.getByRole('button', { name: 'Restart battle' })).toBeFocused();
  await keys.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(bid.nth(0)).toBeFocused();
  await keys.press('1');
  await keys.press('Space');
  const mine = page.locator('.seat.me');
  await expect(mine.locator('.seat-stats')).not.toContainText('bidding');

  // Your card: it has a number, and nothing is played until Space.
  const card = page.locator('.hand .cardbtn.legal');
  await expect(card).toHaveCount(1, { timeout: 20_000 });
  await page.mouse.click(5, 400); // the mouse was used in between: nothing is chosen
  await keys.press('Space');
  await expect(card).toBeFocused();
  await keys.press('Space');
  await expect(page.locator('.hand .cardbtn')).toHaveCount(0);
  const next = page.getByRole('button', { name: /^Next round/ });
  await expect(next).toBeFocused({ timeout: 20_000 });
  await keys.press('Enter');
  await expect(page.locator('.round')).toHaveText(/Round 2/);

  // The rest of the bar.
  // (In a fight the scoreboard has its rounds, D-197.)
  for (const [key, title] of [['s', 'The fight so far'], ['k', 'Settings'], ['o', 'Settings']] as const) {
    await keys.press(key);
    await expect(dialog.getByRole('heading', { name: title })).toBeVisible();
    await keys.press(key);
    await expect(dialog).toHaveCount(0);
  }
  await keys.press('h');
  await expect(page.locator('.tip-pop')).toContainText('Battle: Grik');
  await keys.press('Escape'); // closes that, and doesn't open the Menu
  await expect(page.locator('.tip-pop')).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  const sound = () => page.evaluate(() => JSON.parse(localStorage.getItem('wizard.sound.v2')!).muted as boolean);
  expect(await sound()).toBe(true);
  await keys.press('m');
  expect(await sound()).toBe(false);

  // Things go south: once asks, twice does it. A key held down counts once.
  await keys.press('r');
  await expect(dialog).toContainText('Restart this battle?');
  await keys.press('Escape');
  await expect(page.locator('.round')).toHaveText(/Round 2/);
  await keys.down('r');
  await keys.down('r');
  await expect(dialog).toContainText('Restart this battle?');
  await keys.up('r');
  await keys.press('r');
  await expect(page.locator('.round')).toHaveText(/Round 1/);
  await expect(page.locator('.vs')).toHaveCount(0);
  await keys.press('q');
  await expect(dialog).toContainText('Leave to the main menu?');
  await keys.press('q');
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
});

for (const [w, h] of [[1366, 768], [390, 844], [844, 390]] as const) {
  test(`the buttons at the top (D-098): scoreboard and sound have their own, and the Menu is short, at ${w}x${h}`, w === 1366 ? { tag: '@quick' } : {}, async ({ browser }) => {
    const touch = w === 844; // the other small one is a narrow window on a computer
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: touch });
    await page.goto(`${server.url}/#free`);
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    const bar = page.locator('.topbar');
    await bar.getByRole('button', { name: 'Scoreboard' }).click();
    await expect(page.getByRole('dialog')).toContainText('No round has finished yet');
    await page.getByRole('button', { name: 'Resume game' }).click();

    // The small menu for sound and music, inside the window; a click elsewhere closes it.
    await bar.getByRole('button', { name: 'Sound and music settings' }).click();
    const panel = bar.locator('.sound-panel');
    await expect(panel.getByRole('checkbox', { name: 'Music' })).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w);
    await panel.getByRole('checkbox', { name: 'Sound' }).check();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wizard.sound.v2')!).muted)).toBe(false);
    // On a phone with a finger (Playwright's Firefox sends no pointerdown for a mouse on a touch screen).
    if (touch) await page.touchscreen.tap(w / 2, h - 8);
    else await page.mouse.click(w / 2, h - 8);
    await expect(panel).toHaveCount(0);

    // The Menu: three buttons, and small ones for the rest. All of it is in sight.
    await bar.getByRole('button', { name: 'Menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu.locator('.menu-list button')).toHaveText([/^Resume game/, /^New game/, /^Main menu/]);
    await expect(menu.getByRole('button', { name: 'How to play' })).toBeVisible();
    expect(await menu.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  });
}

test('12 players on a phone: compact seats, and your move is on the first screen (X02)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 812, height: 375 }, hasTouch: true }, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByLabel('Opponents').selectOption('11');
  await page.getByRole('button', { name: /^Start: you vs 11/ }).click();
  await expect(page.getByText('Round 1 / 10')).toBeVisible();

  // The plates are narrow, with the score as text; the big shields are hidden.
  const seats = page.getByRole('region', { name: 'Scoreboard' }).locator('.seat');
  await expect(seats).toHaveCount(12);
  await expect(seats.first().locator('.seat-score')).toBeVisible();
  await expect(seats.first().locator('.shield-frame')).toBeHidden();

  // Without scrolling, the bid buttons are on screen, and nothing sticks out sideways.
  const bid = page.locator('.prompt button.bid').first();
  await expect(bid).toBeEnabled();
  const box = (await bid.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('half-blind bidding (EX4): face-down cards, the others\' hidden cards on their seats, reveal after the bids', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Half-blind bidding').click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText('Half-blind bidding');

  // Round 1: one card each, nothing hidden.
  await expect(page.locator('.hand .facedown')).toHaveCount(0);
  await autoplay(page, 2);
  await page.getByRole('button', { name: /^Next round/ }).click({ timeout: 30_000 });
  await stopAutoplay(page);

  // Round 2: one of your two cards is face down; each bot's seat shows the card it can't see.
  await expect(page.getByText('Round 2 / 15')).toBeVisible();
  await expect(page.locator('.hand .facedown')).toHaveCount(1);
  await expect(page.locator('.hand button.cardbtn')).toHaveCount(1);
  await expect(page.locator('.seat-hidden')).toHaveCount(3);
  await expect(page.locator('.seat-hidden .mcard')).toHaveCount(3);
  await expect(page.locator('.mod-hint')).toContainText('1 of your cards stays face down');

  // Once every bid is in, both cards are yours to see.
  await page.locator('.prompt button.bid:enabled').first().click({ timeout: 30_000 });
  await expect(page.locator('.hand .facedown')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.hand button.cardbtn')).toHaveCount(2);
  await expect(page.locator('.seat-hidden')).toHaveCount(0);
});

test('stacked decks (EX10): two cards from everybody, the second one half over the first, and as many bids as tricks', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  const decks = page.getByLabel('Decks', { exact: true });
  await expect(decks).toBeDisabled(); // only with the mode
  await page.getByText('Stacked decks', { exact: true }).click();
  await decks.selectOption('Three');
  await expect(page.locator('.game-facts')).toContainText('164');
  await expect(page.locator('.game-facts dd')).toHaveText(['10', /min/, '164', '4, from 1 to 13', '4', '4']); // never more than four Sorcerers and four Jesters (D-192)
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText('Stacked decks');

  // Round 1: two cards each and one trick, so the bids are 0 and 1.
  await expect(page.locator('.hand button.cardbtn')).toHaveCount(2);
  await expect(page.locator('.bid-meter')).toContainText('Tricks 1');
  await expect(page.locator('.prompt button.bid')).toHaveText(['0', '1'], { timeout: 30_000 });
  await page.locator('.prompt button.bid').first().click();
  await expect(page.locator('.prompt h2')).toHaveText('Your turn: play your first card', { timeout: 30_000 });
  await page.locator('.cardbtn.legal').first().click();
  await expect(page.locator('.prompt h2')).toHaveText('Your turn: play your second card', { timeout: 30_000 });
  const mine = page.locator('.trick figure.mine');
  await expect(mine).toHaveCount(1);
  const before = (await mine.boundingBox())!;
  // The full table has to stay long enough to be looked at, also when yours is the last card.
  if ((await page.locator('.trick figure').count()) === 7) await setSpeed(page, 1);
  else await stopAt(page, '.trick figure', 7);
  await page.locator('.cardbtn.legal').first().click();
  await expect(page.locator('.trick figure')).toHaveCount(8, { timeout: 30_000 });
  // The first one stays where it is and as big as it is; the second lies half over it.
  const [first, second] = [(await mine.first().boundingBox())!, (await mine.last().boundingBox())!];
  expect(Math.abs(first.x - before.x) + Math.abs(first.width - before.width)).toBeLessThan(2);
  expect(second.x).toBeGreaterThan(first.x);
  expect(second.x).toBeLessThan(first.x + first.width);
  await expect(page.locator('.trick figure.won')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Next round: deal 4 cards' })).toBeVisible({ timeout: 30_000 });
});

test('teams and side bets (EX6 + EX5): team badges and totals, a secret side bet, scored in the summary', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Teams', { exact: true }).click();
  await page.getByText('Side bets', { exact: true }).click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText(['Side bets', 'Teams']);

  // Four players: two teams of two, and a team score strip.
  await expect(page.locator('.seat .team-badge')).toHaveText(['Team A', 'Team B', 'Team A', 'Team B']);
  await expect(page.locator('.team-strip .team-score')).toHaveCount(2);

  // Your turn to bid: the bids wait until a side bet is complete (or "No bet").
  const picker = page.getByRole('group', { name: 'Side bet' });
  await expect(picker).toBeVisible({ timeout: 30_000 });
  const target = picker.locator('.sb-btn').nth(1);
  const targetName = (await target.textContent())!;
  await target.click();
  await expect(page.locator('.prompt button.bid').first()).toBeDisabled();
  await picker.locator('.sb-btn.num').first().click();
  await page.locator('.prompt button.bid:enabled').first().click();
  await expect(page.locator('.seat', { hasText: targetName }).locator('.sb-marker')).toHaveText('your bet: 0');

  // Round 1 ends (one card each): the summary shows the side bet and its points.
  await autoplay(page, 2);
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 30_000 });
  await stopAutoplay(page);
  await expect(page.locator('.summary th', { hasText: 'Side bet' })).toBeVisible();
  await expect(page.locator('.summary .sb-cell').filter({ hasText: targetName }).first()).toContainText(/[+-]\d+/);
});

test('double-edged sword and chaos (EX7 + EX8): change a bid, hands pass left, scored as bidder and holder', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Double-edged sword', { exact: true }).click();
  await page.getByText('Absolute chaos', { exact: true }).click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText(['Absolute chaos', 'Double-edged sword']);

  // Rounds 1 and 2: no double-edged sword yet.
  for (const next of [2, 3]) {
    await autoplay(page, next);
    await page.getByRole('button', { name: /^Next round/ }).click({ timeout: 40_000 });
    await stopAutoplay(page);
  }
  await expect(page.getByText('Round 3 / 15')).toBeVisible();

  // Round 3: bid 1, then on your turn change someone's bid (only valid changes are offered).
  await page.locator('.prompt button.bid:enabled').nth(1).click({ timeout: 30_000 });
  const panel = page.getByRole('group', { name: 'Double-edged sword' });
  const targets = panel.locator('.sb-btn:enabled').filter({ hasNotText: 'Decline' });
  await expect(targets.first()).toBeVisible({ timeout: 30_000 });
  await setSpeed(page, 1); // the bots after you may change bids too, but not at once
  const target = (await targets.first().textContent())!.replace(/ \(\d+\)$/, '');
  // "was 1" stands beside the bid it belongs to: on that player's own plate, or, if you were the last to decide,
  // on the plate of whoever got the cards and the bid (D-156).
  const markers = [target, 'You'].map((name) =>
    page
      .locator('.seat', { has: page.locator(`.seat-name[title="${name}"]`), hasNot: page.locator('.chaos-marker') })
      .or(page.locator('.seat', { has: page.locator(`.chaos-marker[title="Plays ${name === 'You' ? 'your' : `${name}'s`} cards and bid"]`) }))
      .locator('.de-marker'),
  );
  await targets.first().click();
  const change = panel.locator('.sb-btn.num').first();
  const [, his, mine] = (await change.locator('.de-result').textContent())!.match(/ (\d+), you (\d+)$/)!;
  // The target's bid and yours changed: "was" and the first bid. Bots before you may have changed one of them already,
  // so there may be a marker now, and your change may just bring the first bid back (then there is none).
  const was = await Promise.all(markers.map(async (m) => ((await m.count()) ? (await m.textContent())!.replace(/\D/g, '') : null)));
  await change.click();
  for (const [i, now] of [his, mine].entries()) {
    if (was[i] === now) await expect(markers[i]!).toHaveCount(0);
    else await expect(markers[i]!).toHaveText(was[i] === null ? /was \d$/ : new RegExp(`was ${was[i]}$`));
  }
  await setSpeed(page, SKIP);

  // After everyone has decided, every hand passes to the left.
  await expect(page.locator('.chaos-marker')).toHaveCount(4, { timeout: 30_000 });
  await expect(page.locator('.mod-hint')).toContainText(/You're playing .+ cards, for that bid of \d/); // (which mode it is stands at the top, D-172)

  await autoplay(page, 4);
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 40_000 });
  await stopAutoplay(page);
  await expect(page.locator('.summary th', { hasText: 'Hand played' })).toBeVisible();
  await expect(page.locator('.summary td', { hasText: '(was ' }).first()).toBeVisible();
});

test('deck and length (EX2, EX3): Pearl and Onyx, 8 cards per colour, 3 rounds', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByLabel('Extra colours').selectOption('Pearl & Onyx');
  // Numbers to type in: too low becomes the lowest, too high the highest (D-103).
  const cards = page.getByLabel('Cards per colour');
  for (const [typed, becomes] of [['2', '5'], ['99', '30'], ['8', '8']] as const) {
    await cards.fill(typed);
    await cards.press('Enter');
    await expect(cards).toHaveValue(becomes);
  }
  const rounds = page.getByRole('textbox', { name: /^Rounds/ });
  await rounds.fill('3');
  await rounds.blur(); // leaving the field is enough
  for (const [name, value] of [['Cards', '56'], ['Colours', '6, from 1 to 8'], ['Sorcerers', '4'], ['Jesters', '4'], ['Rounds', '3']] as const) await expect(fact(page, name)).toHaveText(value);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByText('Round 1 / 3')).toBeVisible();

  // Play the whole short game: it ends after round 3.
  for (const next of [2, 3]) {
    await autoplay(page, next);
    await page.getByRole('button', { name: /^Next round/ }).click({ timeout: 40_000 });
  }
  await autoplay(page, 99);
  await expect(page.locator('.ribbon', { hasText: 'Game over' })).toBeVisible({ timeout: 40_000 });
  await stopAutoplay(page);
});

test('short game (NEW-9): one click in free play and in the lobby, follows the number of players, and typed rounds win', async ({ browser }) => {
  const page = await openPage(browser, { reducedMotion: 'reduce' }, FAST);
  await page.goto(`${server.url}/#free`);
  const full = page.getByRole('radio', { name: /^Full game/ });
  const short = page.getByRole('radio', { name: /^Short game/ });
  await expect(full).toBeChecked();
  await expect(full).toHaveAccessibleName(/^Full game 15 rounds.*about 35 min$/);
  await expect(short).toHaveAccessibleName(/^Short game 9 rounds.*about 15 min$/);
  await page.getByText('Short game').click();
  await expect(short).toBeChecked();
  await expect(fact(page, 'Rounds')).toHaveText('9');
  await expect(fact(page, 'Time')).toHaveText('about 15 min');
  await page.getByLabel('Opponents').selectOption('5');
  await expect(fact(page, 'Rounds')).toHaveText('7');
  await expect(fact(page, 'Time')).toHaveText('about 15 min');

  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  const rounds = page.getByRole('textbox', { name: /^Rounds/ });
  await rounds.fill('4');
  await rounds.blur();
  await expect(fact(page, 'Rounds')).toHaveText('4');
  for (const r of [full, short]) await expect(r).not.toBeChecked();
  // The usual number typed in is the full game, not the short one.
  await rounds.fill('10');
  await rounds.blur();
  await expect(full).toBeChecked();
  await page.getByText('Short game').click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByText('Round 1 / 7')).toBeVisible();

  // Online: a guest sees what the host chose, and can't change it.
  const [ana, ben] = [await openPage(browser, { reducedMotion: 'reduce' }), await openPage(browser, { reducedMotion: 'reduce' })];
  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=[A-Z0-9]{4}/);
  await ana.getByText('Short game', { exact: true }).click();
  await ben.goto(ana.url());
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await ben.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ben.getByRole('radio', { name: /^Short game/ })).toBeChecked();
  await expect(ben.getByRole('radio', { name: /^Full game/ })).toBeDisabled();
  await ana.getByRole('button', { name: 'Add medium bot' }).click();
  await expect(ben.getByRole('radio', { name: /^Short game 10 rounds.*about 15 min$/ })).toBeChecked();
  await ana.getByRole('button', { name: "I'm ready" }).click();
  await ben.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  for (const p of [ana, ben]) await expect(p.getByText('Round 1 / 10')).toBeVisible();
});

test("the Jester's wheel (EX9): round 1 is plain, round 2 announces a special rule and shows it in the top bar", async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText("The Jester's wheel", { exact: true }).click();
  await expect(fact(page, 'Time')).toHaveText(/^about \d+ min$/);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText(["The Jester's wheel"]);
  await autoplay(page, 2);
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 60_000 });
  await setSpeed(page, 1); // the announcement only stays for a moment
  await page.getByRole('button', { name: /^Next round/ }).click();
  await expect(page.locator('.herald.wheel')).toBeVisible();
  // One badge only: the wheel's rule isn't listed a second time as a mode of its own.
  await expect(page.locator('.mod-badge')).toHaveText([/^Wheel: (Half-blind bidding|Side bets|Absolute chaos|Double points)$/]);
});

test('boss battles: meet the first boss, fight a round, life goes down; the others are locked', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  await expect(page.getByText('First up: Grik the Coin Thief')).toBeVisible();
  await page.getByRole('button', { name: /^Story mode/ }).click();
  await expect(page.locator('.boss-tile')).toHaveCount(16);
  await expect(page.locator('.boss-tile:enabled')).toHaveCount(1);
  await page.getByRole('button', { name: /^Grik/ }).click();
  await expect(page.getByRole('heading', { name: /Grik the Coin Thief/ })).toBeVisible();
  await setSpeed(page, 1); // the greeting is only there for a few seconds
  await page.getByRole('button', { name: 'Fight' }).click();

  await expect(page.locator('.battle-say')).toBeVisible();

  const you = page.getByRole('meter', { name: 'Life: You' });
  const boss = page.getByRole('meter', { name: 'Life: Grik' });
  const full = Number(await you.getAttribute('aria-valuemax')) + Number(await boss.getAttribute('aria-valuemax'));
  const left = async () => Number(await you.getAttribute('aria-valuenow')) + Number(await boss.getAttribute('aria-valuenow'));
  expect(await left()).toBe(full);

  // The boss sits opposite you: at the top of the table, in the middle (its plate and its card together).
  const table = (await page.locator('.arena').boundingBox())!;
  const seat = (await page.locator('.arena .seat', { hasText: 'Grik' }).boundingBox())!;
  expect(Math.abs(seat.x + seat.width / 2 - (table.x + table.width / 2))).toBeLessThan(seat.width / 3);
  expect(seat.y + seat.height / 2).toBeLessThan(table.y + table.height / 3);

  // Every round hurts somebody: with one card, each of you either scores or misses.
  await setSpeed(page, SKIP);
  await autoplay(page, 2);
  const next = page.getByRole('button', { name: /^Next round/ });
  await expect(next).toBeVisible({ timeout: 60_000 });
  await expect.poll(left).toBeLessThan(full);
  await next.click();
  await expect(page.locator('.round')).toHaveText(/Round 2/);

  // Leaving asks first, then goes back to the home page.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expect(page.getByText("Your battle is kept. Next time it goes on right here.")).toBeVisible();
  expect(errors).toEqual([]);
});

test('boss battles: progress is kept, and the page says how far it is', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(server.url);
  await page.evaluate(() => localStorage.setItem('jg-story', JSON.stringify({ goblin: { stars: { medium: 2 }, losses: 1 }, golem: { stars: {}, losses: 3 } })));
  await page.goto(`${server.url}/#story`);
  await page.reload();
  await expect(page.locator('.boss-tile:enabled')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Grik the Coin Thief, 2 of 3 stars' })).toBeVisible();
  await expect(page.getByText('1 of 16 beaten')).toBeVisible();
});

test('boss battles: every blow is shown once, the rules are at hand, and the battle can be restarted', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}/#story`);
  await page.getByRole('button', { name: /^Grik/ }).click();
  await page.getByRole('button', { name: 'Fight' }).click();

  // Rules: the boss's first, then the normal game; Escape closes them.
  await page.getByRole('button', { name: 'Rules', exact: true }).click();
  await expect(page.locator('.tip-pop')).toContainText('Battle: Grik (Medium)');
  await expect(page.locator('.tip-pop')).toContainText('20 + 10 per trick');
  await page.keyboard.press('Escape');
  await expect(page.locator('.tip-pop')).toHaveCount(0);
  await page.getByRole('button', { name: 'Grik: rules of this battle' }).hover();
  await expect(page.locator('.tip-pop')).toContainText('the coin decides');
  await page.mouse.move(5, 5);
  await expect(page.locator('.tip-pop')).toHaveCount(0);

  // The numbers that float up when life is lost: at most one per side and round.
  await page.evaluate(() => {
    const w = window as unknown as { hits: string[] };
    w.hits = [];
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
      if (n instanceof HTMLElement && n.classList.contains('life-hit')) w.hits.push(`${document.querySelector('.round')!.textContent} ${n.parentElement!.className}`);
    }))).observe(document.body, { childList: true, subtree: true });
  });
  await autoplay(page, 4);
  for (let round = 1; round <= 3; round++) {
    const next = page.getByRole('button', { name: /^Next round/ });
    await expect(next).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(500);
    if (round < 3) await next.click();
  }
  const hits = await page.evaluate(() => (window as unknown as { hits: string[] }).hits.map((h) => h.replace(' low', '')));
  expect(errors).toEqual([]);
  expect(hits.length).toBeGreaterThan(0);
  expect(new Set(hits).size).toBe(hits.length);

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await expect(page.locator('.round')).toHaveText(/Round 1/);
  const you = page.getByRole('meter', { name: 'Life: You' });
  expect(await you.getAttribute('aria-valuenow')).toBe(await you.getAttribute('aria-valuemax'));
});

test('boss battles: difficulties have their own stars, and the Sorcerer comes when all sixteen are beaten', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  // Lost many times to the last one, and passed by: that brings nobody.
  await page.evaluate((ids) => localStorage.setItem('jg-story', JSON.stringify(Object.fromEntries(ids.map((id) => [id, id === 'jester' ? { stars: {}, losses: 6, row: 6, passed: true } : { stars: { easy: 2 }, losses: 0, row: 0 }])))), BOSS_IDS.filter((id) => id !== 'wizard'));
  await page.goto(`${server.url}/#story`);
  await expect(page.locator('.boss-tile')).toHaveCount(16);
  await expect(page.getByText('0 of 16 beaten on Medium')).toBeVisible();
  await page.getByRole('radio', { name: 'Easy' }).click();
  await expect(page.getByText('15 of 16 beaten on Easy')).toBeVisible();

  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('jg-story')!); p.jester.stars.hard = 1; localStorage.setItem('jg-story', JSON.stringify(p)); });
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'The Sorcerer appears' })).toBeVisible();
  await page.getByRole('button', { name: 'Face him' }).click({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /The Sorcerer/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Easy' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Challenge' }).click();
  await expect(page.getByText('They help the boss.')).toBeVisible();
  // He is on the list from now on, and doesn't make his entrance again.
  await page.getByRole('button', { name: 'All bosses' }).click();
  await expect(page.locator('.boss-tile')).toHaveCount(17);
  expect(errors).toEqual([]);
});

test('Sealed Fate (EX1): from the solo setup, predict with seals, play a trick', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(server.url);
  await page.getByRole('button', { name: /^Free play/ }).click();
  await page.getByRole('button', { name: 'Play Sealed Fate' }).click();
  await expect(page.getByRole('heading', { name: 'Sealed Fate', level: 1 })).toBeVisible();
  await page.getByLabel('Opponents').selectOption('2');
  await expect(fact(page, 'Colours')).toHaveText('5, from 1 to 9');
  await page.getByRole('button', { name: /^Start: you vs 2 bots/ }).click();
  await expect(page.getByText('Round 1 / 6')).toBeVisible();
  await expect(page.locator('.hand .cardbtn')).toHaveCount(15);

  // Your turn to predict: one Crimson seal.
  const picker = page.getByRole('group', { name: 'Your prediction' });
  await expect(picker).toBeVisible({ timeout: 30_000 });
  await picker.getByRole('button', { name: 'One Crimson seal more' }).click();
  await picker.getByRole('button', { name: 'Take 1 seal' }).click();
  const mySeat = page.locator('.xseat', { has: page.locator('.xname', { hasText: /^You/ }) });
  await expect(mySeat.getByRole('img', { name: '1 Crimson seal' })).toBeVisible();
  await setSpeed(page, 1); // a won trick only lies there for a moment

  // Play cards until the first trick has a winner.
  for (let i = 0; i < 20 && (await page.locator('.trick figure.won').count()) === 0; i++) {
    const card = page.locator('.hand .cardbtn.legal').first();
    const give = page.locator('.prompt .sb-btn', { hasText: 'seal' }).first();
    if (await give.isVisible()) await give.click();
    else if (await card.isVisible()) await card.click();
    await page.waitForTimeout(700);
  }
  await expect(page.locator('.trick figure.won')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('.hand .cardbtn')).toHaveCount(14);
});

test('Sealed Fate online: the host picks the game, adds two bots and plays a trick', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.getByRole('radio', { name: 'Sealed Fate' }).click();
  await expect(page.getByText('Waiting for at least 3 players…')).toBeVisible();
  await expect(fact(page, 'Rounds')).toHaveText('–');
  await page.getByRole('button', { name: 'Add medium bot' }).click();
  await page.getByRole('button', { name: 'Add medium bot' }).click();
  for (const [name, value] of [['Colours', '5, from 1 to 9'], ['Cards each', '15'], ['Rounds', '6']] as const) await expect(fact(page, name)).toHaveText(value);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 3 players' }).click();

  await expect(page.getByText('Round 1 / 6')).toBeVisible();
  await expect(page.locator('.hand .cardbtn')).toHaveCount(15);
  await expect(page.locator('.xseat .seat-tag').first()).toBeVisible(); // the bots are labelled

  const picker = page.getByRole('group', { name: 'Your prediction' });
  await expect(picker).toBeVisible({ timeout: 30_000 });
  await picker.getByRole('button', { name: 'Take no seals (0 tricks)' }).click();
  for (let i = 0; i < 20 && (await page.locator('.trick figure.won').count()) === 0; i++) {
    const card = page.locator('.hand .cardbtn.legal').first();
    if (await card.isVisible()) await card.click();
    await page.waitForTimeout(700);
  }
  await expect(page.locator('.trick figure.won')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('.hand .cardbtn')).toHaveCount(14);

  // A reload while it is your turn: the same cards on the table and in your hand, and the game goes on (D-106).
  await expect(page.locator('.hand .cardbtn.legal').first()).toBeVisible({ timeout: 30_000 });
  const cards = () => page.locator('.trick figure, .hand .cardbtn').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset['card'] ?? e.getAttribute('aria-label')));
  const before = await cards();
  await page.reload();
  await expect.poll(cards).toEqual(before);
  await page.locator('.hand .cardbtn.legal').first().click();
  await expect(page.locator('.hand .cardbtn')).toHaveCount(13);
});

/** Starts Sealed Fate against bots, up to your prediction. */
async function startExtreme(page: Page, bots: number) {
  // Not again if it is there already: WebKit would load the page anew, and what the test has waited for would be gone.
  if (page.url() !== `${server.url}/#extreme`) await page.goto(`${server.url}/#extreme`);
  await page.getByLabel('Opponents').selectOption(String(bots));
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByRole('group', { name: 'Your prediction' })).toBeVisible({ timeout: 30_000 });
}

test('"New game" in the first round: nothing that you had chosen in the old one is still chosen', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  const again = async () => {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'New game' }).click();
    await page.getByRole('dialog', { name: 'Start a new game?' }).getByRole('button', { name: 'New game' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await startExtreme(page, 2);
  const picker = page.getByRole('group', { name: 'Your prediction' });
  await picker.getByRole('button', { name: 'One Crimson seal more' }).click();
  await expect(picker.getByRole('button', { name: 'Take 1 seal' })).toBeVisible();
  await again();
  await expect(picker.getByRole('button', { name: /Take no seals/ })).toBeEnabled({ timeout: 30_000 });

  // Free play. You sit in the last of four seats; after that the one before you deals, so you bid first in both new games.
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: /^Main menu/ }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await page.evaluate(() => { location.hash = 'free'; });
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByRole('checkbox', { name: /^Side bets/ }).check();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  const on = page.locator('.side-bet .sb-btn[aria-pressed="true"]');
  await expect(page.locator('.round')).toContainText('Round 1');
  await page.evaluate(() => { Math.random = () => 0.6; });
  await again();
  await expect(on).toHaveText(['No bet']);
  await page.locator('.side-bet .sb-btn').nth(1).click();
  await expect(on).not.toHaveText(['No bet']);
  await again();
  await expect(page.locator('.side-bet')).toBeVisible();
  await expect(on).toHaveText(['No bet']);
});

test('Sealed Fate: every trick is held, locked and swept to its winner, then the results come; all of it can be heard (D-106)', async ({ browser }) => {
  test.setTimeout(240_000);
  // Hardly faster, or not at all: a busy computer can stand still for longer than a sweep takes at SLOW, and WebKit without a
  // graphics card is the slowest of the three.
  const page = await openPage(browser, {}, browser.browserType().name() === 'webkit' ? 1 : 2);
  // Playwright's WebKit for Windows is built without Web Audio: there is nothing to hear there, only to see. (On Linux, in CI, it has it.)
  const sounds = !(browser.browserType().name() === 'webkit' && process.platform === 'win32');
  // Writes down which recordings are started (the browser itself is muted), and looks at every single frame.
  await page.addInitScript((sounds) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: false, volume: 0.7, music: false, musicVolume: 0.6 }));
    const w = window as unknown as { __loaded: number; __heard: string[]; __wrong: string[]; __swept: Set<string>; __ended: Set<string> };
    Object.assign(w, { __loaded: 0, __heard: [], __wrong: [], __swept: new Set(), __ended: new Set() });
    const names = new WeakMap<object, string>();
    if (sounds) listen();
    function listen() {
      const load = Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer = async function () {
        const data = await load.call(this);
        names.set(data, this.url.replace(/.*\/|(-\d)?\.mp3$/g, ''));
        return data;
      };
      const decode = AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
        const name = names.get(data);
        const sound = await decode.call(this, data);
        if (name) names.set(sound, name);
        w.__loaded++;
        return sound;
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...at: [number?, number?]) {
        const name = this.buffer && names.get(this.buffer);
        if (name) w.__heard.push(name);
        start.apply(this, at);
      };
    }
    const look = () => {
      requestAnimationFrame(look);
      const cards = [...document.querySelectorAll<HTMLElement>('.trick figure')].map((c) => c.dataset['card']).join();
      if (cards.split(',').length === 3) {
        w.__ended.add(cards);
        if (document.querySelector('.hand .cardbtn:enabled')) w.__wrong.push(`a card could be played into ${cards}`);
      }
      if (cards && document.querySelector('.table-overlay')) w.__wrong.push(`results over ${cards}`);
    };
    look();
    // The sweep is noticed as it begins: in fast time it takes less than a tenth of a second, and a busy computer may skip its frames.
    new MutationObserver(() => {
      const cards = [...document.querySelectorAll<HTMLElement>('.trick-cards.sweep figure')].map((c) => c.dataset['card']).join();
      if (cards) w.__swept.add(cards);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }, sounds);
  // The first click loads the recordings; a sound that isn't there yet is left out, so the game starts when they all are.
  const recordings = readdirSync(resolve(import.meta.dirname, '../apps/web/public/sounds')).filter((f) => /\.mp3$/.test(f) && !f.startsWith('music')).length;
  await page.goto(`${server.url}/#extreme`);
  await page.getByRole('heading', { name: /^Sealed Fate/ }).click();
  if (sounds) await expect.poll(() => page.evaluate(() => (window as unknown as { __loaded: number }).__loaded)).toBeGreaterThanOrEqual(recordings);
  await startExtreme(page, 2);
  await page.getByRole('button', { name: /^Take no seals/ }).click();
  await autoplay(page, 2);
  await expect(page.getByRole('button', { name: 'Next round' })).toBeVisible({ timeout: 90_000 });
  const seen = await page.evaluate(() => {
    const w = window as unknown as { __heard: string[]; __wrong: string[]; __swept: Set<string>; __ended: Set<string> };
    return { heard: w.__heard, wrong: w.__wrong, swept: w.__swept.size, ended: w.__ended.size };
  });
  expect(seen.wrong).toEqual([]);
  expect({ ended: seen.ended, swept: seen.swept }).toEqual({ ended: 15, swept: 15 });
  if (!sounds) return;
  const times = (name: string) => seen.heard.filter((n) => n === name).length;
  expect(times('play')).toBe(45); // every card once
  expect(times('deal')).toBe(6);
  expect(times('sweep')).toBeGreaterThanOrEqual(14);
  expect(times('round-good') + times('round-bad')).toBe(1);
});

for (const [w, h] of [[568, 320], [844, 340]] as const) {
  test(`Sealed Fate on a ${w}x${h} phone: all 15 cards in sight and wide enough to tap, in a hand that keeps its size (D-106)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: true, reducedMotion: 'reduce' }, FAST);
    await startExtreme(page, 4);
    const inView = async (sel: string) => expect(await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight).length), sel).toBe(0);
    await inView('.prompt h2, .xpredict button');
    await page.getByRole('button', { name: /^Take no seals/ }).click();
    const table = () => page.evaluate(() => {
      const hand = document.querySelector<HTMLElement>('.hand')!;
      return { arena: document.querySelector<HTMLElement>('.arena')!.offsetHeight, hand: hand.offsetHeight, scroll: Math.max(0, hand.scrollWidth - hand.clientWidth, document.documentElement.scrollWidth - innerWidth) };
    });
    /** The part of each card that a finger can hit: 28 x 36 px at its top left corner, where the number is. */
    const hidden = () => page.locator('.hand .cardbtn').evaluateAll((cards) => cards.filter((c) => {
      const r = c.getBoundingClientRect();
      return [[2, 4], [28, 4], [2, 36], [28, 36]].some(([x, y]) => document.elementFromPoint(r.left + x!, r.top + y!)?.closest('.cardbtn') !== c);
    }).length);
    await expect(page.locator('.hand .cardbtn')).toHaveCount(15);
    // The longest name, on the last card: Safari doesn't draw words this small, and a name wider than its card made the hand scroll.
    expect(await page.locator('.hand .cardbtn .pc-name').last().evaluate((name) => {
      const own = name.firstChild!.nodeValue;
      name.firstChild!.nodeValue = 'Necromancer';
      const hand = name.closest('.hand')!;
      const over = hand.scrollWidth - hand.clientWidth;
      name.firstChild!.nodeValue = own;
      return over;
    })).toBe(0);
    const before = await table();
    expect(before.scroll).toBe(0);
    for (const left of [14, 13]) {
      await expect(page.locator('.hand .cardbtn.legal').first()).toBeVisible({ timeout: 30_000 });
      await inView('.hand .cardbtn');
      expect(await hidden()).toBe(0);
      await page.locator('.hand .cardbtn.legal').first().tap({ position: { x: 14, y: 20 } });
      await expect(page.locator('.hand .cardbtn')).toHaveCount(left);
      expect(await table()).toEqual(before);
    }
  });
}

// Whole screens, what the browser's own bars leave of a small laptop's, phones on their side, and a narrow window on a computer.
for (const [w, h] of [[1366, 768], [1920, 950], [1366, 625], [1280, 585], [844, 390], [667, 320], [390, 844]] as const) {
  test(`the game fits one ${w}x${h} screen: top bar, every seat, the prompt and the whole hand, no page scroll`, { tag: '@quick' }, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: h < 500 }, SKIP);
    await page.goto(`${server.url}/#free`);
    await page.getByLabel('Opponents').selectOption('4');
    await page.getByRole('button', { name: /^Start: you vs 4/ }).click();
    await expect(page.getByText('Round 1 / 12')).toBeVisible();
    for (const next of [2, 3]) {
      await autoplay(page, next);
      await page.getByRole('button', { name: /^Next round/ }).click({ timeout: 40_000 });
      await stopAutoplay(page);
    }
    await expect(page.getByText('Round 3 / 12')).toBeVisible();
    await expect(page.locator('.prompt button.bid').first()).toBeEnabled({ timeout: 30_000 });

    const inView = async (sel: string) => {
      const boxes = await page.locator(sel).evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      }));
      expect(boxes.length, sel).toBeGreaterThan(0);
      for (const b of boxes) {
        expect(b.top, sel).toBeGreaterThanOrEqual(0);
        expect(b.bottom, sel).toBeLessThanOrEqual(h);
      }
      return boxes;
    };
    await inView('.topbar');
    await inView('.prompt h2');
    await inView('.prompt button.bid');
    await inView('.hand .cardbtn');
    // Every seat is on screen (in a narrow window the chip strip scrolls sideways, so only the height counts).
    expect(await inView('.seat')).toHaveLength(5);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // The room behind the table reaches the frame of the page on all four sides (D-113).
    const bare = await page.evaluate(() => {
      const page = document.querySelector('.parchment')!;
      const r = page.getBoundingClientRect();
      const [l, t] = [r.left + page.clientLeft + 2, r.top + page.clientTop + 2];
      const [x, y] = [l + page.clientWidth - 4, t + page.clientHeight - 4];
      const style = document.head.appendChild(document.createElement('style'));
      style.textContent = '.table-scene, .table-scene * { pointer-events: auto !important; }'; // so that they can be found
      const out = [[l, t], [x, t], [l, y], [x, y]].filter(([a, b]) => !document.elementsFromPoint(a!, b!).some((e) => e.closest('.table-scene')));
      style.remove();
      return out;
    });
    expect(bare).toEqual([]);
    // The turn wheel has its place above the prompt: it never lies over a name plate or a played card.
    const covered = await page.evaluate(() => {
      const wheel = document.querySelector('.turn-wheel');
      if (!wheel || getComputedStyle(wheel).visibility === 'hidden') return [];
      const a = window.rectOf(wheel);
      return [...document.querySelectorAll('.arena .seat, .trick figure')].filter((e) => {
        const b = e.getBoundingClientRect();
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
      }).map((e) => e.textContent);
    });
    expect(covered).toEqual([]);
  });
}

// ---- every window that people play in (D-141) ------------------------------------------------------------------
/** What of this is not wholly inside the window, or lies under something else (looked up at its middle). */
const hiddenParts = (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').flatMap((e) => {
  const r = e.getBoundingClientRect();
  const name = `${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)} [${[r.left, r.top, r.right, r.bottom].map(Math.round)}]`;
  if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return [`outside: ${name}`];
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return top && (e.contains(top) || top.contains(e)) ? [] : [`covered: ${name}`];
}));

for (const [w, h] of [[1920, 950], [1366, 768], [1280, 720], [1280, 585], [844, 390], [667, 331]] as const) {
  test(`all modes at once at ${w}x${h}: what you need is in the window and nothing lies over it (D-141)`, w === 1366 || h === 390 ? { tag: '@quick' } : {}, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: h < 500 }, SKIP);
    await page.goto(`${server.url}/#free`);
    await page.getByRole('button', { name: /Additional game modes and options/ }).click();
    for (const mode of [/Half-blind/, /^Teams/, /Side bets/, /Double-edged sword/, /Absolute chaos/]) await page.getByRole('checkbox', { name: mode }).check();
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    const first = page.locator('.prompt button.bid').first();
    await expect(first).toBeEnabled({ timeout: 20_000 });
    const bar = '.topbar .round, .topbar button, .topbar .team-score';
    expect(await hiddenParts(page, `${bar}, .prompt h2, .prompt button`)).toEqual([]);
    // The bar has one line, and one "+N" for the modes that have no room.
    expect((await page.locator('.topbar').boundingBox())!.height).toBeLessThan(h > 768 ? 90 : 62);
    const more = page.getByRole('button', { name: /^Show all 5 modes/ });
    if (await more.isVisible()) {
      await more.click();
      await expect(page.locator('.mod-badge')).toHaveCount(5);
      expect(await hiddenParts(page, '.mod-badge')).toEqual([]);
      await page.getByRole('button', { name: 'Show fewer modes' }).click();
    }
    await first.click();
    // Chaos and the sword come from round 3 on at the latest; by then every kind of panel was there once.
    const seen = new Set<string>();
    await expect(async () => {
      const what = await page.evaluate(() => document.querySelector('.actionbar .de-panel button') ? 'sword' : document.querySelector('.actionbar .side-bet') ? 'bet' : document.querySelector('.trick figure') ? 'trick' : '');
      if (what && !seen.has(what)) {
        expect(await hiddenParts(page, `${bar}, .prompt h2, .prompt button`), what).toEqual([]);
        // A finger needs 40 px.
        if (h < 500) expect(await page.locator('.prompt button, .topbar button').evaluateAll((all) => all.filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 39.5).map((b) => b.textContent)), what).toEqual([]);
        seen.add(what);
      }
      await page.locator('.de-panel button:enabled:text("Decline"), .bids .bid:enabled, .hand .cardbtn.legal:enabled, .next-round-btn').first().click({ timeout: 300 }).catch(() => {});
      expect([...seen].sort()).toEqual(['bet', 'sword', 'trick']);
    }).toPass({ timeout: 90_000, intervals: [50] });
  });

  test(`Sealed Fate at ${w}x${h}: the whole prediction is in the window, below the top bar (D-141)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: h < 500 }, SKIP);
    await startExtreme(page, 4);
    await expect(page.getByRole('button', { name: /^Take no seals/ })).toBeVisible();
    expect(await hiddenParts(page, '.topbar .round, .topbar button, .prompt h2, .xpredict button, .hand .cardbtn:last-of-type')).toEqual([]);
    // Text that can be read: not smaller than 12 px on a phone, and bigger in a big window.
    const size = await page.locator('.xpick-name').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(size).toBeGreaterThanOrEqual(w === 1920 ? 20 : 14);
  });
}

for (const [w, h] of [[1366, 768], [1280, 585], [844, 390], [750, 342]] as const) {
  test(`12 players at ${w}x${h}: the results show every player, the headings and the button without scrolling (D-141)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: h < 500 }, SKIP);
    await page.goto(`${server.url}/#free`);
    await page.getByRole('button', { name: /Additional game modes and options/ }).click();
    await page.getByLabel('Opponents').selectOption('11');
    await page.getByRole('button', { name: /^Start: you vs 11/ }).click();
    await autoplay(page, 2);
    await expect(page.locator('.summary tbody tr')).toHaveCount(12, { timeout: 40_000 });
    await expect(page.locator('.next-round-btn')).toBeVisible();
    await stopAutoplay(page);
    await page.waitForTimeout(400);
    expect(await hiddenParts(page, '.overlay-panel h2, .summary th:first-child, .summary td:first-child, .next-round-btn')).toEqual([]);
  });
}

test('the menus fit the screen: bigger on a big one, and on a small laptop the main button is in sight (D-141)', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1920, height: 950 } });
  await page.goto(server.url);
  const solo = page.getByRole('button', { name: /^The Road/ }); // the lowest of the three
  await expect(solo).toBeVisible();
  const width = async () => (await page.evaluate(() => window.rectOf(document.querySelector('.parchment')!).width));
  expect(await width()).toBeGreaterThan(1150);
  for (const [w, h] of [[1366, 625], [1280, 585], [844, 390]] as const) {
    await page.setViewportSize({ width: w, height: h });
    // The page takes its new size a moment after the window.
    await expect.poll(() => solo.evaluate((b) => window.rectOf(b).bottom), { message: `${w}x${h}` }).toBeLessThanOrEqual(h);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('a played card comes to life: its character leaves the card and goes back in (D-062)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } });
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  // Every card acts once: a finished trick must not come back as new cards (D-067).
  await page.evaluate(() => {
    const w = window as unknown as { __shows: string[]; __errors: string[] };
    w.__shows = [];
    w.__errors = [];
    window.addEventListener('error', (e) => w.__errors.push(e.message));
    new MutationObserver((list) => {
      for (const n of list.flatMap((m) => [...m.addedNodes])) {
        const canvas = n instanceof Element ? (n.matches('.pc-show') ? n : n.querySelector('.pc-show')) : null;
        const id = canvas?.closest<HTMLElement>('[data-card]')?.dataset.card;
        if (id) w.__shows.push(`${document.querySelector('.round')?.textContent} ${id}`);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await autoplay(page, 3);
  const show = page.locator('.trick-cards .pc-show').first();
  await expect(show).toBeVisible({ timeout: 40_000 });
  // The stage is wider than the card, never takes clicks, and is not empty.
  const { wider, clicks, painted } = await show.evaluate((c: HTMLCanvasElement) => ({
    wider: c.getBoundingClientRect().width > c.parentElement!.getBoundingClientRect().width * 1.5,
    clicks: getComputedStyle(c).pointerEvents,
    painted: c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0),
  }));
  expect({ wider, clicks, painted }).toEqual({ wider: true, clicks: 'none', painted: true });
  // Out of the card it stands in front of the number (D-067).
  await page.waitForFunction(() => {
    const out = document.querySelector('.trick-cards .pc-show.out');
    const corner = out?.parentElement?.querySelector('.pc-corner');
    return !!out && !!corner && Number(getComputedStyle(out).zIndex) > Number(getComputedStyle(corner).zIndex);
  }, undefined, { timeout: 40_000 });
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 40_000 });
  // Round 2 has a trick that is followed by another one.
  await page.getByRole('button', { name: /^Next round/ }).click();
  await expect(page.getByText('Round 2 / 15')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.pc-show')).toHaveCount(0);
  const { shows, errors } = await page.evaluate(() => {
    const w = window as unknown as { __shows: string[]; __errors: string[] };
    return { shows: w.__shows, errors: w.__errors };
  });
  expect(shows.length).toBe(12); // 4 cards, then 8
  expect(new Set(shows).size).toBe(12);
  expect(errors).toEqual([]);

  // With reduced motion the characters stay in their cards.
  const calm = await openPage(browser, { viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await calm.goto(`${server.url}/#free`);
  await calm.getByRole('button', { name: /^Start: you vs/ }).click();
  await autoplay(calm, 2);
  await expect(calm.locator('.trick-cards figure').first()).toBeVisible({ timeout: 40_000 });
  await calm.waitForTimeout(800);
  await expect(calm.locator('.pc-show')).toHaveCount(0);
});

for (const [players, w, h] of [[3, 1366, 768], [4, 1366, 768], [6, 1366, 768], [9, 1366, 768], [12, 1366, 768], [4, 1920, 950], [4, 390, 844], [5, 390, 844], [8, 390, 844]] as const) {
  test(`${players} players at ${w}x${h}: every played card lies on the table in front of its own player and covers no other (D-059, D-091)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h } }, SKIP);
    await page.goto(`${server.url}/#free`);
    if (players > 6) {
      await page.getByRole('button', { name: /Additional game modes and options/ }).click();
      await page.getByLabel('Opponents').selectOption(String(players - 1));
    } else {
      await page.getByLabel('Opponents').selectOption(String(players - 1));
    }
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    // Real time from the last card but one, so that the full table can be looked at.
    await stopAt(page, '.trick-cards figure', players - 1);
    await autoplay(page, 2);
    // Round 1 is one trick; the finished trick stays on the table for a moment. A card has landed when its animation is
    // gone: in WebKit one that is "finished" can still stand where the last picture showed it, far from its place.
    const problems = await page.waitForFunction((n) => {
      const cards = [...document.querySelectorAll<HTMLElement>('.trick-cards:not(.sweep) figure')];
      if (cards.length < n || cards.some((c) => c.getAnimations().length > 0)) return null;
      const out: string[] = [];
      const box = cards.map((c) => c.getBoundingClientRect());
      const arena = document.querySelector<HTMLElement>('.arena')!.getBoundingClientRect();
      const [x, y, a, tb] = document.querySelector<HTMLElement>('.arena')!.dataset['table']!.split(' ').map(Number);
      const plates = [...document.querySelectorAll<HTMLElement>('.arena .seat')];
      const seats = plates.map((s) => s.getBoundingClientRect());
      const gap = (a: DOMRect, b: DOMRect) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
      const hit = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
      box.forEach((b, i) => {
        for (let j = 0; j < i; j++) if (hit(b, box[j]!)) out.push(`cards ${j} and ${i} overlap`);
        const letter = cards[i]!.querySelector('.tl, .pc-letter')?.querySelector('b');
        const rank = letter && window.rectOf(letter);
        if (rank && seats.some((s) => hit(rank, s))) out.push(`the rank of card ${i} is hidden`);
        // On the table, inside its rim; yours at the near side, everybody else's farther away.
        const [dx, dy] = [b.left + b.width / 2 - arena.left - x!, b.top + b.height / 2 - arena.top - y!];
        if ((dx / a!) ** 2 + (dy / tb!) ** 2 > 1) out.push(`card ${i} is not on the table`);
        const you = cards.findIndex((c) => c.classList.contains('mine'));
        if (i !== you && b.bottom > box[you]!.bottom) out.push(`card ${i} is nearer than yours`);
        const mine = plates.findIndex((s) => s.dataset['seat'] === cards[i]!.dataset['by']);
        const near = seats.map((s) => gap(b, s));
        // Phones with many players: the plates are a strip above the table, the names lie under the cards.
        if (document.querySelector('.arena.strip')) {
          if (i !== you && !cards[i]!.querySelector('figcaption')!.offsetWidth) out.push(`card ${i} has no name`);
        } else if (near[mine]! > 14 || near.some((g, s) => s !== mine && g <= near[mine]!)) out.push(`card ${i} is not beside its player`);
        if (b.left < 0 || b.right > window.innerWidth || b.top < 0) out.push(`card ${i} is cut off`);
      });
      return { out };
    }, players, { timeout: 45_000, polling: 100 });
    expect((await problems.jsonValue())!.out).toEqual([]);
  });
}

for (const [w, h] of [[1366, 768], [390, 844], [844, 390]] as const) {
  test(`turn wheel with long names at ${w}x${h}: three names that never overlap and stay inside the wheel (D-054)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: h < 500 });
    await page.goto(`${server.url}/#free`);
    await page.getByLabel('Your name').fill('Maximilian the Magni'); // 20 characters, the longest allowed
    await page.getByRole('button', { name: /Additional game modes and options/ }).click();
    await page.getByLabel('Opponents').selectOption('11'); // every bot, "Nell the Necromancer" too
    await page.getByRole('button', { name: /^Start: you vs 11/ }).click();
    await expect(page.getByText('Round 1 / 10')).toBeVisible();
    await autoplay(page, 3);

    // Look at the wheel many times while the turn passes round the table (mid-spin too).
    const seen = new Set<string>();
    const longBot = () => [...seen].some((t) => t.length >= 19 && t !== 'Maximilian the Magni');
    let samples = 0;
    for (let i = 0; i < 600 && (samples < 12 || !longBot()); i++) {
      await page.waitForTimeout(50);
      const snap = await page.evaluate(() => {
        const wheel = document.querySelector('.turn-wheel');
        if (!wheel) return null;
        const box = (e: Element) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, r: r.right, t: r.top, b: r.bottom };
        };
        const names = [...wheel.querySelectorAll<HTMLElement>('.tw-name')].filter((e) => Number(getComputedStyle(e).opacity) > 0.05);
        return { wheel: box(wheel), names: names.map((e) => ({ ...box(e), title: e.title })) };
      });
      if (!snap || snap.names.length < 2) continue;
      samples++;
      const { wheel, names } = snap;
      expect(wheel.l).toBeGreaterThanOrEqual(0);
      expect(wheel.r).toBeLessThanOrEqual(w);
      expect(wheel.t).toBeGreaterThanOrEqual(0);
      expect(wheel.b).toBeLessThanOrEqual(h);
      for (const n of names) {
        seen.add(n.title);
        expect(n.l, n.title).toBeGreaterThanOrEqual(wheel.l - 0.5);
        expect(n.r, n.title).toBeLessThanOrEqual(wheel.r + 0.5);
        expect(n.t, n.title).toBeGreaterThanOrEqual(wheel.t - 0.5);
        expect(n.b, n.title).toBeLessThanOrEqual(wheel.b + 0.5);
      }
      for (let a = 0; a < names.length; a++) {
        for (let b = a + 1; b < names.length; b++) {
          const [x, y] = [names[a]!, names[b]!];
          const overlap = Math.min(x.r, y.r) - Math.max(x.l, y.l) > 0.5 && Math.min(x.b, y.b) - Math.max(x.t, y.t) > 0.5;
          expect(overlap, `${x.title} / ${y.title}`).toBe(false);
        }
      }
    }
    await stopAutoplay(page);
    expect(samples).toBeGreaterThanOrEqual(12);
    expect(longBot(), [...seen].join(', ')).toBe(true);
  });
}

test('the turn wheel stays while the turn passes, and rolls on (D-102)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } });
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.turn-wheel')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    const w = window as unknown as { wheel: { gone: number; names: Set<string> } };
    w.wheel = { gone: 0, names: new Set() };
    const look = () => {
      const now = document.querySelector('.turn-wheel .tw-name.now');
      if (now) w.wheel.names.add(now.textContent!);
      // Only between rounds, when nobody has to move, it may be gone.
      else if (!document.querySelector('.table-overlay, .herald, .trump-reveal') && document.querySelector('.actionbar .wheel-slot') && !document.querySelector('.trick-note')) w.wheel.gone++;
      requestAnimationFrame(look);
    };
    look();
  });
  await autoplay(page, 2);
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 40_000 });
  const seen = await page.evaluate(() => { const w = (window as unknown as { wheel: { gone: number; names: Set<string> } }).wheel; return { gone: w.gone, names: w.names.size }; });
  expect(seen.gone).toBeLessThan(10); // the last trick is won, the results come
  expect(seen.names).toBe(4);
});

test('your bid is the drama (D-105): every plate shows how its bid stands, your heart beats before one trick too many, and the sign says how it went', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } }, SLOW);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.seat.me')).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { bids: { wrong: string[]; seen: Set<string>; sizes: Set<string> } };
    w.bids = { wrong: [], seen: new Set(), sizes: new Set() };
    const look = () => {
      const cards = Number(document.querySelector('.bid-meter')?.getAttribute('aria-label')?.match(/cards (\d+)/)?.[1] ?? 0);
      const seats = [...document.querySelectorAll<HTMLElement>('.seat')].map((e) => {
        const [bid, won] = (e.querySelector('.pips .sr-only')?.textContent?.match(/\d+/g) ?? []).map(Number);
        return { e, bid, won, stands: e.className.match(/stake-(open|exact|over|short)/)?.[1] };
      });
      const left = cards - seats.reduce((n, q) => n + (q.won ?? 0), 0);
      for (const { e, bid, won, stands } of seats) {
        if (!stands || bid === undefined || won === undefined) continue;
        const right = won > bid ? 'over' : bid - won > left ? 'short' : won === bid ? 'exact' : 'open';
        if (stands !== right) w.bids.wrong.push(`bid ${bid}, won ${won}, ${left} left: ${stands}`);
        w.bids.seen.add(stands);
        if (!e.classList.contains('me')) continue;
        w.bids.sizes.add(`${e.offsetWidth}x${e.offsetHeight}`);
        const danger = e.classList.contains('stake-danger');
        if (danger) w.bids.seen.add('danger');
        if (danger && (stands !== 'exact' || left === 0)) w.bids.wrong.push(`heart beats at ${stands}, ${left} left`);
        const word = e.querySelector('.stake-word')?.textContent;
        if (word) w.bids.seen.add(word);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  // It always bids 0: exactly reached from the first card on, until a trick comes that it doesn't want. With small cards that can
  // take some rounds (six were too few now and then).
  test.setTimeout(300_000);
  for (let round = 1; round <= 12; round++) {
    await autoplay(page, round + 1);
    const next = page.getByRole('button', { name: /^Next round/ });
    await expect(next).toBeVisible({ timeout: 40_000 });
    const [bid, won] = await page.locator('.summary tbody tr', { has: page.getByRole('cell', { name: 'You', exact: true }) }).locator('td').allTextContents().then((t) => [Number(t[1]), Number(t[2])]);
    const sign = page.locator('h2.ribbon');
    await expect(sign).toContainText(won === bid ? 'Bid made!' : `Missed by ${Math.abs(won! - bid!)}`);
    await expect(sign).toContainText(`You bid ${bid} and won ${won || 'none'}`);
    expect(await sign.evaluate((e) => e.classList.contains('made'))).toBe(won === bid);
    const seen = await page.evaluate(() => [...(window as unknown as { bids: { seen: Set<string> } }).bids.seen]);
    if (round >= 3 && ['exact', 'over', 'danger', 'One too many!'].every((k) => seen.includes(k))) break;
    await next.click();
  }
  const { wrong, seen, sizes } = await page.evaluate(() => { const b = (window as unknown as { bids: { wrong: string[]; seen: Set<string>; sizes: Set<string> } }).bids; return { wrong: b.wrong.slice(0, 5), seen: [...b.seen], sizes: [...b.sizes] }; });
  expect(wrong).toEqual([]);
  expect(seen).toEqual(expect.arrayContaining(['exact', 'over', 'danger', 'One too many!']));
  expect(sizes).toHaveLength(1); // nothing changes size (D-085)
});

test('round summary: an overlay over the table; no turn wheel while it shows (D-053)', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } }, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await autoplay(page, 2);
  const next = page.getByRole('button', { name: /^Next round/ });
  await expect(next).toBeVisible({ timeout: 30_000 });
  await stopAutoplay(page);
  // The summary floats over the table area; the Menu button stays usable.
  await expect(page.locator('.table-overlay .summary')).toBeVisible();
  await expect(page.locator('.turn-wheel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('button', { name: 'Resume game' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume game' }).click();
  await next.click();
  await expect(page.getByText('Round 2 / 15')).toBeVisible();
  await expect(page.locator('.table-overlay')).toHaveCount(0);
});

test('online: while it is your turn and the tab is in the background, the tab title says so', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.getByRole('button', { name: 'Add medium bot' }).click();
  await page.getByRole('button', { name: 'Add medium bot' }).click();
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 3 players' }).click();
  await expect(page.locator('.prompt h2')).toContainText(/Your turn|You begin/, { timeout: 30_000 });

  const setHidden = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  await expect(page).toHaveTitle("● Your turn — Jester's Gambit");
  await setHidden(false);
  await expect(page).toHaveTitle("Jester's Gambit");
});

test('top bar: the trump card hanging from it covers none of its buttons, however narrow the window', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1280, height: 889 } });
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start/ }).first().click();
  await expect(page.locator('.trump-spot.landed .trump-chip, .trump-chip').first()).toBeVisible();
  await page.waitForTimeout(3000); // the trump card is on its place
  for (const width of [700, 760, 860, 883, 940, 1000, 1100, 1280]) {
    await page.setViewportSize({ width, height: 889 });
    for (const name of [/^Menu/, 'Scoreboard', 'Sound and music settings', 'Emotes', /Rules/]) {
      await page.locator('.topbar').getByRole('button', { name }).click({ trial: true, timeout: 3000 }); // fails if something lies on top
    }
  }
});

test('top bar on phones: never a third line, whatever the bids and the trump are called (D-085)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 390, height: 844 } });
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes/ }).click();
  for (const name of [/^Side bets/, /^Half-blind/]) await page.getByRole('checkbox', { name }).check();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.trump-chip .trump-name')).toHaveCount(1);
  await page.waitForTimeout(3000); // the trump card is on its place
  for (const width of [320, 360, 375, 390, 412, 430, 640]) {
    await page.setViewportSize({ width, height: 844 });
    const heights = await page.evaluate(() => {
      const [bids, cards] = document.querySelectorAll('.bid-meter b');
      const trump = document.querySelector('.trump-name')!;
      return [['0', '1', 'Gold'], ['8', '8', 'Verdant'], ['28', '15', 'Crimson'], ['28', '15', 'Lead colour']].map(([b, c, t]) => {
        bids!.textContent = b!;
        cards!.textContent = c!;
        trump.textContent = t!;
        return document.querySelector<HTMLElement>('.topbar')!.offsetHeight;
      });
    });
    expect(Math.max(...heights), `${width}: ${heights}`).toBeLessThan(125); // two lines are 107, three 145
    expect(new Set(heights).size, `${width}: ${heights}`).toBe(1);
  }
});

for (const mode of ['free play', 'daily deal', 'story', 'Sealed Fate'] as const) {
  test(`emotes against bots (C01), ${mode}: your eight, the deck, the bots answer, on every screen size`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: 1280, height: 800 } });
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/solo-${mode.replace(' ', '-')}-${name}.png` }); };
    await page.goto(`${server.url}/#${{ 'free play': 'free', 'daily deal': 'daily', story: 'story', 'Sealed Fate': 'extreme' }[mode]}`);
    if (mode === 'story') {
      await page.getByRole('button', { name: /^Grik/ }).click();
      await expect(page.locator('.be')).toHaveCount(0, { timeout: 10_000 });
      await page.getByRole('button', { name: 'Fight' }).click();
      await page.locator('.vs').click();
    } else if (mode !== 'daily deal') await page.getByRole('button', { name: /^Start/ }).first().click();
    const button = page.locator('.topbar').getByRole('button', { name: 'Emotes' });
    const panel = page.getByRole('dialog', { name: 'Emotes' });
    const bubbles = page.locator('.bubble');
    const me = await page.locator('.seat.me, [data-seat="you"]').first().getAttribute('data-seat');
    const others = await page.evaluate((you) => [...document.querySelectorAll<HTMLElement>('[data-seat]')].map((e) => e.dataset.seat).filter((id) => id !== you).length, me);
    expect(others).toBeGreaterThan(1);

    // There is nobody to read a text, so there is no place to write one. Choosing an emote closes the panel; yours
    // shows at your seat, and at least one bot answers at its own.
    await button.click();
    await expect(panel.locator('.chat-emotes button')).toHaveCount(8);
    await expect(panel.getByRole('textbox')).toHaveCount(0);
    await shot('open');
    await panel.getByRole('button', { name: /^Emote: / }).first().click();
    await expect(panel).toHaveCount(0);
    await expect(page.locator('.bubble.mine canvas')).toBeVisible();
    await expect(page.locator('.bubble:not(.mine) canvas').first()).toBeVisible({ timeout: 4000 });
    await shot('answer');
    await expect(bubbles).toHaveCount(0, { timeout: 12_000 });

    // With the switch off they keep quiet; it is remembered. C opens and closes, Space in the panel is the panel's.
    await page.keyboard.press('c');
    await panel.getByLabel('Bots answer').uncheck();
    await panel.locator('.chat-emotes button').nth(1).focus();
    await page.keyboard.press('Space');
    await expect(panel).toHaveCount(0);
    await expect(page.locator('.bubble.mine')).toHaveCount(1);
    await page.waitForTimeout(3700); // the latest answer comes after 3.6 s
    await expect(page.locator('.bubble:not(.mine)')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jg-chat')!).botsAnswer)).toBe(false);

    // The deck, and Escape closes the panel, not the game.
    await page.keyboard.press('c');
    await panel.getByRole('button', { name: 'Choose your emotes' }).click();
    await expect(panel.locator('.deck-all button')).toHaveCount(16);
    await panel.getByRole('button', { name: 'Back' }).click();
    await expect(panel.locator('.chat-emotes button')).toHaveCount(8);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Phones, one held sideways, and a tablet: the button can be hit, and the whole panel is on the screen.
    for (const [width, height] of [[320, 568], [375, 667], [568, 320], [667, 375], [820, 1180]] as const) {
      await page.setViewportSize({ width, height });
      // In Sealed Fate your first question is the tallest panel there is: it must not cover the bar.
      await button.click({ timeout: 5000 });
      const box = (await panel.boundingBox())!;
      expect(box.x, `${width}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(width);
      expect(box.y + box.height, `${width}`).toBeLessThanOrEqual(height);
      expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight), `${width}: nothing is cut off`).toBeLessThanOrEqual(1);
      await panel.getByLabel('Bots answer').click({ trial: true });
      const face = (await panel.locator('.chat-emotes button').first().boundingBox())!;
      expect(face.width, `${width}: the emotes aren't squeezed`).toBeGreaterThanOrEqual(38);
      await shot(`${width}`);
      await panel.getByRole('button', { name: 'Close emotes' }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
      await page.locator('.topbar').getByRole('button', { name: /^Menu/ }).click({ trial: true });
    }
  });
}

test('ranked play (R01): four people find each other, play, and see their new ratings and the ladder', async ({ browser }) => {
  const names = ['Ana', 'Ben', 'Cleo', 'Dora'];
  const pages = await Promise.all(names.map((_, i) => openPage(browser, i === 1 ? { viewport: { width: 375, height: 667 } } : {})));
  const [ana, ben] = pages as [Page, Page, Page, Page];
  const shot = async (p: Page, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/ranked-${name}.png` }); };
  const look = async (p: Page, name: string) => {
    await p.goto(server.url);
    await p.getByRole('button', { name: 'Ranked play' }).click();
    await expect(p.getByText('1200')).toBeVisible();
    await p.getByPlaceholder('e.g. Sam').fill(name);
    await p.getByRole('button', { name: 'Find a match' }).click();
  };
  await look(ana, 'Ana');
  await expect(ana.getByText('Nobody else is looking right now. 2 more needed.')).toBeVisible();
  await shot(ana, 'looking');
  // Change your mind, and look again; also after a refresh nobody is left behind in the queue.
  await ana.getByRole('button', { name: 'Stop looking' }).click();
  await ana.getByRole('button', { name: 'Find a match' }).click();
  await look(ben, 'Ben');
  await expect(ana.getByText('1 other player looking. 1 more needed.')).toBeVisible();
  for (const i of [2, 3]) await look(pages[i]!, names[i]!);

  // At the table at once: everybody's rating at their seat, ten rounds, and no way to end it for the others.
  for (const p of pages) await expect(p.getByText('Round 1 / 10')).toBeVisible();
  await expect(ana.getByRole('img', { name: 'Rating 1200' })).toHaveCount(4);
  await shot(ana, 'table');
  await ana.getByRole('button', { name: /^Menu/ }).click();
  await expect(ana.getByText('Ranked match')).toBeVisible();
  await expect(ana.getByRole('button', { name: /End game for everyone/ })).toHaveCount(0);
  await ana.keyboard.press('Escape');

  // Leaving is not the end: the same browser finds its way back to the seat.
  await ben.evaluate(() => { localStorage.removeItem('wizard.session'); sessionStorage.removeItem('wizard.session'); });
  await ben.goto(server.url);
  await ben.getByRole('button', { name: 'Ranked play' }).click();
  await ben.getByRole('button', { name: 'Back to your match' }).click();
  await expect(ben.getByText('Round 1 / 10')).toBeVisible();

  // A match takes a while: this one is made to end after its first round.
  await ana.waitForTimeout(1000); // the rooms file is written ~0.3 s after a change
  await server.crash();
  const saved = JSON.parse(readFileSync(server.roomsFile, 'utf8'));
  saved.rooms[0].game.config.rounds = 1;
  writeFileSync(server.roomsFile, JSON.stringify(saved));
  await server.restart();
  for (const p of pages) await autoplay(p, 99);
  for (const p of pages) await expect(p.getByRole('table', { name: 'New ratings' }).getByRole('row')).toHaveCount(5, { timeout: 60_000 });
  for (const p of pages) await stopAutoplay(p);
  // Nothing is cut off: the scores and the ratings have their full height, and the way on is in sight.
  for (const p of pages) expect(await p.locator('.summary-wrap').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  await expect(ana.getByRole('button', { name: 'Find another match' })).toBeInViewport({ ratio: 1 });
  await ana.waitForTimeout(500);
  await shot(ana, 'result');
  await shot(ben, 'result-phone');
  // Also on a phone on its side, where they stand beside the scores: whole names, and both buttons.
  for (const size of [{ width: 844, height: 390 }, { width: 667, height: 331 }]) {
    await ana.setViewportSize(size);
    const names = ana.getByRole('table', { name: 'New ratings' }).locator('tbody th');
    await expect.poll(() => names.evaluateAll((ths) => ths.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0);
    for (const name of ['Find another match', 'Leave']) await expect(ana.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    await shot(ana, `result-${size.width}`);
  }
  await ana.setViewportSize({ width: 1280, height: 720 });
  const row = await ana.getByRole('table', { name: 'New ratings' }).getByRole('row', { name: /Ana/ }).textContent();

  // Back on the page: the new rating, the last match, and your own row on the ladder. Also after a refresh.
  await ana.getByRole('button', { name: 'Leave', exact: true }).click();
  const mine = ana.locator('.rank-list tr.me');
  await expect(mine).toContainText('Ana (you)');
  const rating = (await ana.locator('.rating-now').textContent())!;
  expect(row).toContain(rating);
  await expect(ana.getByRole('img', { name: /Your rating over the last 1 match: from 1200 to/ })).toBeVisible();
  await expect(ana.locator('.rank-list tbody tr')).toHaveCount(4);
  await shot(ana, 'page');
  await ana.reload();
  await ana.getByRole('button', { name: 'Ranked play' }).click();
  await expect(ana.locator('.rating-now')).toHaveText(rating);
  // From the final scores straight on to the next match.
  await ben.getByRole('button', { name: 'Find another match' }).click();
  await expect(ben.getByText('Nobody else is looking right now. 2 more needed.')).toBeVisible();
  await shot(ben, 'page-phone');
});

test('chat aloud (C01): messages are read, emotes sound, both can be turned off, the voice has a loudness, and each player can be muted', async ({ browser }) => {
  type Probe = { said: string[]; notes: number };
  const probe = (p: Page) => p.evaluate(() => (window as unknown as { __probe: Probe }).__probe);
  const listen = async (viewport: { width: number; height: number }) => {
    const p = await openPage(browser, { viewport });
    // The sound is on (the browser itself is muted). A stand-in for the device's voices writes down what it is given.
    await p.addInitScript(() => {
      localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: false, volume: 0.7, music: false, musicVolume: 0.6 }));
      const seen = { said: [] as string[], notes: 0 };
      type Said = { text: string; volume: number; voice: { name: string }; onend?: () => void };
      const voices = [{ name: 'cloud', lang: 'en-US', localService: false }, { name: 'here', lang: 'en-GB', localService: true }];
      const synth = { getVoices: () => voices, cancel: () => {}, speak: (u: Said) => { seen.said.push(`${u.voice.name} ${u.volume}: ${u.text}`); setTimeout(() => u.onend?.(), 30); } };
      Object.defineProperty(window, 'speechSynthesis', { value: synth });
      Object.assign(window, { __probe: seen, SpeechSynthesisUtterance: class { text: string; constructor(text: string) { this.text = text; } } });
      const make = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function (this: AudioContext) { seen.notes++; return make.call(this); };
    });
    return p;
  };
  const ana = await listen({ width: 1280, height: 720 });
  const ben = await listen({ width: 375, height: 667 });
  const cleo = await openPage(browser);
  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=[A-Z0-9]{4}/);
  for (const [p, name] of [[ben, 'Ben'], [cleo, 'Cleo']] as const) {
    await p.goto(`${server.url}/?room=${new URL(ana.url()).searchParams.get('room')}`);
    await p.getByPlaceholder('e.g. Sam').fill(name);
    await p.getByRole('button', { name: 'Join', exact: true }).click();
  }
  const log = ana.getByRole('log', { name: 'Messages' });
  const say = async (text: string, p = ben) => {
    await p.getByLabel('Message', { exact: true }).fill(text);
    await p.getByLabel('Message', { exact: true }).press('Enter');
    await expect(p.getByRole('log', { name: 'Messages' })).toContainText(text);
  };

  // Read by a voice of this device, never by one that sends the text away; no addresses or emoji.
  await say('hellooooooo 😀 see https://example.org/x?y=1');
  await expect.poll(async () => (await probe(ana)).said).toEqual(['here 0.8: hellooo see link']);
  const before = (await probe(ana)).notes;
  await ben.getByRole('button', { name: 'Emote: Wow!' }).click();
  await expect.poll(async () => (await probe(ana)).notes).toBeGreaterThan(before + 5);

  // The emote deck opens without a sound, and plays the emote you look at.
  await ana.getByRole('button', { name: 'Choose your emotes' }).click();
  await ana.waitForTimeout(300);
  const still = (await probe(ana)).notes;
  await ana.waitForTimeout(300);
  expect((await probe(ana)).notes).toBe(still);
  await ana.getByRole('button', { name: 'Look at Too easy' }).click();
  await expect.poll(async () => (await probe(ana)).notes).toBeGreaterThan(still + 5);
  await ana.getByRole('button', { name: 'Back to the messages' }).click();

  // How loud the voice is has a slider of its own, and you hear the change at once.
  const options = ana.getByRole('button', { name: 'Chat options' });
  const back = ana.getByRole('button', { name: 'Back to the messages' });
  await options.click();
  const loudness = ana.getByLabel('Loudness of the reading voice');
  await loudness.fill('35');
  await loudness.press('ArrowLeft');
  await expect.poll(async () => (await probe(ana)).said.at(-1)).toBe('here 0.3: This is how loud I read.');

  // Muted: nothing to see or hear of him, until he is unmuted. Only him: Cleo is still seen and read, at the new loudness.
  await ana.getByRole('button', { name: 'Mute Ben' }).click();
  if (process.env.SHOTS) await ana.locator('.chat-lobby').screenshot({ path: `${process.env.SHOTS}/options-lobby.png` });
  await back.click();
  await expect(log).not.toContainText('Ben');
  const quiet = await probe(ana);
  await say('are you there');
  await ben.getByRole('button', { name: 'Emote: Grrr!' }).click();
  await ana.waitForTimeout(500);
  expect(await probe(ana)).toEqual(quiet);
  await expect(log).not.toContainText('are you there');
  await say('good evening', cleo);
  await expect.poll(async () => (await probe(ana)).said.at(-1)).toBe('here 0.3: good evening');
  await expect(log).toContainText('good evening');
  await options.click();
  await ana.getByRole('button', { name: 'Unmute Ben' }).click();

  // Both sounds off, also after a refresh; the messages still come.
  await ana.getByLabel('Read messages aloud').uncheck();
  await expect(loudness).toBeDisabled();
  await ana.getByLabel('Emote sounds').uncheck();
  await ana.reload();
  await expect(log).toContainText('are you there');
  await ana.getByRole('heading', { name: 'Chat' }).click(); // sound needs a first click
  const off = await probe(ana);
  await say('no voice now');
  await ben.getByRole('button', { name: 'Emote: Cheers!' }).click();
  await expect(log.getByRole('img', { name: 'Cheers!' })).toBeVisible();
  await expect(log).toContainText('no voice now');
  expect(await probe(ana)).toEqual(off);

  // At the table: the same options, and Space ticks a box instead of playing.
  await ana.getByRole('button', { name: "I'm ready" }).click();
  await ben.getByRole('button', { name: "I'm ready" }).click();
  await cleo.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  for (const p of [ana, ben]) {
    await expect(p.getByText('Round 1 / 20')).toBeVisible();
    await p.getByRole('button', { name: /^Chat/ }).click();
    await p.getByRole('button', { name: 'Chat options' }).click();
    const box = p.getByLabel('Emote sounds');
    const was = await box.isChecked();
    await box.focus();
    await p.keyboard.press('Space');
    expect(await box.isChecked()).toBe(!was);
    await expect(p.getByRole('button', { name: /^Mute (Ana|Ben)$/ })).toBeInViewport();
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/options-${p === ana ? 'table' : 'phone'}.png` });
  }
});

test('emote deck (C01): eight places, look before you choose, no doubles, kept on this device, on every screen size', async ({ browser }) => {
  const ana = await openPage(browser, { viewport: { width: 1280, height: 720 } });
  const ben = await openPage(browser, { viewport: { width: 375, height: 667 } });
  // Something broken was saved: Ana gets the standard deck. (Only the first time: later loads keep what she chose.)
  await ana.goto(server.url);
  await ana.evaluate(() => localStorage.setItem('jg-chat', JSON.stringify({ speak: false, deck: ['laugh', 'laugh', 'love', 'wow', 'think', 'cry', 'angry', 'nonsense'] })));
  await ana.reload();
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=[A-Z0-9]{4}/);
  await ben.goto(ana.url());
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await ben.getByRole('button', { name: 'Join', exact: true }).click();
  const mine = (p: Page) => p.getByRole('group', { name: 'Emotes', exact: true }).getByRole('button').evaluateAll((bs) => bs.map((b) => (b as HTMLElement).title));
  const standard = ['Haha!', 'Love it', 'Wow!', 'Hmm…', 'Oh no', 'Grrr!', 'Cheers!', 'Well played'];
  await expect.poll(() => mine(ana)).toEqual(standard);

  // Looking at an emote acts it out and changes nothing; the button puts it in the chosen place.
  const open = (p: Page) => p.getByRole('button', { name: 'Choose your emotes' }).click();
  const back = (p: Page) => p.getByRole('button', { name: 'Back to the messages' }).click();
  const place = (p: Page, n: number) => p.getByRole('button', { name: new RegExp(`^Place ${n}:`) });
  const look = (p: Page, name: string) => p.getByRole('button', { name: new RegExp(`^Look at ${name}`) });
  await open(ana);
  await expect(ana.getByRole('group', { name: 'All emotes' }).getByRole('button')).toHaveCount(16);
  await place(ana, 2).click();
  await look(ana, 'On fire!').click();
  const picture = () => ana.locator('.deck-stage canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const first = await picture();
  await expect.poll(picture).not.toBe(first);
  await expect(place(ana, 2)).toHaveAccessibleName('Place 2: Love it');
  if (process.env.SHOTS) await ana.locator('.chat-lobby').screenshot({ path: `${process.env.SHOTS}/deck-lobby.png` });
  await ana.getByRole('button', { name: 'Put in place of “Love it”' }).click();
  await expect(place(ana, 2)).toHaveAccessibleName('Place 2: On fire!');
  // One that has a place already changes places: never two of a kind.
  await place(ana, 1).click();
  await look(ana, 'Well played').click();
  await ana.getByRole('button', { name: 'Swap with “Haha!”' }).click();
  // An emote first and then its place works too.
  await look(ana, 'Zzz…').click();
  await place(ana, 5).click();
  await ana.getByRole('button', { name: 'Put in place of “Oh no”' }).click();
  await back(ana);
  const chosen = ['Well played', 'On fire!', 'Wow!', 'Hmm…', 'Zzz…', 'Grrr!', 'Cheers!', 'Haha!'];
  expect(await mine(ana)).toEqual(chosen);
  await ana.reload();
  await expect.poll(() => mine(ana)).toEqual(chosen);

  // Ben has another deck and still sees what she sends.
  await ana.getByRole('button', { name: 'Emote: Zzz…' }).click();
  await expect(ben.getByRole('log', { name: 'Messages' }).getByRole('img', { name: 'Zzz…' })).toBeVisible();
  expect(await mine(ben)).toEqual(standard);

  await ana.getByRole('button', { name: 'Add medium bot' }).click();
  for (const p of [ana, ben]) await p.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  for (const p of [ana, ben]) await expect(p.getByText('Round 1 / 20')).toBeVisible();
  await ben.waitForTimeout(400);
  await ana.keyboard.press('c');
  await ana.getByRole('button', { name: 'Emote: On fire!' }).click();
  await expect(ben.locator('.bubble').getByRole('img', { name: 'On fire!' })).toBeVisible();

  // At the table with the keyboard alone: the arrows walk through the emotes and leave the cards be.
  await ana.getByRole('button', { name: 'Choose your emotes' }).focus();
  await ana.keyboard.press('Enter');
  await expect(ana.getByRole('group', { name: 'Emote deck' })).toBeFocused();
  await place(ana, 1).focus();
  await ana.keyboard.press('ArrowRight');
  await ana.keyboard.press('ArrowDown');
  await expect(place(ana, 6)).toBeFocused();
  await ana.keyboard.press('Space');
  await look(ana, 'Haha!').focus();
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter']) await ana.keyboard.press(key);
  await ana.getByRole('button', { name: 'Put in place of “Grrr!”' }).press('Enter');
  await expect(place(ana, 6)).toHaveAccessibleName('Place 6: Heh heh…');
  await expect(ana.locator('.deck-stage .put')).toBeFocused();

  // On every size it stays inside the window, and all of it can be reached and is big enough to hit.
  for (const [width, height] of [[1280, 720], [844, 390], [375, 667], [320, 568]] as const) {
    await ana.setViewportSize({ width, height });
    await ana.waitForTimeout(250);
    const box = (await ana.locator('.chat-panel').boundingBox())!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, `${width}x${height}`).toBe(true);
    if (process.env.SHOTS) await ana.screenshot({ path: `${process.env.SHOTS}/deck-${width}.png` });
    expect(await ana.locator('.deck-box').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
    const small = await ana.locator('.deck-box button').evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().width < 40 || b.getBoundingClientRect().height < 40).length);
    expect(small, `${width}x${height}`).toBe(0);
    for (const b of [place(ana, 1), look(ana, 'On fire!'), ana.getByRole('button', { name: 'Standard deck' })]) {
      await b.scrollIntoViewIfNeeded();
      await expect(b).toBeInViewport({ ratio: 0.9 });
    }
    await back(ana);
    if (process.env.SHOTS) await ana.screenshot({ path: `${process.env.SHOTS}/chat-${width}.png` });
    await open(ana);
  }
  await ana.getByRole('button', { name: 'Standard deck' }).click();
  await back(ana);
  expect(await mine(ana)).toEqual(standard);
});

test('chat and emotes (C01): in the lobby and at the table, bubbles at the seat, unread count, phone', async ({ browser }) => {
  const ana = await openPage(browser, { viewport: { width: 1280, height: 720 } });
  const ben = await openPage(browser, { viewport: { width: 375, height: 667 } });
  await ana.goto(`${server.url}`);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await expect(ana).toHaveURL(/room=[A-Z0-9]{4}/);
  const code = new URL(ana.url()).searchParams.get('room')!;
  await ana.getByLabel('Message', { exact: true }).fill('first!');
  await ana.getByLabel('Message', { exact: true }).press('Enter');

  // Ben joins later and still sees it; markup is shown as typed, never run.
  await ben.goto(`${server.url}/?room=${code}`);
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await ben.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ben.getByRole('log', { name: 'Messages' })).toContainText('Ana first!');
  await ben.getByLabel('Message', { exact: true }).fill('<img src=x onerror=alert(1)> hi 👋');
  await ben.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(ana.getByRole('log', { name: 'Messages' })).toContainText('Ben <img src=x onerror=alert(1)> hi 👋');
  await expect(ben.getByLabel('Message', { exact: true })).toHaveValue('');

  await ana.getByRole('button', { name: 'Add medium bot' }).click();
  await ana.getByRole('button', { name: "I'm ready" }).click();
  await ben.getByRole('button', { name: "I'm ready" }).click();
  if (process.env.SHOTS) await ana.screenshot({ path: `${process.env.SHOTS}/lobby.png`, fullPage: true });
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  for (const p of [ana, ben]) await expect(p.getByText('Round 1 / 20')).toBeVisible();

  // Ana's chat is closed: Ben's emote pops up next to his seat and counts as unread.
  await ben.getByRole('button', { name: 'Chat' }).click();
  // Every emote's character looks out of its button.
  await expect(ben.getByRole('group', { name: 'Emotes' }).locator('img')).toHaveCount(8);
  await ben.getByRole('button', { name: 'Emote: Haha!' }).click();
  await expect(ben.getByRole('dialog', { name: 'Chat' })).toBeHidden(); // on a phone it makes room for the table
  // His own bubble is a small one: it must not hide what he is asked.
  await expect(ben.locator('.bubble.mine')).toBeVisible();
  expect((await ben.locator('.bubble.mine').boundingBox())!.width).toBeLessThan(90);
  const bubble = ana.locator('.bubble');
  await expect(bubble).toBeVisible();
  const [b, seat] = [(await bubble.boundingBox())!, (await ana.locator('.seat', { hasText: 'Ben' }).boundingBox())!];
  expect(Math.abs(b.x + b.width / 2 - (seat.x + seat.width / 2))).toBeLessThan(60);
  expect(Math.abs(b.y - (seat.y + seat.height))).toBeLessThan(40);
  await expect(ana.getByRole('button', { name: 'Chat, 1 new' })).toBeVisible();
  // The laugh is acted out: its picture keeps changing.
  const picture = () => bubble.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const first = await picture();
  await expect.poll(picture).not.toBe(first);
  if (process.env.SHOTS) await ana.screenshot({ path: `${process.env.SHOTS}/bubble.png` });
  await expect(bubble).toBeHidden({ timeout: 6000 });

  // Opening it clears the count; typing never plays a card, and Escape closes it.
  await ana.getByRole('button', { name: 'Chat, 1 new' }).click();
  await expect(ana.getByRole('log', { name: 'Messages' }).getByRole('img', { name: 'Haha!' })).toBeVisible();
  await expect(ana.getByLabel('Message', { exact: true })).toBeFocused();
  await ana.keyboard.type('nice one, Ben');
  await ana.keyboard.press('Enter');
  await expect(ben.locator('.bubble')).toContainText('nice one, Ben');
  const phone = (await ben.locator('.bubble').boundingBox())!;
  expect(phone.x).toBeGreaterThanOrEqual(0);
  expect(phone.x + phone.width).toBeLessThanOrEqual(375);
  if (process.env.SHOTS) {
    await ana.screenshot({ path: `${process.env.SHOTS}/panel.png` });
    await ben.screenshot({ path: `${process.env.SHOTS}/phone-bubble.png` });
  }
  // The game's own keys rest while you type (S is the scoreboard, a digit a bid).
  await ana.keyboard.type('s1');
  await expect(ana.getByLabel('Message', { exact: true })).toHaveValue('s1');
  await expect(ana.getByRole('dialog', { name: 'Scoreboard' })).toBeHidden();
  await ana.keyboard.press('Escape');
  await expect(ana.getByRole('dialog', { name: 'Chat' })).toBeHidden();
  await expect(ana.getByRole('button', { name: 'Chat', exact: true })).toBeFocused();
  await ana.keyboard.press('c');
  await expect(ana.getByRole('dialog', { name: 'Chat' })).toBeVisible();
  await ana.keyboard.press('Escape');

  // The Chat button needs no line of its own: the bar is as high as without it.
  for (const [width, height] of [[1366, 768], [1024, 768], [390, 844], [320, 568]] as const) {
    await ana.setViewportSize({ width, height });
    const barHeight = () => ana.locator('.topbar').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const chat = ana.locator('.chat-btn');
    await chat.evaluate((e) => (e.style.display = 'none'));
    await ana.waitForTimeout(200);
    const without = await barHeight();
    await chat.evaluate((e) => (e.style.display = ''));
    await expect.poll(barHeight, { message: `${width}x${height}` }).toBe(without);
  }
  await ana.setViewportSize({ width: 1280, height: 720 });

  // The phone's top bar still fits, and too many messages at once are refused with a reason.
  expect(await ben.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await ben.getByRole('button', { name: 'Chat' }).click();
  if (process.env.SHOTS) await ben.screenshot({ path: `${process.env.SHOTS}/phone-panel.png` });
  for (let i = 1; i <= 7; i++) {
    await ben.getByLabel('Message', { exact: true }).fill(`spam ${i}`);
    await ben.getByLabel('Message', { exact: true }).press('Enter');
    if (await ben.getByText('Slow down a little').isVisible()) break;
    await expect(ben.getByRole('log', { name: 'Messages' }).getByText(`spam ${i}`)).toBeVisible(); // also if it was not sent
  }
  await expect(ben.getByText('Slow down a little')).toBeVisible();
  await expect(ben.locator('.chat-log li.failed').first()).toContainText(/spam \d Not sent. Send again/); // not lost

  // A refresh keeps the conversation.
  await ana.reload();
  await ana.getByRole('button', { name: /^Chat/ }).click();
  await expect(ana.getByRole('log', { name: 'Messages' })).toContainText('nice one, Ben');
});

test('cold start (B4): no connection after 4 s reads as a server waking up, and it keeps trying', async ({ browser }) => {
  const page = await openPage(browser);
  let attempts = 0;
  // A sleeping free host: every WebSocket attempt fails for now.
  await page.routeWebSocket(/\/ws$/, (ws) => {
    attempts++;
    ws.close();
  });
  await page.goto(server.url);
  await expect(page.getByRole('status').filter({ hasText: 'Connecting…' })).toBeVisible();
  await expect(page.getByText('Waking up the server… (free hosting can take up to a minute)')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Connection lost, reconnecting…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create room' })).toBeDisabled();
  expect(attempts).toBeGreaterThan(1);
});

test('parts are loaded when they are opened (D-107): nothing of them on the home page, and Back works', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  const got: string[] = [];
  page.on('request', (r) => { const name = /\/assets\/(part-[a-z]+|[a-z]+)-.*\.js$/.exec(r.url())?.[1]; if (name) got.push(name); });
  await page.goto(server.url, { waitUntil: 'networkidle' });
  await expect(page.locator('.home')).toBeVisible();
  expect(got).toEqual(['index']);
  // Every way in brings its own part. The rules and the lessons are one.
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('button', { name: 'Play the first lesson' })).toBeVisible();
  expect(got).toContain('part-howto');
  expect(got).not.toContain('part-boss');
  await page.goBack();
  await page.getByRole('button', { name: /^Free play/ }).click();
  await expect(page.getByRole('heading', { name: 'Free play', exact: true })).toBeVisible();
  expect(got).toContain('part-solomenu');
  expect(got).not.toContain('part-boss');
  await page.goBack();
  await page.getByRole('button', { name: /^Story mode/ }).click();
  await expect(page.getByRole('button', { name: /^Grik/ })).toBeVisible();
  expect(got).toContain('part-boss');
  await page.goBack();
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  // A file of an older version is missing; it is not the home page under another name.
  expect((await page.request.get(`${server.url}/assets/boss-old.js`)).status()).toBe(404);
});

test('a part that does not load (D-107): the online seat is kept, and trying again leads back to the table', async ({ browser }) => {
  const page = await openPage(browser);
  // (Let through by a switch, not with unroute: that can leave the next page hanging in WebKit.)
  let broken = true;
  await page.route('**/assets/part-table-*.js', (r) => (broken ? r.abort() : r.fallback()));
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  for (const n of [2, 3]) {
    await page.getByRole('button', { name: 'Add medium bot' }).click();
    await expect(page.getByRole('heading', { name: `Players (${n})` })).toBeVisible();
  }
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 3 players' }).click();
  await expect(page.getByRole('alert')).toContainText('Your seat at the table is kept.');
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeFocused();
  // Without a connection the page stays as it is.
  await page.route(`${server.url}/**`, (r) => (broken && r.request().method() === 'HEAD' ? r.abort() : r.fallback()));
  await again.click();
  await expect(page.getByRole('heading', { name: 'Still no connection' })).toBeVisible();
  broken = false;
  await again.click();
  await expect(page.getByText('Round 1 / 20')).toBeVisible();
  expect(await handOf(page)).toHaveLength(1);
});

test('"How to play" that does not load (D-107): it opens after trying again, and never costs a running solo game', async ({ browser }) => {
  const page = await openPage(browser);
  let broken = true;
  await page.route('**/assets/part-howto-*.js', (r) => (broken ? r.abort() : r.fallback()));
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('heading', { name: 'This page got lost on the way' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.home')).toBeVisible();

  // A solo game is only in this page: no way to load it again from here, only back to the game.
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByText('Round 1 / 15')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('alert')).toContainText('Your game is still there');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Round 1 / 15')).toBeVisible();

  await page.goto(`${server.url}/?x`);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
  broken = false;
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Play the first lesson' })).toBeVisible();
  await page.locator('.how').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.home')).toBeVisible();
});

/**
 * "How to play" doesn't load on this page. From then on `line` says what happens to its file and to the look at the server
 * (HEAD): they come, they fail, or they hang. `asked`: how often the file was asked for since then.
 */
async function lostRules(page: Page) {
  const line = { file: 'fail' as 'ok' | 'fail' | 'hang', look: 'ok' as 'ok' | 'fail' | 'hang', asked: 0, release: () => {} };
  const released = new Promise<void>((done) => { line.release = done; });
  const answer = async (r: Route, how: 'file' | 'look') => {
    if (line[how] === 'hang') await released;
    // The page may have given up on it meanwhile.
    await (line[how] === 'fail' ? r.abort() : r.fallback()).catch(() => {});
  };
  await page.route('**/assets/part-howto-*.js', (r) => { line.asked++; return answer(r, 'file'); });
  await page.route(`${server.url}/`, (r) => (r.request().method() === 'HEAD' ? answer(r, 'look') : r.fallback()));
  return line;
}
/** Marks this page: `false` later on means that it was loaded again. */
const mark = (page: Page) => page.evaluate(() => { (window as unknown as { __same: boolean }).__same = true; });
const same = (page: Page) => page.evaluate(() => !!(window as unknown as { __same?: boolean }).__same);

test('"Try again", then "Back" while it still tries (D-119): the page is not loaded again under a new game', async ({ browser }) => {
  const page = await openPage(browser);
  const line = await lostRules(page);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await mark(page);
  Object.assign(line, { file: 'hang', asked: 0 });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => line.asked).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /^Free play/ }).click();
  await page.getByRole('button', { name: 'Set up a game' }).click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByText('Round 1 / 15')).toBeVisible();
  line.file = 'ok';
  line.release();
  await page.waitForTimeout(1500); // it would be loaded again half a second after the click at the latest
  expect(await same(page)).toBe(true);
  await expect(page.getByText('Round 1 / 15')).toBeVisible();
});

test('"Try again" while the line stalls or drops (D-119): it says so, and the page is not loaded again', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
  const line = await lostRules(page);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  const again = page.getByRole('button', { name: 'Try again' });
  const still = page.getByRole('heading', { name: 'Still no connection' });
  await expect(again).toBeVisible();
  await mark(page);
  // The server was there a moment ago, but the file never comes, and then the server doesn't answer either.
  Object.assign(line, { file: 'hang', asked: 0 });
  await again.click();
  await expect.poll(() => line.asked).toBeGreaterThan(0);
  line.look = 'hang';
  await expect(still).toBeVisible();
  await expect(again).toBeVisible();
  expect(await same(page)).toBe(true);
  // It is there again.
  Object.assign(line, { file: 'ok', look: 'ok' });
  line.release();
  await again.click();
  await expect(page.getByRole('button', { name: 'Play the first lesson' })).toBeVisible();
});

test('"Try again" while the line drops during the downloads (D-119): the page stays', async ({ browser }) => {
  const page = await openPage(browser);
  const line = await lostRules(page);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await mark(page);
  Object.assign(line, { file: 'hang', asked: 0 });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => line.asked).toBeGreaterThan(0);
  Object.assign(line, { file: 'fail', look: 'fail' });
  line.release();
  await expect(page.getByRole('heading', { name: 'Still no connection' })).toBeVisible();
  expect(await same(page)).toBe(true);
});

test('"How to play" that does not load over a solo game (D-119): it opens once the page is loaded again after the game', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
  const line = await lostRules(page);
  const rules = async () => {
    await expect(page.getByText('Round 1 / 15')).toBeVisible();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'How to play' }).click();
  };
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await rules();
  await expect(page.getByRole('alert')).toContainText('Your game is still there');
  // The connection comes back only after a while.
  await page.keyboard.press('Enter');
  Object.assign(line, { file: 'ok', asked: 0 });
  await expect.poll(() => line.asked).toBeGreaterThan(0); // POLL
  await page.waitForTimeout(500);
  await page.reload(); // back at the same table (D-191)
  await rules();
  await expect(page.locator('.how')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

const COLOUR: Record<string, string> = { H: 'Crimson', S: 'Azure', C: 'Verdant', D: 'Gold', Z: 'Sorcerer', N: 'Jester', hearts: 'Crimson', spades: 'Azure', clubs: 'Verdant', diamonds: 'Gold', black: 'Onyx' };
/** How the name of a card's button begins, from its id. */
const cardLabel = (id: string) => (/[ZN]/.test(id) ? COLOUR[id[0]!]! : `${COLOUR[id[0]!]} ${id.slice(1)},`);
/** Waits until the Jester says this. Looks more often than toHaveText (which soon looks only once a second): there are dozens of steps. */
async function jesterSays(page: Page, text: string) {
  const flat = (t: string | null) => (t ?? '').replace(/\s+/g, ' ').trim();
  await expect.poll(async () => flat(await page.locator('.coach-say .spoken').textContent()), { timeout: 20_000, intervals: [50] }).toBe(flat(text));
}
/** A move in a lesson, with the buttons of the table. */
async function makeMove(page: Page, m: LessonMove) {
  const panel = page.locator('.de-panel');
  if ('bid' in m) await page.locator('.bids .bid', { hasText: String(m.bid) }).click();
  else if ('play' in m) await page.locator(`.hand .cardbtn.legal[aria-label^="${cardLabel(m.play)}"]`).click();
  else if ('decline' in m) await panel.getByRole('button', { name: 'Decline' }).click();
  else if ('push' in m) {
    await panel.getByRole('button', { name: m.push === 'kay' ? /^Sir Kay \(/ : /^Pip \(/ }).click();
    await panel.locator('.sb-btn.num', { hasText: `${m.by > 0 ? '+' : ''}${m.by}` }).click();
  } else if ('seals' in m) {
    for (const [c, n] of Object.entries(m.seals)) for (let i = 0; i < n; i++) await page.getByRole('button', { name: `One ${COLOUR[c]} seal more` }).click();
    await page.locator('.xpredict').getByRole('button', { name: /^Take / }).click();
  } else if ('magician' in m) await page.getByRole('button', { name: 'Be the doomsayer' }).click();
  else await page.locator('.actionbar').getByRole('button', { name: m.giveBack === 'white' ? 'White seal' : `${COLOUR[m.giveBack]} seal` }).click();
}

test('tutorial: "How to play" teaches the game at the table, says why a move is wrong, and keeps your lobby seat', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await openPage(browser, {}, SKIP);
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page.getByRole('button', { name: 'Add medium bot' })).toBeVisible();
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: 'Play the first lesson' }).click();

  const says = (text: string) => jesterSays(page, text);
  for (const [i, lesson] of LESSONS.entries()) {
    await expect(page.getByText(`Lesson ${i + 1} / ${LESSONS.length}`)).toBeVisible();
    let erred = false;
    for (const step of lesson.steps) {
      if ('by' in step) continue;
      await says(step.say);
      if ('next' in step) {
        await page.locator('.coach-next').click();
        continue;
      }
      const asked = step.you;
      if (step.instead && !step.show && !erred) {
        erred = true;
        const other = 'play' in asked ? page.locator(`.hand .cardbtn.legal:not([aria-label^="${cardLabel(asked.play)}"])`).first() : page.locator('.bids .bid').first();
        await other.click();
        await says(step.instead as string);
      }
      await makeMove(page, asked);
    }
  }
  // The last round is yours: any bid, any card.
  const done = page.getByRole('button', { name: 'Finish the tutorial' });
  await expect(async () => {
    await page.locator('.bids .bid:enabled, .hand .cardbtn.legal:enabled').first().click({ timeout: 300 }).catch(() => {});
    await expect(done).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 120_000, intervals: [100] });
  // The results lie over the table, under the top bar; the Jester speaks below them (nothing slips into a second column).
  const place = async (what: string) => (await page.locator(what).boundingBox())!;
  const [top, results, jester] = [await place('.topbar'), await place('.table-overlay'), await place('.coach')];
  expect(results.y).toBeGreaterThanOrEqual(top.y + top.height - 1);
  expect(jester.y).toBeGreaterThanOrEqual(results.y + results.height - 1);
  expect(Math.abs(results.width - top.width)).toBeLessThan(3);
  await done.click();
  await expect(page.locator('.how-lessons.seven .how-done')).toHaveCount(LESSONS.length);
  await expect(page.getByRole('button', { name: /^Play them again/ })).toBeVisible();
  await page.locator('.how').getByRole('button', { name: 'Back' }).click();
  // Still in the room.
  await expect(page.getByRole('button', { name: 'Add medium bot' })).toBeVisible();
  await expect(page.locator('body')).not.toHaveClass(/game-screen/);
});

test('tutorial: in your own round the Jester gives no advice about a trick that is still open', async ({ browser }) => {
  const page = await openPage(browser, { reducedMotion: 'reduce' }, 6);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.locator('[data-lesson="yours"]').click();
  await page.locator('.coach-next').click();
  await page.evaluate(() => {
    const all = ((window as unknown as { said: string[] }).said = [] as string[]);
    new MutationObserver(() => {
      const now = document.querySelector('.coach-say .sr-only')?.textContent;
      if (now && now !== all.at(-1)) all.push(now);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  // All five, so that he has something to say to the end.
  await page.locator('.bids .bid').last().click();
  const done = page.getByRole('button', { name: 'Finish the tutorial' });
  await expect(async () => {
    await page.locator('.hand .cardbtn.legal:enabled').first().click({ timeout: 200 }).catch(() => {});
    await expect(done).toBeVisible({ timeout: 50 });
  }).toPass({ timeout: 60_000, intervals: [50] });
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
  expect(said.length).toBeGreaterThan(3);
  expect(said.filter((t) => t.includes('with 0 cards left'))).toEqual([]);
});

test('title page (D-093): every visit starts there, a newcomer meets the Jester and his tutorial, and both can be skipped', async ({ browser }) => {
  const page = await openPage(browser, {}, 1, true);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  const enter = page.getByRole('button', { name: 'Play', exact: true });
  await expect(page.getByRole('heading', { name: "Jester's Gambit" }).first()).toBeVisible();
  await enter.click();
  // Never played: he offers his lessons. The first one starts at once, and leaving it leads to the home page.
  const jester = page.getByRole('dialog', { name: /A new face at my table/ });
  await expect(jester).toBeVisible();
  await jester.getByRole('button', { name: 'Show me how' }).click();
  await expect(page.getByText('Lesson 1 / 7')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Leave the lesson' }).click();
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  await expect(page.locator('.intro')).toHaveCount(0);
  // Not again in this visit; in the next one the title page is there, but he isn't.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  await expect(page.locator('.intro')).toHaveCount(0);
  const later = await page.context().newPage();
  await later.goto(server.url);
  await later.getByRole('button', { name: 'Play', exact: true }).waitFor();
  await later.keyboard.press('x');
  await later.getByRole('button', { name: /^Free play/ }).click();
  await expect(later.getByRole('heading', { name: 'Free play' })).toBeVisible();

  const other = await openPage(browser, { viewport: { width: 390, height: 844 } }, 1, true);
  await other.goto(server.url);
  await other.getByRole('button', { name: 'Play', exact: true }).click();
  await other.getByRole('button', { name: 'I know the rules' }).click();
  await expect(other.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  await expect(other.locator('.intro')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the Jester speaks letter by letter (D-102): the bubble keeps its size and is never empty, a click or Space brings the rest', async ({ browser }) => {
  const page = await openPage(browser, {}, 0.4); // slowly, to see him in the middle of a sentence
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: 'Play the first lesson' }).click();
  const say = page.locator('.coach-say');
  const next = page.locator('.coach-next');
  /** How many of his letters can be seen, of how many; and the height of the bubble. */
  const now = () => say.evaluate((el) => ({
    seen: el.querySelector('.said')?.textContent?.length ?? 0, of: el.querySelector('.spoken')?.textContent?.length ?? 0, height: (el as HTMLElement).offsetHeight,
  }));
  await expect(say).toContainText('Welcome to my table!');
  const first = await now();
  expect(first.seen).toBeLessThan(first.of / 2);
  await expect.poll(async () => (await now()).seen).toBeGreaterThan(first.seen);
  // One at a time: never a whole word at once.
  const steps = await say.evaluate((el) => new Promise<number>((done) => {
    let was = el.querySelector('.said')!.textContent!.length;
    let most = 0;
    let looks = 0;
    const look = () => {
      const is = el.querySelector('.said')!.textContent!.length;
      most = Math.max(most, is - was);
      was = is;
      if (++looks < 25) requestAnimationFrame(look); else done(most);
    };
    requestAnimationFrame(look);
  }));
  expect(steps).toBeLessThanOrEqual(3);
  await expect(next).toBeHidden(); // he hasn't finished
  await say.click();
  const all = await now();
  expect(all.seen).toBe(all.of);
  expect(all.height).toBe(first.height);
  await setSpeed(page, 1);
  await next.click();

  // Without a mouse: Space first brings the rest, then goes on. From here on his bubble is never empty.
  await page.evaluate(() => {
    const w = window as unknown as { empty: number };
    w.empty = 0;
    const look = () => { if (!document.querySelector('.coach-say')?.textContent) w.empty++; requestAnimationFrame(look); };
    look();
  });
  await expect(page.locator('.bids .bid').nth(1)).toBeEnabled({ timeout: 20_000 });
  await page.keyboard.press('1');
  await page.keyboard.press('Space');
  await expect(page.locator('.hand .cardbtn.legal')).toBeFocused({ timeout: 20_000 });
  await page.keyboard.press('Space');
  await expect(next).toHaveCount(1, { timeout: 20_000 });
  await expect(next).toBeHidden();
  await page.keyboard.press('Space');
  await expect(next).toBeFocused({ timeout: 1500 });
  expect(await page.evaluate(() => (window as unknown as { empty: number }).empty)).toBe(0);
});

test('an invite link leads straight to the room; the Jester offers a newcomer his lessons there, and the seat stays (D-093)', { tag: '@quick' }, async ({ browser }) => {
  const host = await openPage(browser);
  await host.goto(server.url);
  await host.getByPlaceholder('e.g. Sam').fill('Ana');
  await host.getByRole('button', { name: 'Create room' }).click();
  await expect(host).toHaveURL(/room=[A-Z0-9]{4}/);
  await expect(host.locator('.jester-tip')).toHaveCount(0);
  const guest = await openPage(browser, {}, 1, true);
  await guest.goto(host.url());
  await expect(guest.locator('.intro')).toHaveCount(0);
  await guest.getByPlaceholder('e.g. Sam').fill('Ben');
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await guest.locator('.jester-tip').getByRole('button', { name: 'Show me how' }).click();
  await expect(guest.getByText('Lesson 1 / 7')).toBeVisible();
  await expect(host.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  await guest.goBack();
  await expect(guest.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  await expect(guest.locator('.jester-tip')).toHaveCount(0);
});

for (const [w, h] of [[1366, 768], [390, 844]] as const) {
  test(`how to play is one page at ${w}x${h}: its buttons lead to every part; a lesson brings you back where it was (D-093, D-171)`, w === 1366 ? { tag: '@quick' } : {}, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await page.goto(server.url);
    await page.getByRole('button', { name: 'How to play' }).click();
    const nav = page.getByRole('navigation', { name: 'On this page' });
    await expect(page.locator('.how-lessons.seven').getByRole('button')).toHaveCount(LESSONS.length);
    for (const [name, title] of [['Bosses', 'Bosses'], ['The modes', 'The modes'], ['At a glance', 'At a glance']] as const) {
      await nav.getByRole('button', { name }).click();
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeInViewport();
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    const lesson = page.locator('.how-lessons.seven').getByRole('button', { name: 'Trump', exact: false }).filter({ hasText: /^3/ });
    await lesson.click();
    await expect(page.getByText('Lesson 3 / 7')).toBeVisible();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Leave the lesson' }).click();
    await expect(lesson).toBeFocused();
    await expect(lesson).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  });
}

test('tutorial: "Play" on the tiles of the additional modes: the sword and Sealed Fate at the table', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  // One move he doesn't accept in each, and the steps where the learner makes it.
  for (const [mode, wrong] of [['sword', { decline: true }], ['extreme', { magician: true }]] as const) {
    await page.locator(`#how-${mode}`).getByRole('button', { name: /^Play/ }).click();
    const lesson = MODE_LESSONS.find((l) => l.mode === mode)!;
    const sizes = new Set<string>();
    for (const step of lesson.steps) {
      if ('by' in step) continue;
      await jesterSays(page, step.say);
      // Nothing changes its size, whatever panel is open (D-085).
      sizes.add(await page.locator('.arena, .hand').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height).join(' ')));
      if ('next' in step) {
        await page.locator('.coach-next').click();
        continue;
      }
      if ('push' in step.you || 'seals' in step.you) {
        await makeMove(page, wrong);
        await jesterSays(page, answerTo(step, wrong));
        await expect(page.locator('.actionbar .sb-btn.pointed')).toHaveCount(1); // and shows where to begin
      }
      await makeMove(page, step.you);
    }
    expect([...sizes]).toHaveLength(1);
    if (mode === 'sword') await expect(page.locator('.table.game')).toHaveCount(0); // back in the rules
  }
  // Sealed Fate has a second lesson, and the Menu leads out of it.
  for (const step of MODE_LESSONS.filter((l) => l.mode === 'extreme')[1]!.steps) {
    if ('by' in step) continue;
    await jesterSays(page, step.say);
    if ('next' in step) {
      await page.locator('.coach-next').click();
      continue;
    }
    if ('giveBack' in step.you) {
      // Which seal goes back is about this trick, so it stays until you have chosen (D-106).
      await setSpeed(page, 30);
      await page.waitForTimeout(500);
      await expect(page.locator('.trick figure')).toHaveCount(3);
      await expect(page.locator('.trick figure.won')).toHaveCount(1);
      await makeMove(page, step.you);
      await expect(page.locator('.trick figure')).toHaveCount(0);
      break;
    }
    await makeMove(page, step.you);
  }
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Leave the lesson' }).click();
  await expect(page.locator('.table.game')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('wizard.tutorial.v1'))).toBe('["sword","extreme"]');
});

test('setup: only the base game on show; everything else is behind one button and off', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(`${server.url}#free`);
  await expect(page.locator('.game-facts dd')).toHaveText(['15', 'about 35 min', '60', '4, from 1 to 13', '4', '4']);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  const more = page.getByRole('button', { name: /Additional game modes and options/ });
  await more.click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: /Bids can't add up/ }).check();
  await more.click();
  await expect(page.locator('.exp-summary')).toHaveText("Bids can't add up");
});

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`trump comes up in the middle and lands on its chip; the card that is ahead carries the tag, at ${viewport.width}x${viewport.height} (D-080, D-081)`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openPage(browser, { viewport });
    await page.goto(`${server.url}/#free`);
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    const text = page.locator('.trump-reveal.face .reveal-text');
    await expect(text).toHaveText(/is trump|No trump/, { timeout: 6_000 });
    const title = (await text.locator('b').innerText()).trim();
    // The end of its flight, looked up in the animation itself (a busy computer leaves out the last frames): how far the
    // middle of the card is from the small picture it turns into.
    const missed = page.evaluate(() => new Promise<number>((done) => {
      const look = () => {
        const flight = document.querySelector('.trump-reveal.fly')?.getAnimations()[0];
        if (!flight) return void requestAnimationFrame(look);
        const now = flight.currentTime;
        flight.currentTime = Number(flight.effect!.getComputedTiming().duration) - 0.01;
        const [a, b] = [window.rectOf(document.querySelector('.reveal-card')!), window.rectOf(document.querySelector('.trump-pic .pcard')!)];
        flight.currentTime = now;
        done(Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2));
      };
      look();
    }));
    await expect(page.locator('.trump-spot.landed')).toBeVisible({ timeout: 6_000 });
    expect(await missed).toBeLessThan(6);
    await expect(page.locator('.trump-reveal')).toHaveCount(0);
    // At its place: the turned-up card itself, small (D-083).
    await expect(page.locator('.trump-pic .pcard')).toBeVisible();
    await expect(page.locator('.trump-chip .trump-name')).toHaveText(title === 'No trump' ? /Lead colour/ : new RegExp(title.split(' ')[0]!));

    // Until a trick is over there is exactly one tag, on the one card marked as ahead; at the end it is on the winner's.
    let ends = 0;
    await expect(async () => {
      await page.locator('.bids .bid:enabled, .hand .cardbtn.legal:enabled, .next-round-btn').first().click({ timeout: 200 }).catch(() => {});
      const seen = await page.evaluate(() => {
        const tag = document.querySelector('.winning-tag');
        const says = tag?.textContent ?? '';
        const card = document.querySelector('.trick figure.won .cardwrap');
        const won = card && window.rectOf(card);
        const t = tag?.getBoundingClientRect();
        return { says, tags: document.querySelectorAll('.winning-tag').length, marked: document.querySelectorAll('.trick figure.best').length,
          off: won && t ? Math.abs(won.left + won.width / 2 - t.left - t.width / 2) : null };
      });
      expect(seen.tags).toBeLessThanOrEqual(1);
      expect(seen.marked).toBeLessThanOrEqual(1);
      if (seen.says.includes('Wins!') && seen.off !== null && seen.off < 12) ends++;
      expect(ends).toBeGreaterThan(0);
    }).toPass({ timeout: 90_000, intervals: [60] });
  });
}

test('who won a trick: the words, the gold frame and the tag say it at the same moment, about the same player, and why (D-096)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } }, SLOW);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  // Looks at every single frame.
  await page.evaluate(() => {
    const w = window as unknown as { __wrong: string[]; __tricks: Set<string>; __why: Set<string> };
    w.__wrong = [];
    w.__tricks = new Set();
    w.__why = new Set();
    const look = () => {
      requestAnimationFrame(look);
      const words = document.querySelector<HTMLElement>('.trick-note');
      const cards = [...document.querySelectorAll<HTMLElement>('.trick figure')];
      const gold = cards.filter((c) => c.classList.contains('won'));
      const spoken = !!words && getComputedStyle(words).visibility === 'visible';
      if (spoken !== gold.length > 0) return void w.__wrong.push(`words: ${spoken}, gold frames: ${gold.length}`);
      if (!spoken) return;
      const name = gold[0]!.querySelector('figcaption')!.textContent!;
      const tag = document.querySelector('.winning-tag')?.textContent ?? '';
      if (!words.textContent!.startsWith(name === 'You' ? 'You win' : `${name} wins`) || !tag.includes('Wins!')) w.__wrong.push(`${words.textContent} | ${name} | ${tag}`);
      const sign = document.querySelector<HTMLElement>('.winning-tag');
      if (sign && Math.abs(sign.offsetLeft - gold[0]!.offsetLeft) > 2) w.__wrong.push(`the tag is ${Math.round(sign.offsetLeft - gold[0]!.offsetLeft)} px beside the card of ${name}`);
      w.__tricks.add(cards.map((c) => c.dataset['card']).join());
      w.__why.add(document.querySelector('.next-trick')!.textContent!);
    };
    look();
    setInterval(() => document.querySelector<HTMLButtonElement>('.next-round-btn:enabled')?.click(), 300);
  });
  await autoplay(page, 4);
  await expect(page.locator('.round')).toHaveText(/Round 4/, { timeout: 90_000 });
  const seen = await page.evaluate(() => {
    const w = window as unknown as { __wrong: string[]; __tricks: Set<string>; __why: Set<string> };
    return { wrong: w.__wrong, tricks: w.__tricks.size, why: [...w.__why] };
  });
  expect(seen.wrong).toEqual([]);
  expect(seen.tricks).toBeGreaterThanOrEqual(6);
  for (const why of seen.why) expect(why).toMatch(/wins|Nobody else played/);
});

test('a big window is filled by the table: no towers, bigger cards than on a laptop; the menus keep their towers (D-082)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1920, height: 1000 } });
  await page.goto(`${server.url}/#free`);
  await expect(page.locator('.tower-left')).toBeVisible();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  const card = page.locator('.hand .cardbtn').first();
  await expect(card).toBeVisible();
  await expect(page.locator('.tower-left')).toBeHidden();
  const width = async () => (await card.boundingBox())!.width;
  expect((await page.locator('.parchment').boundingBox())!.width).toBeGreaterThan(1900);
  await page.waitForTimeout(1200);
  const big = await width();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(width).toBeLessThan(big * 0.85);
});

test('themes (D-084): chosen at home, kept after a reload, changed in the middle of a game; its own story bosses; the lessons keep the old cast', { tag: '@quick' }, async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } });
  const look = () => page.evaluate(() => document.documentElement.dataset['look'] ?? 'medieval');
  await page.goto(server.url);
  await expect(page.locator('.showcase .pc-name').nth(1)).toHaveText('Sorcerer');
  await openLook(page);
  await page.getByRole('radio', { name: /The Clockwork Court/ }).click();
  await expect(page.getByRole('radio', { name: /The Clockwork Court/ })).toBeChecked();
  await page.getByRole('button', { name: 'Done' }).click();
  const cast = page.locator('.showcase .pc-name');
  await expect(cast).toHaveText(['Locomotive', 'Inventor', 'Tycoon', 'Automaton', 'Cyclist']);
  await expect(page.locator('.hero-line')).toContainText('Inventors always win, Automatons never do');

  await page.reload();
  await expect(cast.nth(1)).toHaveText('Inventor');
  expect(await look()).toBe('clockwork');

  // "How to play" speaks of the player's own cast; only the lessons have the old one, and the page says who is who.
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.look-note')).toContainText('Inventor');
  await expect(page.locator('.glance')).toContainText('The first Inventor');
  await expect(page.locator('.how-picture .pc-name').first()).toHaveText('Locomotive');
  await page.getByRole('button', { name: /^Play the first lesson/ }).click();
  await expect(page.locator('.hand .pc-name').first()).toHaveText(/^(Dragon|King|Queen|Gnome|Goblin|Knight|Sorcerer|Jester|Witch|Troll|Archer|Fox|Wolf|Mouse|Monk|Peasant|Thief|Crusader|Golem)$/);
  await page.keyboard.press('q');
  await page.locator('.how').getByRole('button', { name: 'Back' }).click();
  await expect(cast.nth(1)).toHaveText('Inventor');

  // Story mode has bosses of its own in the theme, all of them.
  const ids = BOSS_IDS.filter((id) => id !== 'wizard');
  await page.evaluate((all) => {
    localStorage.setItem('jg-story', JSON.stringify(Object.fromEntries(all.map((id) => [id, { stars: { medium: 1 }, losses: 0 }]))));
    localStorage.setItem('jg-story-last', '1');
  }, ids);
  await page.goto(`${server.url}/#story`);
  await expect(page.locator('.story-page :is(.pcard, .pc-name)')).toHaveCount(0); // nobody in the story is a card (D-205)
  await expect(page.locator('.boss-tile-name')).toHaveText(['Smudge', 'Big Doug', 'Lofty', 'Baroness Bea', 'Professor Nil', 'The Triplets', 'Number Thirteen', 'Old Bubbles', 'Captain Brine', 'Hissandra', 'Meridian', 'Cinder', 'Theodore T. Tycoon', 'Baron Cling', 'Miss Echo', 'The Automaton', 'The Inventor']);
  expect(await look()).toBe('clockwork');

  // In a game: the hand changes with the theme, and the game goes on.
  await page.goto(`${server.url}/#free`);
  await expect(page.locator('.game-facts dt').nth(4)).toHaveText('Inventors');
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  const mine = page.locator('.hand .pc-name').first();
  await expect(mine).toBeVisible();
  const before = await mine.textContent();
  await page.getByRole('button', { name: 'Menu' }).click();
  await openLook(page);
  await page.getByRole('radio', { name: /The Old Kingdom/ }).click();
  await page.getByRole('button', { name: 'Resume game' }).click();
  await expect(mine).not.toHaveText(before!);
  expect(await look()).toBe('medieval');
  await expect(page.locator('.round').first()).toContainText('Round 1');
});

/** The music's loudest layer, by where the mood wants them (fx/score.ts), is this one. */
type Music = { mood: string; at: number | null; layers: Record<string, { level: number; now: number }> };
const music = (page: Page) => page.evaluate(() => (window as unknown as { __jgAudio(): Music }).__jgAudio());
async function heard(page: Page, file: string, sounds: boolean) {
  if (sounds) await expect.poll(async () => { const { layers } = await music(page); return file === 'music-tune' ? (layers[file]?.level ? file : '') : Object.entries(layers).sort((a, b) => b[1].level - a[1].level)[0]?.[0]; }).toBe(file);
}

test('the Clockwork Court has a band of its own, which takes over in the middle of the tune (D-123)', async ({ browser }) => {
  const page = await openPage(browser);
  await page.addInitScript(() => localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: false, volume: 0.7, music: true, musicVolume: 0.6 })));
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/sounds/music-')) asked.push(r.url().split('/').at(-1)!); });
  // Playwright's WebKit for Windows is built without Web Audio: no band plays there. (On Linux, in CI, it has it.)
  const sounds = !(browser.browserType().name() === 'webkit' && process.platform === 'win32');
  const hear = (file: string) => heard(page, file, sounds);
  await page.goto(server.url);
  await openLook(page);
  await hear('music-tune');
  await page.getByRole('radio', { name: /The Clockwork Court/ }).click();
  await expect(page.getByRole('radio', { name: /The Clockwork Court/ })).toBeChecked();
  await hear('music-loop-clockwork');
  await page.goto(`${server.url}/#daily`);
  await hear('music-game-clockwork');
  // Next time the old band isn't even loaded.
  await page.goto(`${server.url}/#solo`);
  await page.reload();
  asked.length = 0;
  await page.getByRole('heading', { name: 'Free play', exact: true }).click();
  await hear('music-loop-clockwork');
  if (sounds) expect(asked).toEqual(['music-loop-clockwork.mp3']);
});

for (const [w, h] of [[1366, 768], [390, 844]] as const) {
  test(`in the Clockwork Court you choose who plays, in the sound panel, at ${w}x${h} (D-125)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h } }, SKIP);
    // openPage writes the settings anew for every page that is loaded; what was saved before a reload is put back.
    await page.addInitScript(() => localStorage.setItem('wizard.sound.v2', sessionStorage.getItem('kept') ?? JSON.stringify({ muted: false, volume: 0.7, music: true, musicVolume: 0.6 })));
    // Playwright's WebKit for Windows is built without Web Audio: no band plays there. (On Linux, in CI, it has it.)
    // What the panel shows and remembers has to be right there too.
    const sounds = !(browser.browserType().name() === 'webkit' && process.platform === 'win32');
    const hear = (file: string) => heard(page, file, sounds);
    const panel = page.locator('.sound-panel');
    const speaker = page.getByRole('button', { name: 'Sound and music settings' });
    const machine = panel.getByRole('radio', { name: 'Steam machine' });
    const airship = panel.getByRole('radio', { name: 'Airship band' });
    await page.goto(server.url);
    // The Old Kingdom has one band, so there is nothing to choose.
    await speaker.click();
    await expect(panel.getByRole('checkbox', { name: 'Music' })).toBeVisible();
    await expect(panel.getByRole('radio')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await openLook(page);
    await page.getByRole('radio', { name: /The Clockwork Court/ }).click();
    await expect(page.getByRole('radio', { name: /The Clockwork Court/ })).toBeChecked();
    await hear('music-loop-clockwork');
    await page.getByRole('button', { name: 'Done' }).click();
    // The machine plays until you choose; with the keyboard, and all of the panel is in the window.
    await speaker.click();
    await expect(machine).toBeChecked();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w);
    await machine.focus();
    await page.keyboard.press('ArrowDown');
    await expect(airship).toBeChecked();
    await expect(airship).toBeFocused();
    await hear('music-loop-airship');
    // It is remembered, and plays at the table too.
    await page.evaluate(() => sessionStorage.setItem('kept', localStorage.getItem('wizard.sound.v2')!));
    await page.reload();
    await page.goto(`${server.url}/#daily`);
    await expect(page.locator('.sound-tool')).toBeVisible(); // the corner's button gives way to the one in the bar
    await speaker.click();
    await expect(airship).toBeChecked();
    await hear('music-game-airship');
    // And back, in the middle of the game.
    await panel.getByText('Steam machine').click();
    await expect(machine).toBeChecked();
    await hear('music-game-clockwork');
  });
}

for (const [w, h] of [[1366, 768], [390, 844]] as const) {
  for (const mode of ['plain', 'special', 'boss']) {
    test(`the table keeps its size for a whole round, whatever is asked of you, at ${w}x${h}, ${mode} (D-085)`, w === 1366 && mode === 'special' ? { tag: '@quick' } : {}, async ({ browser }) => {
      // No animations, but not SKIP: everything has to stay for some frames to be looked at.
      const page = await openPage(browser, { viewport: { width: w, height: h }, reducedMotion: 'reduce' }, FAST);
      if (mode === 'boss') {
        await page.goto(`${server.url}/#story`);
        await page.getByRole('button', { name: /^Grik/ }).click();
        await page.getByRole('button', { name: 'Fight' }).click();
      } else {
        await page.goto(`${server.url}/#free`);
        if (mode === 'special') {
          await page.getByRole('button', { name: /Additional game modes/ }).click();
          for (const name of [/^Side bets/, /^Half-blind/]) await page.getByRole('checkbox', { name }).check();
        }
        await page.getByRole('button', { name: /^Start: you vs/ }).click();
      }
      await expect(page.locator('.arena')).toBeVisible();
      await page.waitForTimeout(400);
      // Every height the table has in every round, frame by frame.
      await page.evaluate(() => {
        const seen: Record<string, number[]> = {};
        (window as unknown as { seen: typeof seen }).seen = seen;
        (function frame() {
          const round = document.querySelector('.round')?.textContent ?? '';
          const table = document.querySelector<HTMLElement>('.arena .trick');
          // Between rounds (the results lie over the table) the cards of the new round may set another size.
          if (table && !document.querySelector('.table-overlay')) {
            const height = table.offsetHeight;
            if (!(seen[round] ??= []).includes(height)) seen[round].push(height);
          }
          requestAnimationFrame(frame);
        })();
      });
      // Side bets, bids, cards and "Next round", clicked inside the page so that a slow machine can't hold it up.
      await page.evaluate(() => {
        const click = (sel: string) => document.querySelector<HTMLButtonElement>(sel)?.click();
        setInterval(() => {
          if (document.querySelector('.round')?.textContent?.includes('Round 3')) return;
          click('.sb-btn:enabled');
          click('.bids .bid:enabled, .hand .cardbtn.legal:enabled');
          [...document.querySelectorAll('button')].find((b) => /^Next round/.test(b.textContent ?? ''))?.click();
        }, 300);
      });
      await expect(page.locator('.round').first()).toContainText('Round 3', { timeout: 60_000 });
      const seen = await page.evaluate(() => (window as unknown as { seen: Record<string, number[]> }).seen);
      for (const [round, heights] of Object.entries(seen)) expect(heights, `${mode}, ${round}`).toHaveLength(1);
    });
  }
}

test('choosing a boss: it makes its entrance, once in full; any key skips it, and nothing moves with reduced motion (D-086)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } });
  await installSpeed(page, 1);
  // A scene that is to be skipped plays slowly: on a busy computer it would be over before the click comes.
  const slowly = () => setSpeed(page, 0.2);
  /** This long by the clock of the page. A click just after the start doesn't count yet. */
  const played = (ms: number) => page.evaluate((t) => new Promise((done) => setTimeout(done, t)), ms);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}/#story`);
  const grik = page.getByRole('button', { name: /^Grik/ });
  const fight = page.getByRole('button', { name: 'Fight' });
  const width = await page.evaluate(() => document.documentElement.clientWidth);

  // The first time: he comes up out of the dark, he says his name, and the same greeting is on his page afterwards.
  await grik.click();
  await expect(page.locator('.be')).toBeVisible();
  await expect(page.locator('.be-name')).toHaveText('Grik');
  await expect(page.locator('.be .pcard')).toHaveCount(0); // no card around him (D-205)
  const line = await page.locator('.be-line').textContent();
  expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(width);
  await expect(page.locator('.be, .be-words')).toHaveCount(0, { timeout: 6_000 });
  await expect(page.locator('.boss-quote')).toHaveText(line!);
  await expect(fight).toBeFocused();

  // You against him; a click goes straight to the table. A rematch doesn't show it again.
  await slowly();
  await fight.click();
  await expect(page.locator('.vs-name')).toHaveText(['You', 'Grik']);
  await played(300);
  await page.locator('.vs').click();
  await expect(page.locator('.vs')).toHaveCount(0, { timeout: 500 });
  await setSpeed(page, 1);
  await expect(page.getByRole('meter', { name: 'Life: Grik' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await page.waitForTimeout(200);
  await expect(page.locator('.vs')).toHaveCount(0);

  // The second time: the short one. Enter skips it and doesn't press the button below.
  await page.evaluate(() => localStorage.removeItem('jg-story-battle')); // otherwise it would go on (D-191)
  await page.reload();
  await slowly();
  await grik.click();
  await expect(page.locator('.be-words.short')).toBeVisible();
  await played(250);
  await page.keyboard.press('Enter');
  await expect(page.locator('.be')).toHaveCount(0, { timeout: 500 });
  await setSpeed(page, 1);
  await expect(fight).toBeFocused();
  await expect(page.locator('.vs')).toHaveCount(0);

  // Leaving with the back button in the middle of it leaves nothing behind.
  await fight.click();
  await expect(page.locator('.vs')).toBeVisible();
  await page.evaluate(() => { location.hash = ''; });
  await expect(page.locator('.vs')).toHaveCount(0);
  await expect(page.locator('.home')).toBeVisible();

  const still = await openPage(browser, { reducedMotion: 'reduce' });
  await still.goto(`${server.url}/#story`);
  await still.getByRole('button', { name: /^Grik/ }).click();
  await expect(still.getByRole('button', { name: 'Fight' })).toBeFocused({ timeout: 500 });
  await expect(still.locator('.be')).toHaveCount(0);
  await still.getByRole('button', { name: 'Fight' }).click();
  await expect(still.getByRole('meter', { name: 'Life: Grik' })).toBeVisible({ timeout: 1_000 });
  expect(errors).toEqual([]);
});
