// End-to-end: real browsers against the real server and the built web app.
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page, Route } from '@playwright/test';
import { LESSONS, MODE_LESSONS, answerTo } from '@wizard/game-engine';
import type { LessonMove } from '@wizard/game-engine';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, setSpeed, stopAt } from './speed.ts';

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

declare global {
  interface Window {
    /**
     * For code inside the page: where an element is on the screen. Cards are scaled with the CSS `zoom`, and WebKit leaves
     * that out of getBoundingClientRect (D-113). The game has its own (rect.ts); this one is written separately on purpose.
     */
    rectOf(el: Element): DOMRect;
  }
}

/**
 * A page in its own browser profile (like a separate computer), with the game's sound and music off. Unless it is `fresh`,
 * it is past the title page and knows the Jester already (D-093).
 */
async function openPage(browser: Browser, opts: BrowserContextOptions = {}, speed = 1, fresh = false): Promise<Page> {
  const ctx = await browser.newContext({ ...(speed === SKIP ? { reducedMotion: 'reduce' } : {}), ...opts });
  open.push(ctx);
  await ctx.addInitScript((known) => {
    window.rectOf = (el) => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.cssText = 'position: fixed; width: 10px; zoom: 2';
      const wide = probe.getBoundingClientRect().width;
      probe.remove();
      const r = el.getBoundingClientRect();
      if (wide === 20) return r;
      let z = 1;
      for (let e: Element | null = el; e; e = e.parentElement) z *= Number(getComputedStyle(e).zoom);
      return new DOMRect(r.x * z, r.y * z, r.width * z, r.height * z);
    };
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
 * the first legal card, the first suit, the first free duel number, "Decline" for the double-edged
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
      (pick('.duel-picks button') ?? decline ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
    }, 200);
  }, untilRound);
}
const stopAutoplay = (page: Page) => page.evaluate(() => clearInterval((window as unknown as { __auto?: number }).__auto));
const handOf = (page: Page) => page.getByRole('region', { name: 'Your hand' }).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));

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
  // Every number card exists once; Wizards and Jesters don't, so both may hold one.
  if (!/Wizard|Jester/.test(handA[0]!)) expect(handA[0]).not.toEqual(handB[0]);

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
  await expect.poll(prompts).toContain('Your turn');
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

