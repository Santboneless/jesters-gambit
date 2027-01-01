// The menus (D-170 to D-172): Settings with the player's own keys, "How to play" with its two doors to everything, the modes
// on the solo page, and setting up a game, where nothing moves whatever is changed. (The keys themselves: apps/web/test/keymap.test.ts.)
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { ACHIEVEMENTS, LESSONS, MODE_LESSONS, TRICK_LESSONS } from '@wizard/game-engine';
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

type Options = { width?: number; height?: number; look?: string; speed?: number; touch?: boolean; calm?: boolean };
async function openPage(browser: Browser, hash = '', { width = 1366, height = 768, look = 'medieval', speed = SKIP, touch = false, calm = true }: Options = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: calm ? 'reduce' : 'no-preference', hasTouch: touch });
  open.push(ctx);
  await ctx.addInitScript((look) => {
    if (sessionStorage.getItem('jg-entered')) return; // a reload keeps what was changed
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
  }, look);
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  await page.goto(`${server.url}/${hash}`);
  return page;
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const tab = (page: Page, name: string) => settings(page).getByRole('tab', { name });
const saved = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
/** A line of the keys. */
const line = (page: Page, action: string) => settings(page).locator(`[data-action="${action}"]`);
async function give(page: Page, action: string, key: string) {
  await line(page, action).click();
  await page.keyboard.press(key);
}
/** A game against bots, up to your bid. */
async function start(page: Page) {
  await button(page, /^Start: you vs/).click();
  await expect(page.locator('.prompt button.bid').first()).toBeEnabled({ timeout: 30_000 });
}

test('achievements and statistics are two pages, each with its own button on the home page', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  await button(page, 'Achievements').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Achievements');
  // In parts, one at a time (D-199); together they are all there.
  const parts = page.locator('.achievements').getByRole('tab');
  let there = 0;
  for (let i = 0; i < await parts.count(); i++) { await parts.nth(i).click(); there += await page.locator('.achievements li[data-id]').count(); }
  expect(there).toBe(ACHIEVEMENTS.length);
  await expect(page.locator('.achievements .have:visible')).toHaveText(`0 of ${ACHIEVEMENTS.length}`);
  await button(page, 'Back').click();
  await button(page, 'Statistics').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Statistics');
  await expect(page.locator('li[data-id]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(button(page, 'Achievements')).toBeVisible();
});

test('Settings: the same size on every page, and what is changed is kept', async ({ browser }) => {
  const page = await openPage(browser, '', { calm: false });
  await button(page, 'Settings').click();
  const box = await settings(page).boundingBox();
  for (const name of ['Sound', 'Look', 'Keys', 'General']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    expect(await settings(page).boundingBox(), name).toEqual(box);
  }
  await settings(page).getByRole('textbox').fill('Mira');
  const calm = () => page.evaluate(() => document.documentElement.classList.contains('calm'));
  expect(await calm()).toBe(false);
  await settings(page).getByRole('radio', { name: 'Less motion' }).click();
  expect(await calm()).toBe(true);
  await tab(page, 'Look').click();
  await settings(page).getByRole('radio', { name: /Clockwork Court/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'clockwork');
  await page.keyboard.press('Escape');
  await expect(settings(page)).toHaveCount(0);
  await expect(button(page, 'Settings')).toBeFocused();
  await expect(page.getByLabel('Your name')).toHaveValue('Mira');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'clockwork');
  expect(await calm()).toBe(true);
  // "As this device says" follows the device again, also while the page is open.
  await button(page, 'Settings').click();
  await settings(page).getByRole('radio', { name: 'As this device says' }).click();
  expect([await calm(), await saved(page, 'jg-motion')]).toEqual([false, null]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(calm).toBe(true); // Firefox and WebKit tell the page a moment later
});

test('Settings during a game: it goes on where it was, and nothing of it is changed', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, '#free');
  await start(page);
  const table = () => page.evaluate(() => [...document.querySelectorAll('.hand .cardbtn, .prompt button.bid, .round, .seat-name')].map((e) => e.getAttribute('aria-label') ?? e.textContent));
  const before = await table();
  await button(page, 'Menu').click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  // Short, as it was: what goes on with the game, and three small ones.
  await expect(menu.locator('.menu-tile')).toHaveText(['How to play', 'Settings', 'Full screen']);
  await menu.getByRole('button', { name: 'Settings' }).click();
  await settings(page).getByRole('radio', { name: 'All animations' }).click();
  await tab(page, 'Look').click();
  await settings(page).getByRole('radio', { name: /Clockwork Court/ }).click();
  await settings(page).getByRole('button', { name: 'Menu' }).click();
  await menu.getByRole('button', { name: 'Resume game' }).click();
  expect((await table()).length).toBe(before.length);
  await expect(page.locator('.round')).toContainText('Round 1');
  await expect(page.locator('.prompt button.bid').first()).toBeEnabled();
});

