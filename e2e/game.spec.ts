// End-to-end: real browsers against the real server and the built web app.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { LESSONS, MODE_LESSONS, answerTo } from '@wizard/game-engine';
import type { LessonMove } from '@wizard/game-engine';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installSpeed, setSpeed } from './speed.ts';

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
 * How fast time runs in games against bots, where the waiting isn't what is tested (speed.ts). SLOW is for tests that
 * look at cards while they lie on the table for a moment.
 */
const FAST = 6;
const SLOW = 3;

/**
 * A page in its own browser profile (like a separate computer), with the game's sound and music off. Unless it is `fresh`,
 * it is past the title page and knows the Jester already (D-093).
 */
async function openPage(browser: Browser, opts: BrowserContextOptions = {}, speed = 1, fresh = false): Promise<Page> {
  const ctx = await browser.newContext(opts);
  open.push(ctx);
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
  await expect(ana.locator('#score-sheet tbody tr')).toHaveCount(1);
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
  await expect(ana.locator('#score-sheet tbody tr')).toHaveCount(1);
  await ana.getByRole('button', { name: 'Resume game' }).click();
  await autoplay(ana, 3);
  await autoplay(ben, 3);
  for (const p of [ana, ben]) await expect(p.getByText('Round 3 / 20')).toBeVisible({ timeout: 40_000 });
  await stopAutoplay(ana);
  await stopAutoplay(ben);
});

test('solo against bots on a phone: round 1, then "Next round"', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 320, height: 700 }, hasTouch: true }, FAST);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Play solo' }).click();
  await page.getByRole('button', { name: 'Set up a game' }).click();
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

test('keyboard only: a solo round played with Tab and Enter (D02)', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(`${server.url}/#free`);
  const focused = () => page.evaluate(() => {
    const e = document.activeElement as HTMLButtonElement | null;
    return e && e !== document.body ? `${e.className}|${e.textContent?.trim()}|${e.disabled}` : '';
  });

  // Tab to the start button and press Enter.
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
    await page.waitForTimeout(300);
  }
  // Round 2: Tab picks another bid, and focus stays where you put it.
  await actionFocused();
  await page.keyboard.press('Tab');
  expect(await focused()).toMatch(/^bid\|1\|false$/);
  await page.waitForTimeout(1500);
  expect(await focused()).toMatch(/^bid\|1\|false$/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.seat').filter({ has: page.locator('.seat-name', { hasText: /^You/ }) }).locator('.seat-stats')).toContainText('bid 1');
});