test('solo against bots on a phone: menus upright, the table sideways; round 1, then "Next round" (D-141)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: browser.browserType().name() !== 'firefox' }, SKIP);
  const turn = page.getByRole('heading', { name: 'Turn your phone sideways' });
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Play solo' }).click();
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

test('keyboard only: a solo round played with Tab and Enter (D02)', async ({ browser }) => {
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
  await keys.press('ArrowLeft');
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeFocused();
  await keys.press('Enter');
  await expect(page.getByRole('button', { name: 'Start the story' })).toBeVisible();
  await keys.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Start the story' })).toBeFocused();
  await keys.press('Escape');
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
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
  for (const [key, title] of [['s', 'Scoreboard'], ['k', 'Keyboard']] as const) {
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
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
});

for (const [w, h] of [[1366, 768], [390, 844], [844, 390]] as const) {
  test(`the buttons at the top (D-098): scoreboard and sound have their own, and the Menu is short, at ${w}x${h}`, async ({ browser }) => {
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
  await page.getByLabel('Big table', { exact: true }).selectOption('12');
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

test('half-blind bidding (EX4): face-down cards, the others\' hidden cards on their seats, reveal after the bids', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Half-blind bidding').click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText('Half-blind');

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

test('teams and side bets (EX6 + EX5): team badges and totals, a secret side bet, scored in the summary', async ({ browser }) => {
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

test('double-edged sword and chaos (EX7 + EX8): change a bid, hands pass left, scored as bidder and holder', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Double-edged sword', { exact: true }).click();
  await page.getByText('Absolute chaos', { exact: true }).click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText(['Chaos', 'Double edge']);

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
  const markers = [target, 'You'].map((name) => page.locator('.seat', { has: page.locator(`.seat-name[title="${name}"]`) }).locator('.de-marker'));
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
  await expect(page.locator('.mod-hint')).toContainText("Chaos: you're playing");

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
  await page.getByText('+ Pearl & Onyx (black)').click();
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
  await expect(page.getByText('56-card deck (6 colours of 1–8, 4 Wizards, 4 Jesters) · 3 rounds')).toBeVisible();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.getByText('Round 1 / 3')).toBeVisible();

  // Play the whole short game: it ends after round 3.
  for (const next of [2, 3]) {
    await autoplay(page, next);
    await page.getByRole('button', { name: /^Next round/ }).click({ timeout: 40_000 });
  }
  await autoplay(page, 99);
  // A tie for first place goes to a dice duel, which can take many rolls: that is the end of the game too.
  const end = page.locator('.ribbon', { hasText: 'Game over' }).or(page.getByRole('region', { name: 'Dice duel' }));
  await expect(end.first()).toBeVisible({ timeout: 40_000 });
  await stopAutoplay(page);
});

test('short game (NEW-9): one click in free play and in the lobby, follows the number of players, and typed rounds win', async ({ browser }) => {
  const page = await openPage(browser, { reducedMotion: 'reduce' }, FAST);
  await page.goto(`${server.url}/#free`);
  const full = page.getByRole('radio', { name: /^Full game/ });
  const short = page.getByRole('radio', { name: /^Short game/ });
  await expect(full).toBeChecked();
  await expect(page.getByText('Full game 15 rounds, about 35 min')).toBeVisible();
  await page.getByText('Short game 9 rounds, about 15 min').click();
  await expect(short).toBeChecked();
  await expect(page.getByText('9 rounds, about 15 minutes')).toBeVisible();
  await page.getByLabel('Opponents').selectOption('5');
  await expect(page.getByText('7 rounds, about 15 minutes')).toBeVisible();

  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  const rounds = page.getByRole('textbox', { name: /^Rounds/ });
  await rounds.fill('4');
  await rounds.blur();
  await expect(page.getByText(/ 4 rounds, about/)).toBeVisible();
  for (const r of [full, short]) await expect(r).not.toBeChecked();
  // The usual number typed in is the full game, not the short one.
  await rounds.fill('10');
  await rounds.blur();
  await expect(full).toBeChecked();
  await page.getByText('Short game 7 rounds').click();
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
  await expect(ben.getByText('Short game 10 rounds, about 15 min')).toBeVisible();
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
  await expect(page.getByText(/rounds, about \d+ minutes/)).toBeVisible();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.mod-badge')).toHaveText(["Jester's wheel"]);
  await autoplay(page, 2);
  await expect(page.getByRole('button', { name: /^Next round/ })).toBeVisible({ timeout: 60_000 });
  await setSpeed(page, 1); // the announcement only stays for a moment
  await page.getByRole('button', { name: /^Next round/ }).click();
  await expect(page.locator('.herald.wheel')).toBeVisible();
  // One badge only: the wheel's rule isn't listed a second time as a mode of its own.
  await expect(page.locator('.mod-badge')).toHaveText([/^Wheel: (Half-blind|Side bets|Chaos|Double points)$/]);
});

test('boss battles: meet the first boss, fight a round, life goes down; the others are locked', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Play solo' }).click();
  await expect(page.getByText('First up: Grik the Coin Thief')).toBeVisible();
  await page.getByRole('button', { name: 'Start the story' }).click();
  await expect(page.locator('.boss-tile')).toHaveCount(9);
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
  await expect(page.getByText("This battle ends and can't be continued.")).toBeVisible();
  expect(errors).toEqual([]);
});

test('boss battles: progress is kept, and three lost battles open the next boss', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(server.url);
  await page.evaluate(() => localStorage.setItem('jg-bosses', JSON.stringify({ goblin: { stars: 2, losses: 1 }, witch: { stars: 0, losses: 3 } })));
  await page.goto(`${server.url}/#story`);
  await page.reload();
  await expect(page.locator('.boss-tile:enabled')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Grik the Coin Thief, 2 of 3 stars' })).toBeVisible();
  await expect(page.getByText('1 of 9 beaten')).toBeVisible();
});

test('boss battles: every blow is shown once, the rules are at hand, and the battle can be restarted', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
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
  await expect(page.locator('.tip-pop')).toContainText('dice duel');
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
  expect(hits.length).toBeGreaterThan(0);
  expect(new Set(hits).size).toBe(hits.length);

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await expect(page.locator('.round')).toHaveText(/Round 1/);
  const you = page.getByRole('meter', { name: 'Life: You' });
  expect(await you.getAttribute('aria-valuenow')).toBe(await you.getAttribute('aria-valuemax'));
});

test('boss battles: difficulties have their own stars, and the Wizard comes when all nine are beaten', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  const nine = ['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon', 'lich', 'jester'];
  // Lost three times to the last one: the next would open, but there is no next one yet.
  await page.evaluate((ids) => localStorage.setItem('jg-bosses', JSON.stringify(Object.fromEntries(ids.map((id) => [id, id === 'jester' ? { stars: {}, losses: 3 } : { stars: { easy: 2 }, losses: 0 }])))), nine);
  await page.goto(`${server.url}/#story`);
  await expect(page.locator('.boss-tile')).toHaveCount(9);
  await expect(page.getByText('0 of 9 beaten on Medium')).toBeVisible();
  await page.getByRole('radio', { name: 'Easy' }).click();
  await expect(page.getByText('8 of 9 beaten on Easy')).toBeVisible();

  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('jg-bosses')!); p.jester.stars.hard = 1; localStorage.setItem('jg-bosses', JSON.stringify(p)); });
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'The Wizard appears' })).toBeVisible();
  await page.getByRole('button', { name: 'Face him' }).click({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /The Wizard/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Easy' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Challenge' }).click();
  await expect(page.getByText('They help the boss.')).toBeVisible();
  // He is on the list from now on, and doesn't make his entrance again.
  await page.getByRole('button', { name: 'All bosses' }).click();
  await expect(page.locator('.boss-tile')).toHaveCount(10);
  expect(errors).toEqual([]);
});