test('your own keys: at the table, on its buttons, after a reload, and back to the usual ones', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  // WebKit can be done with loading before the page is there: a key would be lost.
  await expect(button(page, 'Settings')).toBeVisible();
  await page.keyboard.press('k');
  await expect(tab(page, 'Keys')).toHaveAttribute('aria-selected', 'true');
  const said = settings(page).getByRole('status');
  // Taken by nobody; taken by somebody: they change places; never to be had.
  await give(page, 'scores', 'x');
  await expect(said).toHaveText('X is now: Scoreboard.');
  await give(page, 'rules', 'c');
  await expect(said).toHaveText('C is now: Rules of this table. Chat or emotes has H instead.');
  await line(page, 'play').click();
  await page.keyboard.press('4');
  await expect(said).toHaveText('The numbers always choose a bid or a card.');
  await page.keyboard.press('e');
  await expect(said).toContainText('E is now: Play it, or go on.');
  await line(page, 'leave').click();
  await page.keyboard.press('Escape');
  await expect(settings(page), 'Esc only leaves the line').toBeVisible();
  await expect(line(page, 'leave').locator('kbd')).toHaveText('Q');
  await give(page, 'left', 'a');
  await give(page, 'right', 'd');
  expect(JSON.parse((await saved(page, 'jg-keys'))!)).toEqual({ scores: 'x', rules: 'c', chat: 'h', play: 'e', left: 'a', right: 'd' });
  await page.keyboard.press('Escape');

  // Typing is still typing.
  await page.getByLabel('Your name').fill('');
  await page.getByLabel('Your name').pressSequentially('dexa');
  await expect(page.getByLabel('Your name')).toHaveValue('dexa');

  await page.goto(`${server.url}/#free`);
  await page.reload();
  await start(page);
  const scores = page.getByRole('button', { name: 'Scoreboard' });
  await expect(scores).toHaveAttribute('title', 'Scoreboard (X)');
  await expect(scores).toHaveAttribute('aria-keyshortcuts', 'X');
  await page.keyboard.press('s');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('x');
  await expect(page.getByRole('dialog', { name: 'Scoreboard' })).toBeVisible();
  await page.keyboard.press('x');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('c');
  await expect(page.locator('.tip-pop')).toContainText('Exactly right');
  await page.keyboard.press('Escape');
  // D goes to the right, E presses what is chosen; the arrows still choose, too.
  await page.keyboard.press('0');
  await expect(page.locator('.bid[data-n="0"]')).toBeFocused();
  await page.keyboard.press('d');
  await expect(page.locator('.bid[data-n="1"]')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.bid[data-n="0"]')).toBeFocused();
  await page.keyboard.press('e');
  await expect(page.locator('.prompt button.bid')).toHaveCount(0);

  // In the Menu each key stands on its button; Esc is the Menu, whatever else was changed.
  await page.keyboard.press('Escape');
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByRole('button', { name: 'New game' }).locator('kbd')).toHaveText('R');
  await menu.getByRole('button', { name: 'Settings' }).click();
  await tab(page, 'Keys').click();
  await give(page, 'again', 'n');
  await button(page, 'Back to the usual keys').click();
  await expect(line(page, 'scores').locator('kbd')).toHaveText('S');
  await expect(button(page, 'Back to the usual keys')).toBeDisabled();
  expect(await saved(page, 'jg-keys')).toBeNull();
  await page.keyboard.press('Escape');
  await expect(scores).toHaveAttribute('title', 'Scoreboard (S)');
  await page.keyboard.press('s');
  await expect(page.getByRole('dialog', { name: 'Scoreboard' })).toBeVisible();
});