test('keyboard (D-098): a number chooses and Space plays, R and Q pressed twice restart a battle and leave it', async ({ browser }) => {
  const page = await openPage(browser);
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
  await keys.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Start the story' })).toBeFocused();
  await keys.press('Escape');
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
  await page.goto(`${server.url}/#story`);
  await page.getByRole('button', { name: /^Grik/ }).click();
  await expect(page.locator('.be')).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Fight' }).click();
  await page.locator('.vs').click();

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
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: w < 1000 });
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
    await page.mouse.click(w / 2, h - 8);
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
  const page = await openPage(browser, { viewport: { width: 375, height: 812 }, hasTouch: true }, FAST);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByLabel('Big table', { exact: true }).selectOption('12');
  await page.getByRole('button', { name: /^Start: you vs 11/ }).click();
  await expect(page.getByText('Round 1 / 10')).toBeVisible();

  // Seats are chips with the score as text; the big shields are hidden.
  const seats = page.getByRole('region', { name: 'Scoreboard' }).locator('.seat');
  await expect(seats).toHaveCount(12);
  await expect(seats.first().locator('.seat-score')).toBeVisible();
  await expect(seats.first().locator('.shield-frame')).toBeHidden();

  // Without scrolling, the bid buttons are on screen, and nothing sticks out sideways.
  const bid = page.locator('.prompt button.bid').first();
  await expect(bid).toBeEnabled();
  const box = (await bid.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(812);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('half-blind bidding (EX4): face-down cards, the others\' hidden cards on their seats, reveal after the bids', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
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
  const page = await openPage(browser, {}, FAST);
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
  const page = await openPage(browser, {}, FAST);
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
  await setSpeed(page, FAST);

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
  const page = await openPage(browser, {}, FAST);
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('+ Pearl & Onyx (black)').click();
  await page.getByLabel('Cards per colour').selectOption('8');
  await page.getByLabel('Rounds').selectOption('3');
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

test("the Jester's wheel (EX9): round 1 is plain, round 2 announces a special rule and shows it in the top bar", async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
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
  const page = await openPage(browser, {}, FAST);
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
  await setSpeed(page, FAST);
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
  const page = await openPage(browser, {}, FAST);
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

test('Wizard Extreme (EX1): from the solo setup, predict with seals, play a trick', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Play solo' }).click();
  await page.getByRole('button', { name: 'Set up a game' }).click();
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByRole('button', { name: 'Play Wizard Extreme instead' }).click();
  // Wait for the Extreme setup: the solo setup has an "Opponents" list too.
  await expect(page.getByRole('heading', { name: /^Wizard Extreme/ })).toBeVisible();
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

test('Wizard Extreme online: the host picks the game, adds two bots and plays a trick', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Wizard Extreme (3–5 players)').click();
  await expect(page.getByText('Wizard Extreme needs 3 to 5 players.')).toBeVisible();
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
});

for (const [w, h] of [[1366, 768], [1920, 950], [390, 844]] as const) {
  test(`the game fits one ${w}x${h} screen: top bar, every seat, the prompt and the whole hand, no page scroll`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: w < 700 }, FAST);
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
    // Every seat is on screen (on phones the chip strip scrolls sideways, so only the height counts).
    expect(await inView('.seat')).toHaveLength(5);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // The turn wheel has its place above the prompt: it never lies over a name plate or a played card.
    const covered = await page.evaluate(() => {
      const wheel = document.querySelector('.turn-wheel');
      if (!wheel || getComputedStyle(wheel).visibility === 'hidden') return [];
      const a = wheel.getBoundingClientRect();
      return [...document.querySelectorAll('.arena .seat, .trick figure')].filter((e) => {
        const b = e.getBoundingClientRect();
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
      }).map((e) => e.textContent);
    });
    expect(covered).toEqual([]);
  });
}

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
    const page = await openPage(browser, { viewport: { width: w, height: h } }, SLOW);
    await page.goto(`${server.url}/#free`);
    if (players > 6) {
      await page.getByRole('button', { name: /Additional game modes and options/ }).click();
      await page.getByLabel('Big table', { exact: true }).selectOption(String(players));
    } else {
      await page.getByLabel('Opponents').selectOption(String(players - 1));
    }
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    await autoplay(page, 2);
    // Round 1 is one trick; the finished trick stays on the table for a moment.
    const problems = await page.waitForFunction((n) => {
      const cards = [...document.querySelectorAll<HTMLElement>('.trick-cards:not(.sweep) figure')];
      if (cards.length < n || cards.some((c) => c.getAnimations().some((a) => a.playState === 'running'))) return null;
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
        const rank = cards[i]!.querySelector('.tl, .pc-letter')?.querySelector('b')?.getBoundingClientRect();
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

for (const [w, h] of [[1366, 768], [390, 844], [320, 700]] as const) {
  test(`turn wheel with long names at ${w}x${h}: three names that never overlap and stay inside the wheel (D-054)`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: w, height: h }, hasTouch: w < 700 });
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
        const wheel = document.querySelector('.turn-wheel:not(.out)');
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

test('round summary: an overlay over the table; no turn wheel while it shows (D-053)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } }, FAST);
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

for (const mode of ['free play', 'story', 'Wizard Extreme'] as const) {
  test(`emotes against bots (C01), ${mode}: your eight, the deck, the bots answer, on every screen size`, async ({ browser }) => {
    const page = await openPage(browser, { viewport: { width: 1280, height: 800 } });
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/solo-${mode.replace(' ', '-')}-${name}.png` }); };
    await page.goto(`${server.url}/#${mode === 'free play' ? 'free' : mode === 'story' ? 'story' : 'extreme'}`);
    if (mode === 'story') {
      await page.getByRole('button', { name: /^Grik/ }).click();
      await expect(page.locator('.be')).toHaveCount(0, { timeout: 10_000 });
      await page.getByRole('button', { name: 'Fight' }).click();
      await page.locator('.vs').click();
    } else await page.getByRole('button', { name: /^Start/ }).first().click();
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
      // In Wizard Extreme your first question is the tallest panel there is: it must not cover the bar.
      await button.click({ timeout: 5000 });
      const box = (await panel.boundingBox())!;
      expect(box.x, `${width}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(width);
      expect(box.y + box.height, `${width}`).toBeLessThanOrEqual(height);
      expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight), `${width}: nothing is cut off`).toBeLessThanOrEqual(1);
      await panel.getByLabel('Bots answer').click({ trial: true });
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
  await ben.evaluate(() => localStorage.removeItem('wizard.session'));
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
  const row = await ana.getByRole('table', { name: 'New ratings' }).getByRole('row', { name: /Ana/ }).textContent();

  // Back on the page: the new rating, the last match, and your own row on the ladder. Also after a refresh.
  await ana.getByRole('button', { name: 'Leave', exact: true }).click();
  const mine = ana.locator('.ladder tr.me');
  await expect(mine).toContainText('Ana (you)');
  const rating = (await ana.locator('.rating-now').textContent())!;
  expect(row).toContain(rating);
  await expect(ana.getByRole('img', { name: /Your rating over the last 1 match: from 1200 to/ })).toBeVisible();
  await expect(ana.locator('.ladder tbody tr')).toHaveCount(4);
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
  const log = ana.getByRole('log');
  const say = async (text: string, p = ben) => {
    await p.getByLabel('Message', { exact: true }).fill(text);
    await p.getByLabel('Message', { exact: true }).press('Enter');
    await expect(p.getByRole('log')).toContainText(text);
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
  await expect(ben.getByRole('log').getByRole('img', { name: 'Zzz…' })).toBeVisible();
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
  await expect(ben.getByRole('log')).toContainText('Ana first!');
  await ben.getByLabel('Message', { exact: true }).fill('<img src=x onerror=alert(1)> hi 👋');
  await ben.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(ana.getByRole('log')).toContainText('Ben <img src=x onerror=alert(1)> hi 👋');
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
  await expect(ana.getByRole('log').getByRole('img', { name: 'Haha!' })).toBeVisible();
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
    await expect(ben.getByRole('log').getByText(`spam ${i}`).or(ben.getByText('Slow down a little'))).toBeVisible();
  }
  await expect(ben.getByText('Slow down a little')).toBeVisible();
  await expect(ben.getByLabel('Message', { exact: true })).toHaveValue(/^spam \d$/); // not lost: it is back in the box

  // A refresh keeps the conversation.
  await ana.reload();
  await ana.getByRole('button', { name: /^Chat/ }).click();
  await expect(ana.getByRole('log')).toContainText('nice one, Ben');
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

const COLOUR: Record<string, string> = { H: 'Crimson', S: 'Azure', C: 'Verdant', D: 'Gold', Z: 'Wizard', N: 'Jester', hearts: 'Crimson', spades: 'Azure', clubs: 'Verdant', diamonds: 'Gold', black: 'Onyx' };
/** How the name of a card's button begins, from its id. */
const cardLabel = (id: string) => (/[ZN]/.test(id) ? COLOUR[id[0]!]! : `${COLOUR[id[0]!]} ${id.slice(1)},`);
/** Waits until the Jester says this. Looks more often than toHaveText (which soon looks only once a second): there are dozens of steps. */
async function jesterSays(page: Page, text: string) {
  const flat = (t: string | null) => (t ?? '').replace(/\s+/g, ' ').trim();
  await expect.poll(async () => flat(await page.locator('.coach-say').textContent()), { timeout: 20_000, intervals: [50] }).toBe(flat(text));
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
  } else if ('magician' in m) await page.getByRole('button', { name: 'Be the black magician' }).click();
  else await page.locator('.actionbar').getByRole('button', { name: m.giveBack === 'white' ? 'White seal' : `${COLOUR[m.giveBack]} seal` }).click();
}

test('tutorial: "How to play" teaches the game at the table, says why a move is wrong, and keeps your lobby seat', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await openPage(browser, {}, FAST);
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

test('the Jester speaks word by word (D-099): the bubble keeps its size and is never empty, a click or Space brings the rest', async ({ browser }) => {
  const page = await openPage(browser, {}, 0.4); // slowly, to see him in the middle of a sentence
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: /Start the tutorial/ }).click();
  const say = page.locator('.coach-say');
  const next = page.locator('.coach-next');
  /** How many of his words can be seen, of how many; and the height of the bubble. */
  const now = () => say.evaluate((el) => {
    const words = [...el.querySelectorAll('.said')];
    return { seen: words.filter((w) => Number(getComputedStyle(w).opacity) > 0.5).length, of: words.length, height: (el as HTMLElement).offsetHeight };
  });
  await expect(say).toContainText('Welcome to my table!');
  const first = await now();
  expect(first.seen).toBeLessThan(first.of / 2);
  await expect.poll(async () => (await now()).seen).toBeGreaterThan(first.seen);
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
    for (const [name, id] of [['Scoring', 'scoring'], ['Double-edged sword', 'sword'], ['Wizard Extreme', 'extreme'], ['Bidding', 'bidding']] as const) {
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

test('tutorial: "Try it" in the chapters of the additional modes: the sword and Wizard Extreme at the table', async ({ browser }) => {
  const page = await openPage(browser, {}, FAST);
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
    expect(sizes.size).toBe(1);
    if (mode === 'sword') await expect(page.locator('.table.game')).toHaveCount(0); // back in the rules
  }
  // Wizard Extreme has a second lesson, and the Menu leads out of it.
  await jesterSays(page, (MODE_LESSONS.filter((l) => l.mode === 'extreme')[1]!.steps[0] as { say: string }).say);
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
    await expect(page.locator('.trump-spot.landed')).toBeVisible({ timeout: 6_000 });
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
        const won = document.querySelector('.trick figure.won .cardwrap')?.getBoundingClientRect();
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

for (const [w, h] of [[1366, 768], [390, 844]] as const) {
  test(`the table keeps its size for a whole round, whatever is asked of you, at ${w}x${h} (D-085)`, async ({ browser }) => {
    test.setTimeout(150_000);
    for (const mode of ['plain', 'special', 'boss']) {
      const page = await openPage(browser, { viewport: { width: w, height: h } }, SLOW);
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
      await page.context().close();
    }
  });
}

test('choosing a boss: it makes its entrance, once in full; any key skips it, and nothing moves with reduced motion (D-086)', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 1366, height: 768 } });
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
  await fight.click();
  await expect(page.locator('.vs-name')).toHaveText(['You', 'Grik']);
  await page.waitForTimeout(300);
  await page.locator('.vs').click();
  await expect(page.locator('.vs')).toHaveCount(0, { timeout: 500 });
  await expect(page.getByRole('meter', { name: 'Life: Grik' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await page.getByRole('button', { name: 'Restart battle' }).click();
  await page.waitForTimeout(200);
  await expect(page.locator('.vs')).toHaveCount(0);

  // The second time: the short one. Enter skips it and doesn't press the button below.
  await page.reload();
  await grik.click();
  await expect(page.locator('.be-words.short')).toBeVisible();
  await page.waitForTimeout(250);
  await page.keyboard.press('Enter');
  await expect(page.locator('.be')).toHaveCount(0, { timeout: 500 });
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