test('Sealed Fate (EX1): from the solo setup, predict with seals, play a trick', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Play solo' }).click();
  await page.getByRole('button', { name: 'Set up a game' }).click();
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByRole('button', { name: 'Play Sealed Fate instead' }).click();
  // Wait for the setup of Sealed Fate: the solo setup has an "Opponents" list too.
  await expect(page.getByRole('heading', { name: /^Sealed Fate/ })).toBeVisible();
  await page.getByLabel('Opponents').selectOption('2');
  await expect(page.getByText('five colours of 1–9')).toBeVisible();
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
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Sealed Fate (3–5 players)').click();
  await expect(page.getByText('Sealed Fate needs 3 to 5 players.')).toBeVisible();
  await page.getByRole('button', { name: 'Add medium bot' }).click();
  await page.getByRole('button', { name: 'Add medium bot' }).click();
  await expect(page.getByText('3 players: five colours of 1–9, 15 cards each · 6 rounds')).toBeVisible();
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
  test(`the game fits one ${w}x${h} screen: top bar, every seat, the prompt and the whole hand, no page scroll`, async ({ browser }) => {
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
  test(`all modes at once at ${w}x${h}: what you need is in the window and nothing lies over it (D-141)`, async ({ browser }) => {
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
    await page.getByLabel('Big table', { exact: true }).selectOption('12');
    await page.getByRole('button', { name: /^Start: you vs 11/ }).click();
    await autoplay(page, 2);
    await expect(page.locator('.summary tbody tr')).toHaveCount(12, { timeout: 40_000 });
    await expect(page.locator('.next-round-btn')).toBeVisible();
    await stopAutoplay(page);
    await page.waitForTimeout(400);
    expect(await hiddenParts(page, '.overlay-panel h2, .summary th:first-child, .summary td:first-child, .next-round-btn')).toEqual([]);
  });
}

test('the menus fit the screen: bigger on a big one, and on a small laptop the main button is in sight (D-141)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1920, height: 950 } });
  await page.goto(server.url);
  const solo = page.getByRole('button', { name: 'Play solo' });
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
      await page.getByLabel('Big table', { exact: true }).selectOption(String(players));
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
    await page.getByLabel('Big table', { exact: true }).selectOption('12'); // every bot, "Nell the Necromancer" too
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

test('round summary: an overlay over the table; no turn wheel while it shows (D-053)', async ({ browser }) => {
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
  await expect(page.locator('.prompt h2')).toContainText('Your turn', { timeout: 30_000 });

  const setHidden = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  await expect(page).toHaveTitle("● Your turn — Jester's Gambit");
  await setHidden(false);
  await expect(page).toHaveTitle("Jester's Gambit");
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

test('parts are loaded when they are opened (D-107): nothing of them on the home page, and Back works', async ({ browser }) => {
  const page = await openPage(browser);
  const got: string[] = [];
  page.on('request', (r) => { const name = /\/assets\/(part-[a-z]+|[a-z]+)-.*\.js$/.exec(r.url())?.[1]; if (name) got.push(name); });
  await page.goto(server.url, { waitUntil: 'networkidle' });
  await expect(page.locator('.home')).toBeVisible();
  expect(got).toEqual(['index']);
  // Every way in brings its own part. The rules and the lessons are one.
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('button', { name: 'Start the tutorial' })).toBeVisible();
  expect(got).toContain('part-rules');
  expect(got).not.toContain('part-boss');
  await page.goBack();
  await page.getByRole('button', { name: 'Play solo' }).click();
  await expect(page.getByRole('heading', { name: 'Free play' })).toBeVisible();
  expect(got).not.toContain('part-boss');
  await page.getByRole('button', { name: 'Start the story' }).click();
  await expect(page.getByRole('button', { name: /^Grik/ })).toBeVisible();
  expect(got).toContain('part-boss');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Free play' })).toBeVisible();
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
  await page.route('**/assets/part-rules-*.js', (r) => (broken ? r.abort() : r.fallback()));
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
  await expect(page.getByRole('button', { name: 'Start the tutorial' })).toBeVisible();
  await page.locator('.guide-back').click();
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
  await page.route('**/assets/part-rules-*.js', (r) => { line.asked++; return answer(r, 'file'); });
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
  await page.getByRole('button', { name: 'Play solo' }).click();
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
  await expect(page.getByRole('button', { name: 'Start the tutorial' })).toBeVisible();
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
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    await expect(page.getByText('Round 1 / 15')).toBeVisible();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'How to play' }).click();
  };
  await page.goto(`${server.url}/#free`);
  await rules();
  await expect(page.getByRole('alert')).toContainText('Your game is still there');
  // The connection comes back only after a while.
  await page.keyboard.press('Enter');
  Object.assign(line, { file: 'ok', asked: 0 });
  await expect.poll(() => line.asked).toBeGreaterThan(0); // POLL
  await page.waitForTimeout(500);
  await page.reload();
  await rules();
  await expect(page.locator('.guide-back')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

const COLOUR: Record<string, string> = { H: 'Crimson', S: 'Azure', C: 'Verdant', D: 'Gold', Z: 'Wizard', N: 'Jester', hearts: 'Crimson', spades: 'Azure', clubs: 'Verdant', diamonds: 'Gold', black: 'Onyx' };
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
  await page.getByRole('button', { name: 'Start the tutorial' }).click();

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
  await expect(page.getByText('You know the game!')).toBeVisible();
  await page.locator('.guide-back').click();
  // Still in the room.
  await expect(page.getByRole('button', { name: 'Add medium bot' })).toBeVisible();
  await expect(page.locator('body')).not.toHaveClass(/game-screen/);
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
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
  await expect(page.locator('.intro')).toHaveCount(0);
  // Not again in this visit; in the next one the title page is there, but he isn't.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
  await expect(page.locator('.intro')).toHaveCount(0);
  const later = await page.context().newPage();
  await later.goto(server.url);
  await later.getByRole('button', { name: 'Play', exact: true }).waitFor();
  await later.keyboard.press('x');
  await later.getByRole('button', { name: 'Play solo' }).click();
  await expect(later.getByRole('heading', { name: 'Solo' })).toBeVisible();

  const other = await openPage(browser, { viewport: { width: 390, height: 844 } }, 1, true);
  await other.goto(server.url);
  await other.getByRole('button', { name: 'Play', exact: true }).click();
  await other.getByRole('button', { name: 'I know the rules' }).click();
  await expect(other.getByRole('button', { name: 'Play solo' })).toBeVisible();
  await expect(other.locator('.intro')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the Jester speaks letter by letter (D-102): the bubble keeps its size and is never empty, a click or Space brings the rest', async ({ browser }) => {
  const page = await openPage(browser, {}, 0.4); // slowly, to see him in the middle of a sentence
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: /Start the tutorial/ }).click();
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

test('an invite link leads straight to the room; the Jester offers a newcomer his lessons there, and the seat stays (D-093)', async ({ browser }) => {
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
  test(`how to play is one page at ${w}x${h}: the buttons lead to every chapter and show where you are; a lesson brings you back there (D-093)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await page.goto(server.url);
    await page.getByRole('button', { name: 'How to play' }).click();
    const nav = page.getByRole('navigation', { name: 'Chapters' });
    const here = page.locator('.guide-nav [aria-current]');
    const go = async (name: string) => {
      if (w < 900) await page.locator('.guide-list').click();
      await nav.getByRole('button', { name, exact: true }).click();
    };
    await expect(page.locator('.lesson-list').first().getByRole('button')).toHaveCount(LESSONS.length);
    for (const [name, id] of [['Scoring', 'scoring'], ['Double-edged sword', 'sword'], ['Sealed Fate', 'extreme'], ['Bidding', 'bidding']] as const) {
      await go(name);
      await expect(page.locator(`#rules-${id} h3`)).toBeInViewport();
      await expect(here).toContainText(name);
    }
    // Scrolling by hand moves the mark too.
    await page.locator('#rules-ties').scrollIntoViewIfNeeded();
    await page.evaluate(() => document.getElementById('rules-ties')!.scrollIntoView());
    await expect(here).toContainText('Ties');
    await go('Trump');
    await page.locator('#rules-trump').getByRole('button', { name: 'Try it' }).click();
    await expect(page.getByText('Lesson 3 / 7')).toBeVisible();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Leave the lesson' }).click();
    await expect(here).toContainText('Trump');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  });
}

test('tutorial: "Try it" in the chapters of the additional modes: the sword and Sealed Fate at the table', async ({ browser }) => {
  const page = await openPage(browser, {}, SKIP);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  // One move he doesn't accept in each, and the steps where the learner makes it.
  for (const [mode, wrong] of [['sword', { decline: true }], ['extreme', { magician: true }]] as const) {
    await page.locator(`#rules-${mode}`).getByRole('button', { name: 'Try it' }).first().click();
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

test('setup: only the base game on show; everything else is behind one button and off', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(`${server.url}#free`);
  await expect(page.locator('.base-rules li')).toHaveCount(3);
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

test('themes (D-084): chosen at home, kept after a reload, changed in the middle of a game; its own story bosses; the rules keep the old cast', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } });
  const look = () => page.evaluate(() => document.documentElement.dataset['look'] ?? 'medieval');
  await page.goto(server.url);
  await expect(page.locator('.showcase .pc-name').nth(1)).toHaveText('Wizard');
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('radio', { name: /The Clockwork Court/ }).click();
  await expect(page.getByRole('radio', { name: /The Clockwork Court/ })).toBeChecked();
  await page.getByRole('button', { name: 'Done' }).click();
  const cast = page.locator('.showcase .pc-name');
  await expect(cast).toHaveText(['Locomotive', 'Inventor', 'Tycoon', 'Automaton', 'Cyclist']);
  await expect(page.locator('.hero-line')).toContainText('Inventors always win, Automatons never do');

  await page.reload();
  await expect(cast.nth(1)).toHaveText('Inventor');
  expect(await look()).toBe('clockwork');

  // The rules explain with the old cast and say who is who; back at home nothing has changed.
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.look-note')).toContainText('Inventor');
  await expect(page.locator('#rules-cards .ladder .pc-name').last()).toHaveText('Dragon');
  await page.locator('.guide-back').click();
  await expect(cast.nth(1)).toHaveText('Inventor');

  // Story mode has bosses of its own in the theme, all ten of them.
  const ids = ['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon', 'lich', 'jester'];
  await page.evaluate((all) => {
    localStorage.setItem('jg-bosses', JSON.stringify(Object.fromEntries(all.map((id) => [id, { stars: { medium: 1 }, losses: 0 }]))));
    localStorage.setItem('jg-wizard-seen', '1');
  }, ids);
  await page.goto(`${server.url}/#story`);
  await expect(page.locator('.boss-tile .pc-name')).toHaveText(['Sweep', 'Chemist', 'Diver', 'Pipe Viper', 'Triplets', 'Timekeeper', 'Locomotive', 'Echo', 'Automaton', 'Inventor']);
  await expect(page.locator('.boss-tile-name')).toHaveText(['Smudge', 'Professor Nil', 'Captain Brine', 'Hissandra', 'The Triplets', 'Meridian', 'Number Thirteen', 'Miss Echo', 'The Automaton', 'The Inventor']);
  expect(await look()).toBe('clockwork');

  // In a game: the hand changes with the theme, and the game goes on.
  await page.goto(`${server.url}/#free`);
  await expect(page.locator('.base-rules')).toContainText('Inventors and Automatons');
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  const mine = page.locator('.hand .pc-name').first();
  await expect(mine).toBeVisible();
  const before = await mine.textContent();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('radio', { name: /The Old Kingdom/ }).click();
  await page.getByRole('button', { name: 'Resume game' }).click();
  await expect(mine).not.toHaveText(before!);
  expect(await look()).toBe('medieval');
  await expect(page.locator('.round').first()).toContainText('Round 1');
});

test('the Clockwork Court has a band of its own, which takes over in the middle of the tune (D-123)', async ({ browser }) => {
  const page = await openPage(browser);
  await page.addInitScript(() => localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: false, volume: 0.7, music: true, musicVolume: 0.6 })));
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/sounds/music-')) asked.push(r.url().split('/').at(-1)!); });
  // Playwright's WebKit for Windows is built without Web Audio: no band plays there. (On Linux, in CI, it has it.)
  const sounds = !(browser.browserType().name() === 'webkit' && process.platform === 'win32');
  const band = () => page.evaluate(() => (window as unknown as { __jgAudio(): { track: { file: string } | null } }).__jgAudio().track?.file);
  const hear = async (file: string) => { if (sounds) await expect.poll(band).toBe(file); };
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Theme' }).click();
  await hear('music-loop');
  await page.getByRole('radio', { name: /The Clockwork Court/ }).click();
  await expect(page.getByRole('radio', { name: /The Clockwork Court/ })).toBeChecked();
  await hear('music-loop-clockwork');
  await page.goto(`${server.url}/#daily`);
  await hear('music-game-clockwork');
  // Next time the old band isn't even loaded.
  await page.goto(`${server.url}/#solo`);
  await page.reload();
  asked.length = 0;
  await page.getByRole('heading', { name: 'Solo', exact: true }).click();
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
    const plays = () => page.evaluate(() => (window as unknown as { __jgAudio(): { track: { file: string } | null } }).__jgAudio().track?.file);
    const hear = async (file: string) => { if (sounds) await expect.poll(plays).toBe(file); };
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
    await page.getByRole('button', { name: 'Theme' }).click();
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
    test(`the table keeps its size for a whole round, whatever is asked of you, at ${w}x${h}, ${mode} (D-085)`, async ({ browser }) => {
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

  // The first time: the card flies out, he says his name, and the same greeting is on his page afterwards.
  await grik.click();
  await expect(page.locator('.be')).toBeVisible();
  await expect(page.locator('.be-name')).toHaveText('Grik');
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