// ---- How to play ---------------------------------------------------------------------------------------
const MODES = ['The Jester\'s wheel', 'Half-blind bidding', 'Side bets', 'Absolute chaos', 'Double-edged sword', 'Teams', 'Stacked decks', 'Big table', 'Sealed Fate'];

test('"How to play": first the game, then the modes, then the bosses; everything can be watched and played, and little has to be read', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  await button(page, 'How to play').click();
  const how = page.locator('.how');
  await expect(how.getByRole('heading', { level: 2 })).toHaveText(['The modes', 'Bosses', 'At a glance']);
  await expect(how.locator('.how-tile h3')).toHaveText([...MODES, 'Story mode', 'The Road']);
  // The first thing to press shows the game; every lesson there is can be found; every tile has both doors.
  await expect(how.locator('.how-doors button')).toHaveText(['Watch a round', 'Play the first lesson']);
  const lessons = await how.locator('[data-lesson]').evaluateAll((all) => all.map((b) => (b as HTMLElement).dataset.lesson));
  for (const id of [...LESSONS, ...TRICK_LESSONS].map((l) => l.id)) expect(lessons).toContain(id);
  for (const { mode } of MODE_LESSONS) expect(lessons).toContain(mode);
  for (const tile of await how.locator('.how-tile').all()) await expect(tile.getByRole('button')).toHaveCount(2);
  // Fewer words than one chapter had before.
  const words = await how.evaluate((e) => (e as HTMLElement).innerText.split(/\s+/).length);
  expect(words).toBeLessThan(420);
  // The points and who wins are one click away.
  await button(page, 'At a glance').click();
  await expect(how.locator('.glance')).toBeInViewport({ ratio: 0.95 });
  await expect(how.locator('.glance')).toContainText('The first Sorcerer');
  await expect(how.locator('.glance table')).toContainText('+40');
  await page.keyboard.press('Escape');
  await expect(button(page, 'How to play')).toBeFocused();
});

test('every door of "How to play" leads to its table, and back to the same button', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await openPage(browser);
  await button(page, 'How to play').click();
  for (const name of [...MODES, 'Story mode', 'The Road']) {
    await test.step(name, async () => {
      await button(page, `Watch: ${name}`).click();
      await expect(page.getByRole('dialog', { name: /^Example:/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(button(page, `Watch: ${name}`)).toBeFocused();
      await button(page, `Play: ${name}`).click();
      await expect(page.locator('.coach').first()).toBeVisible();
      await page.keyboard.press(name === 'The Road' ? 'Escape' : 'q');
      await expect(button(page, `Play: ${name}`)).toBeFocused();
      await expect(button(page, `Play: ${name}`)).toBeInViewport();
    });
  }
});

test('the Road is learned with your own hands: something else is refused, and at the end it is done', async ({ browser }) => {
  const page = await openPage(browser);
  await button(page, 'How to play').click();
  await button(page, 'Play: The Road').click();
  const lesson = page.getByRole('dialog', { name: /^Lesson:/ });
  await expect(lesson.locator('.coach-say')).toContainText('Take the War Horn');
  await lesson.locator('.offer:not([data-id="horn"])').first().click();
  await expect(lesson.locator('.coach.no')).toBeVisible();
  await lesson.locator('.offer[data-id="horn"]').click();
  await expect(lesson.locator('.power.press-me')).toHaveAttribute('data-id', 'spyglass');
  await lesson.locator('.power[data-id="spyglass"]').click();
  await page.locator('.modal.ask [data-player="boss"]').click();
  await expect(lesson.locator('.coach-say')).toContainText('say 3');
  await lesson.locator('.bid[data-n="1"]').click();
  await expect(lesson.locator('.coach.no')).toBeVisible();
  await lesson.locator('.bid[data-n="3"]').click();
  for (let i = 0; i < 3; i++) await lesson.locator('.hand .cardbtn.pointed').click();
  await expect(lesson.locator('.show-foot')).toBeVisible({ timeout: 30_000 });
  await lesson.locator('.show-foot').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#how-road .how-done')).toBeVisible();
  expect(await saved(page, 'jg-road')).toBeNull();
});

test('"How to play" from a running game opens at the card for a quick look, and the game goes on', async ({ browser }) => {
  const page = await openPage(browser, '#free', { width: 1366, height: 625 });
  await start(page);
  await button(page, 'Menu').click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.glance')).toBeInViewport({ ratio: 0.8 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.prompt button.bid').first()).toBeEnabled();
});

// ---- the modes, and setting up a game --------------------------------------------------------------------
test('free play: every mode says what it is, and a click leads to the setup with it; Back stands at the top left there and leads here', async ({ browser }) => {
  const page = await openPage(browser, '#solo', { speed: 1, calm: false });
  for (const [name, words] of [['Half-blind bidding', 'Bid without seeing half of your cards.'], ['Side bets', 'in secret'], ['Absolute chaos', 'every hand moves on'], ['Double-edged sword', 'Yours moves twice as far.']] as const) {
    await expect(button(page, name).getByText(words)).toBeVisible();
  }
  await button(page, 'Double-edged sword').click();
  await expect(page).toHaveURL(/#free$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /^Double-edged sword/ })).toBeChecked();
  await expect(button(page, 'Watch an example: Double-edged sword')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Play the lesson: Double-edged sword')).toBeInViewport({ ratio: 1 });
  await button(page, 'Back').click();
  await expect(page).toHaveURL(/#solo$/);
});

for (const [width, height, touch] of [[1366, 768, false], [1366, 625, false], [844, 390, true], [667, 331, true], [390, 844, true], [320, 568, true]] as const) {
  test(`every page at ${width} x ${height}: Back at the top left before its name, also far down, and it covers nothing that is chosen (D-207)`, { tag: height === 625 ? '@quick' : [] }, async ({ browser }) => {
    const page = await openPage(browser, '', { width, height, touch });
    for (const [hash, name] of [['#solo', 'Free play'], ['#free', 'Set up a game'], ['#extreme', 'Sealed Fate'], ['#road', 'The Road'], ['#weekly', 'Weekly challenge'], ['#achievements', 'Achievements'], ['#stats', 'Statistics'], ['how', 'How to play'], ['ranked', 'Ranked play']] as const) {
      await page.goto('about:blank');
      await page.goto(`${server.url}/${hash.startsWith('#') ? hash : ''}`);
      if (!hash.startsWith('#')) await button(page, name).click();
      const [back, title] = [button(page, 'Back'), page.getByRole('heading', { level: 1 })];
      await expect(title, hash).toHaveText(name);
      const where = async () => { const [b, t] = [(await back.boundingBox())!, (await title.boundingBox())!]; return { b, t }; };
      const { b, t } = await where();
      expect(b.x, `${hash}: at the left`).toBeLessThan(width * 0.3);
      expect(b.x + b.width, `${hash}: before the name`).toBeLessThanOrEqual(t.x + 1);
      expect(b.y, `${hash}: at the top`).toBeLessThan(height * 0.25);
      expect(b.height, hash).toBeGreaterThanOrEqual(34);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${hash}: not wider than the window`).toBeLessThanOrEqual(0);
      await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }));
      await expect(back, `${hash}: at the end of the page`).toBeInViewport({ ratio: 0.99 }); // a browser may cut a hundredth of a pixel
      expect((await where()).b.y, hash).toBeLessThan(height * 0.25);
      await back.click();
      await expect(back, hash).toHaveCount(hash === '#free' || hash === '#extreme' ? 1 : 0);
      if (hash === '#free' || hash === '#extreme') await expect(title).toHaveText('Free play');
    }
  });

  test(`the home page at ${width} x ${height}: three squares, nothing over anything${width > height ? ', and everything in sight' : ''} (D-207)`, async ({ browser }) => {
    for (const look of ['medieval', 'clockwork']) {
      const page = await openPage(browser, '', { width, height, touch, look });
      await expect(button(page, 'Create room')).toBeVisible();
      const tops = await page.locator('.choices > section').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(tops).toHaveLength(3);
      if (width > height) {
        expect(new Set(tops).size, 'side by side').toBe(1);
        for (const name of [/^Story mode/, /^Free play/, /^The Road/, /^Daily deal/, /^Weekly challenge/, 'Create room', 'Join', 'Ranked play', 'How to play', 'Settings']) await expect(button(page, name), String(name)).toBeInViewport({ ratio: 0.99 });
      }
      const wrong = await page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('.home button, .home input')].map((e) => [e, e.getBoundingClientRect()] as const);
        const over = all.flatMap(([a, x], i) => all.slice(i + 1).filter(([, y]) => x.right > y.left + 1 && x.left < y.right - 1 && x.bottom > y.top + 1 && x.top < y.bottom - 1).map(([b]) => `${a.textContent} and ${b.textContent}`));
        // No words that stick out of their line.
        const out = all.filter(([e]) => e.scrollWidth > e.clientWidth + 1 && !e.matches('input, :has(.new-tag)')).map(([e]) => `${e.textContent} is cut`);
        return [...over, ...out];
      });
      expect(wrong).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}

test('with a finger the words of the modes stand on the page, and the first tap already leads to the setup', async ({ browser }) => {
  // (Playwright's phones: a screen without a mouse.)
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, ...(browser.browserType().name() === 'firefox' ? {} : { isMobile: true }), reducedMotion: 'reduce' });
  open.push(ctx);
  await ctx.addInitScript(() => { sessionStorage.setItem('jg-entered', '1'); localStorage.setItem('jg-met-jester', '1'); });
  const page = await ctx.newPage();
  await page.goto(`${server.url}/#solo`);
  test.skip(await page.evaluate(() => matchMedia('(hover: hover)').matches), 'this engine always has a mouse');
  const tile = button(page, 'Absolute chaos');
  await tile.scrollIntoViewIfNeeded();
  await expect(tile.getByText('somebody else has to play your cards')).toBeVisible();
  await tile.tap();
  await expect(page.getByRole('checkbox', { name: /^Absolute chaos/ })).toBeChecked();
  expect(await page.evaluate(() => scrollY), 'the new page begins at its top').toBe(0);
});

test('after an example and after a lesson the setup is exactly as it was left', async ({ browser }) => {
  const page = await openPage(browser, '#solo');
  await button(page, 'Teams').click();
  await page.getByLabel('Your name').fill('Ada');
  await page.getByLabel('Opponents').selectOption('5');
  await page.getByRole('radio', { name: /^Hard/ }).check();
  await page.getByRole('radio', { name: /^Short game/ }).check();
  await button(page, /^Additional game modes and options/).click();
  await page.getByRole('checkbox', { name: /^Side bets/ }).check();
  await page.getByLabel('Extra colours').selectOption('Pearl');
  await page.getByLabel('Cards per colour').fill('9');
  await page.getByLabel('Cards per colour').press('Enter');
  const all = () => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.game-setup input, .game-setup select')].map((e) => (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio') ? e.checked : e.value)));
  const before = await all();
  await button(page, 'Watch: Side bets').click();
  await expect(page.getByRole('dialog', { name: /^Example:/ })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await all()).toEqual(before);
  await button(page, 'Play the lesson: Teams').click();
  await expect(page.locator('.coach')).toBeVisible();
  await page.keyboard.press('q');
  await expect(button(page, 'Play the lesson: Teams')).toBeFocused();
  expect(await all()).toEqual(before);
  // From the example on to its lesson, and from there back here as well.
  await button(page, 'Watch an example: Teams').click();
  await button(page, 'Try it yourself').click({ timeout: 60_000 });
  await expect(page.locator('.coach')).toBeVisible();
  await page.keyboard.press('q');
  await expect(page.locator('.game-setup')).toBeVisible();
  expect(await all()).toEqual(before);
});

/** Where every box and everything in it lies, by its place on the page. */
const places = (page: Page) => page.evaluate(() => {
  // Always from the top of the page: the row at the lower edge goes along with it.
  const stood = scrollY;
  scrollTo({ top: 0, behavior: 'instant' });
  const at = (e: Element) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n)).join(' '); };
  const all = [...document.querySelectorAll('.game-setup :is(h1, h2, legend, .opt, .opt-row, .chip, .game-facts > div, .rule-toggle, .rule-toggle input, .rule-text > *, .opt-row > *, .watch, .exp-toggle, .setup-actions > button, .page-head > *, .you-box, .panel, .length-ways)')]
    .map((e) => `${e.className || e.tagName} ${e.closest<HTMLElement>('[data-option]')?.dataset.option ?? e.textContent!.slice(0, 24).replace(/\d+/g, 'n')}: ${at(e)}`);
  scrollTo({ top: stood, behavior: 'instant' });
  return all;
});
/** Changes everything that can be changed, one after the other and one on top of the other, and looks each time whether something has moved. */
async function changeAll(page: Page, who: 'alone' | 'host') {
  const before = await places(page);
  const still = async (what: string) => {
    const now = await places(page);
    // The text of a value may differ, its place may not.
    const moved = now.filter((x, i) => x.split(': ').at(-1) !== before[i]?.split(': ').at(-1)).map((x) => `${x} (was ${before[now.indexOf(x)]})`);
    expect.soft(moved, `after ${what}`).toEqual([]);
    expect(now.length, what).toBe(before.length);
  };
  const settle = () => (who === 'host' ? page.waitForTimeout(120) : Promise.resolve());
  const boxes = page.locator('.game-setup .opt input[type=checkbox]');
  for (let i = 0; i < (await boxes.count()); i++) {
    const box = boxes.nth(i);
    if (!(await box.isEnabled())) continue;
    const name = await box.evaluate((e) => (e.closest('[data-option]') as HTMLElement).dataset.option!);
    await box.click();
    await settle();
    await still(`${name} on or off`);
  }
  for (const list of ['Opponents', 'Extra colours', 'Special cards']) {
    const field = page.getByLabel(list, { exact: true });
    if (!(await field.count()) || !(await field.isEnabled())) continue;
    for (const value of await field.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))) {
      await field.selectOption(value);
      await settle();
      await still(`${list}: ${value}`);
    }
  }
  for (const [name, value] of [['Cards per colour', '5'], ['Rounds', '1'], ['Cards per colour', '30'], ['Rounds', '99'], ['Cards per colour', '6']] as const) {
    const field = page.getByLabel(name, { exact: true });
    await field.fill(value);
    await field.press('Enter');
    await settle();
    await still(`${name}: ${value}`);
  }
  for (const name of [/^Short game/, /^Full game/]) {
    const choice = page.getByRole('radio', { name });
    if (await choice.isEnabled()) await choice.click();
    await settle();
    await still(String(name));
  }
  return still;
}

const WINDOWS = [[1366, 768], [1366, 625], [1920, 1080], [1024, 768], [844, 390], [320, 568]] as const;
for (const [width, height] of WINDOWS) {
  test(`setting up a game at ${width} x ${height}: whatever is changed, no box moves or changes its size`, async ({ browser }) => {
    for (const look of width === 1366 ? ['medieval', 'clockwork'] : ['medieval']) {
      const page = await openPage(browser, '#solo', { width, height, look, touch: width < 1000 });
      await button(page, 'Half-blind bidding').click();
      await button(page, /^Additional game modes and options/).click();
      const still = await changeAll(page, 'alone');
      for (const level of ['Easy', 'Medium', 'Hard']) {
        await page.getByRole('radio', { name: new RegExp(`^${level}`) }).click();
        await still(`bots: ${level}`);
      }
      // What can't be played is said beside "Start", which waits.
      await page.getByRole('checkbox', { name: /^Teams/ }).setChecked(true);
      await page.getByLabel('Opponents').selectOption('4');
      await expect(page.locator('.setup-problem')).toHaveText('Teams need an even number of players, not 5.');
      await expect(button(page, /^Start: you vs/)).toBeDisabled();
      await still('a problem');
      await page.getByLabel('Opponents').selectOption('3');
      await expect(page.locator('.setup-problem')).toHaveText('');
      await expect(button(page, /^Start: you vs/)).toBeEnabled();
    }
  });
}

test('the lobby has the same boxes, and they stay where they are; Sealed Fate changes only what is its own', async ({ browser }) => {
  const page = await openPage(browser, '', { speed: 1 });
  await page.getByLabel('Your name').fill('Ana');
  await button(page, 'Create room').click();
  for (let i = 0; i < 3; i++) await button(page, 'Add medium bot').click();
  await expect(page.locator('.plist li')).toHaveCount(4);
  await button(page, /^Additional game modes and options/).click();
  await changeAll(page, 'host');
  // The other game: the boxes above stay, so that a second click lands where the first one did.
  const upper = () => page.evaluate(() => [...document.querySelectorAll('.game-kind .chip, .length-ways .chip, .game-facts > div')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height].map(Math.round).join(' '); }));
  const before = await upper();
  await page.getByRole('radio', { name: 'Sealed Fate' }).click();
  await expect(page.locator('.game-facts')).toContainText('Crimson');
  expect(await upper()).toEqual(before);
});

test('small phones: the longest name fits in the lobby, with all its marks', async ({ browser }) => {
  for (const width of [320, 360, 375, 390, 414]) {
    const page = await openPage(browser, '', { width, height: 640, touch: true });
    await page.getByLabel('Your name').fill('Maximiliane-Wilhelmi');
    await button(page, 'Create room').click();
    await expect(page.locator('.plist li')).toHaveCount(1);
    expect(await page.evaluate(() => {
      const paper = document.querySelector('.setup')!.getBoundingClientRect();
      return [...document.querySelectorAll('.you-box, .you-box *, .plist *')].filter((e) => e.getBoundingClientRect().right > paper.right + 0.5).map((e) => e.outerHTML.slice(0, 80));
    }), `at ${width}`).toEqual([]);
  }
});

test('small phones: the stars and marks of every road are in its box', async ({ browser }) => {
  for (const look of ['medieval', 'clockwork']) for (const width of [320, 360, 375, 390, 414]) {
    const page = await openPage(browser, '#road', { width, height: 640, look, touch: true });
    await expect(page.locator('.road-pick')).toHaveCount(5);
    expect(await page.locator('.road-pick').evaluateAll((all) => all.flatMap((box) => {
      const edge = box.getBoundingClientRect().right;
      return [...box.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > edge).map((e) => `${box.textContent}: ${e.outerHTML.slice(0, 60)}`);
    })), `${look} at ${width}`).toEqual([]);
  }
});

test('what is on the table: no word is cut off in its box, however wide the window is', async ({ browser }) => {
  const cut = async (page: Page, where: string) => {
    for (const width of [320, 375, 480, 600, 700, 710, 760, 830, 870, 1012, 1100, 1300, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => [...document.querySelectorAll('.game-facts :is(dt, dd)')].filter((e) => {
        const words = document.createRange();
        words.selectNodeContents(e);
        const w = words.getBoundingClientRect(), box = e.parentElement!.getBoundingClientRect();
        return w.right > box.right - 4 || w.bottom > box.bottom;
      }).map((e) => e.textContent)), `${where} at ${width}`).toEqual([]);
    }
  };
  const free = await openPage(browser, '#free');
  await cut(free, 'free play');
  // The longest there are: twelve players, two more colours, thirty cards in each.
  await free.setViewportSize({ width: 1366, height: 900 });
  await button(free, /^Additional game modes and options/).click();
  await free.getByLabel('Opponents').selectOption('11');
  await free.getByLabel('Extra colours').selectOption('Pearl & Onyx');
  await free.getByLabel('Cards per colour').fill('30');
  await free.getByLabel('Cards per colour').press('Enter');
  await expect(free.locator('.game-facts')).toContainText('6, from 1 to 30');
  await cut(free, 'the longest words');
  await cut(await openPage(browser, '#extreme'), 'Sealed Fate');
  const lobby = await openPage(browser, '');
  await lobby.getByLabel('Your name').fill('Ana');
  await button(lobby, 'Create room').click();
  for (let i = 0; i < 2; i++) await button(lobby, 'Add medium bot').click();
  await expect(lobby.locator('.plist li')).toHaveCount(3);
  await cut(lobby, 'the lobby');
});
