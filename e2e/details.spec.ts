// Small things that a player notices (D-132, found by TEST-12): words that can be read, messages where you look, arrows that
// go where they point, and menus that fill a large screen.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, stopAt } from './speed.ts';
import { skipTale } from './told.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const LOOKS = ['medieval', 'clockwork'] as const;
type Size = readonly [number, number];
type Known = { look?: (typeof LOOKS)[number]; speed?: number; store?: Record<string, string>; sound?: boolean };
async function openPage(browser: Browser, [width, height]: Size, { look = 'medieval', speed = SKIP, store = {}, sound = false }: Known = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await skipTale(ctx);
  open.push(ctx);
  await ctx.addInitScript(([look, store, sound]) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: !sound, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
  }, [look, store, sound] as const);
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  return page;
}
/** SHOTS=<folder> keeps a picture of everything that is measured here. */
const shot = async (page: Page, name: string) => {
  if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/${name}.png` });
};

/**
 * The contrast of these words with what is really behind them (WCAG: 4.5 is enough for any size): a picture is taken without the
 * words and its average colour counts. The styles alone don't say it, because the room behind the table is a drawing of its own.
 */
async function contrast(page: Page, selector: string): Promise<{ text: string; ratio: number }[]> {
  const all = [];
  for (const el of await page.locator(selector).filter({ visible: true }).all()) {
    const [text, colour] = await el.evaluate((e: HTMLElement) => {
      const c = getComputedStyle(e).color;
      e.style.setProperty('transition', 'none', 'important');
      e.style.setProperty('color', 'transparent', 'important');
      return [e.textContent?.trim() ?? '', c];
    });
    const ground = (await el.screenshot()).toString('base64');
    const ratio = await el.evaluate(async (e: HTMLElement, [colour, png]) => {
      e.style.removeProperty('color');
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
      c.drawImage(img, 0, 0);
      const px = c.getImageData(0, 0, img.width, img.height).data;
      const mean = [0, 1, 2].map((k) => { let sum = 0; for (let i = k; i < px.length; i += 4) sum += px[i]!; return sum / (px.length / 4); });
      const light = (rgb: number[]) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
      const [a, b] = [light(colour!.match(/[\d.]+/g)!.slice(0, 3).map(Number)), light(mean)];
      return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10;
    }, [colour, ground]);
    all.push({ text, ratio });
  }
  return all;
}
const allReadable = async (page: Page, selector: string, where: string) => {
  const all = await contrast(page, selector);
  expect(all.length, `${where}: ${selector} is there`).toBeGreaterThan(0);
  expect(all.filter((x) => x.ratio < 4.5), `${where}: hard to read`).toEqual([]);
};

const freeGame = async (page: Page, modes: readonly string[] = [], opponents = 3) => {
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByLabel('Opponents').selectOption(String(opponents));
  for (const m of modes) await page.getByText(m, { exact: true }).click();
};
const startGame = async (page: Page) => {
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.round')).toContainText('Round 1');
};
/** Plays any allowed move until this is on the page. */
const playUntil = (page: Page, selector: string) => page.waitForFunction((selector) => {
  if (document.querySelector(selector)) return true;
  const on = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
  (on('.coin-calls button') ?? on('.next-round-btn') ?? on('.prompt button.bid') ?? on('.hand .cardbtn.legal') ?? on('.prompt .suit-btn'))?.click();
  return false;
}, selector, { polling: 40, timeout: 100_000 });
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test('teams: names and scores can be read, in both themes', async ({ browser }) => {
  for (const look of LOOKS) for (const size of [[1366, 768], [390, 844]] as const) {
    const page = await openPage(browser, size, { look });
    await freeGame(page, ['Teams']);
    await startGame(page);
    await shot(page, `teams-${look}-${size[0]}`);
    await allReadable(page, '.team-strip :is(.team-members, b, .team-badge)', `${look} ${size}`);
  }
});

test('the end of a battle: the boss speaks, but not over "Victory!" or "Defeated"', async ({ browser }) => {
  test.setTimeout(240_000); // four whole battles
  for (const [look, size] of [['medieval', [844, 390]], ['clockwork', [320, 568]], ['medieval', [390, 844]], ['clockwork', [1366, 768]]] as const) {
    const page = await openPage(browser, size, { look });
    await page.goto(`${server.url}/#story`);
    await page.locator('.boss-tile').first().click();
    await expect(page.locator('.be')).toHaveCount(0, { timeout: 10_000 });
    await page.getByRole('button', { name: 'Fight' }).click();
    // His last words come a moment after the sign. The page itself looks whenever something changes: at the speed of the tests they can be gone before a call from here arrives.
    await page.evaluate(() => {
      const w = window as unknown as { covered: boolean[] };
      w.covered = [];
      new MutationObserver(() => {
        const [say, sign] = ['.battle-say', '.table:not(:has(.next-round-btn)) .overlay-panel h2.ribbon'].map((s) => document.querySelector(s)?.getBoundingClientRect());
        if (say && sign) w.covered.push(say.left < sign.right && say.right > sign.left && say.top < sign.bottom && say.bottom > sign.top);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await stopAt(page, '.table:not(:has(.next-round-btn)) .overlay-panel h2.ribbon', 1);
    await playUntil(page, '.table:not(:has(.next-round-btn)) .overlay-panel h2.ribbon');
    const covered = () => page.evaluate(() => (window as unknown as { covered: boolean[] }).covered);
    await expect.poll(async () => (await covered()).length, { message: `${look} ${size}: he says something` }).toBeGreaterThan(0);
    await shot(page, `battle-over-${look}-${size[0]}`);
    expect.soft(new Set(await covered()), `${look} ${size}`).toEqual(new Set([false]));
    await expect(page.locator('.battle-say')).toHaveCount(0);
    await page.context().close();
  }
});

test('a wrong room code: the message stands under the field, in sight', { tag: '@quick' }, async ({ browser }) => {
  for (const size of [[1366, 768], [1366, 650], [390, 844], [844, 390], [320, 568]] as const) {
    const page = await openPage(browser, size, { speed: 1 });
    await page.goto(server.url);
    await page.getByPlaceholder('e.g. Sam').fill('Ana');
    await page.getByPlaceholder('ABCD').fill('ZZZZ');
    const join = page.getByRole('button', { name: 'Join', exact: true });
    await join.click();
    const message = page.getByText(/no room with that code/i);
    await expect(message).toBeInViewport({ ratio: 0.98 }); // WebKit scrolls to whole pixels: a tenth of one can be missing
    await shot(page, `no-room-${size[0]}x${size[1]}`);
    await expect(message).toHaveText(/^No room/);
    const [a, b] = [(await join.boundingBox())!, (await message.boundingBox())!];
    expect(b.y - a.y - a.height, `${size}: right below the button`).toBeLessThan(40);
  }
});

test('the lobby: "I\'m ready" can be read, and the host is told when it is up to them', { tag: '@quick' }, async ({ browser }) => {
  for (const look of LOOKS) {
    const page = await openPage(browser, [1366, 768], { look, speed: 1 });
    await page.goto(server.url);
    await page.getByPlaceholder('e.g. Sam').fill('Ana');
    await page.getByRole('button', { name: 'Create room' }).click();
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Add medium bot' }).click();
    const actions = page.locator('.setup-actions');
    await expect(actions).toContainText(/Press .I.m ready/);
    await expect(actions).not.toContainText('Ana');
    await page.locator('.ready-btn').click();
    await expect(page.locator('.ready-btn')).toHaveClass(/on/);
    await page.mouse.move(0, 0);
    await shot(page, `ready-${look}`);
    await allReadable(page, '.ready-btn', look);
    await page.locator('.ready-btn').hover();
    await allReadable(page, '.ready-btn', `${look}, with the mouse on it`);
  }
});

test('the look, in Settings: it opens at its top, and the arrows go to the other theme first', async ({ browser }) => {
  for (const size of [[844, 390], [320, 568], [1366, 768], [2560, 1440]] as const) for (const look of LOOKS) {
    const page = await openPage(browser, size, { look });
    await page.goto(server.url);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('tab', { name: 'Look' }).click();
    await expect(dialog.locator('.look .cardwrap')).toHaveCount(6);
    await shot(page, `theme-${look}-${size[0]}`);
    await expect(dialog.getByRole('heading', { name: 'Theme' })).toBeInViewport({ ratio: 1 });
    expect(await dialog.locator('.prefs-page').evaluate((e) => e.scrollTop), `${look} ${size}`).toBe(0);
    await expect(dialog.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 });
    if (size[0] < 1000) continue;
    await page.keyboard.press('ArrowRight'); // from the name of the page to the themes
    if (!await dialog.locator('.look:not(.on)').evaluate((e) => e === document.activeElement)) await page.keyboard.press(look === 'medieval' ? 'ArrowRight' : 'ArrowLeft');
    await expect(dialog.locator('.look:not(.on)')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    // Down from the themes come the card backs (D-133); "Done" is in sight all the time.
    await expect(dialog.locator('.cover:focus')).toBeInViewport({ ratio: 1 });
  }
});

test('a player called "You" wins, they don\'t "wins"', async ({ browser }) => {
  const page = await openPage(browser, [1366, 768]);
  for (let tries = 0; ; tries++) {
    expect(tries, 'not one game won').toBeLessThan(25);
    await page.goto('about:blank');
    await freeGame(page, [], 2);
    await page.getByRole('textbox', { name: /^Rounds/ }).fill('1');
    await page.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
    await startGame(page);
    await playUntil(page, '.overlay-panel h2.ribbon');
    const words = `${await page.locator('.overlay-panel').innerText()}`;
    expect(words).not.toMatch(/\bYou wins/i);
    if (/\bYou win\b/i.test(words)) return;
  }
});

test('side bets: the bids say what they are waiting for', async ({ browser }) => {
  for (const size of [[1366, 768], [390, 844], [844, 390], [320, 568]] as const) {
    const page = await openPage(browser, size);
    await freeGame(page, ['Side bets']);
    await startGame(page);
    await expect(page.locator('.side-bet')).toBeVisible();
    const bids = page.locator('.prompt button.bid:not(.forbidden)');
    await expect(bids.first()).toBeEnabled();
    const why = page.getByText('Your side bet needs a number');
    await expect(why).toHaveCount(0);
    const before = await box(page, '.actionbar');
    await page.locator('.side-bet .sb-btn').nth(1).click();
    await expect(bids.first()).toBeDisabled();
    await shot(page, `side-bet-${size[0]}`);
    await expect(why).toBeInViewport({ ratio: 1 });
    await page.locator('.side-bet .sb-btn.num').first().click();
    await expect(why).toHaveCount(0);
    await expect(bids.first()).toBeEnabled();
    expect(before.y).toBeGreaterThanOrEqual(0);
  }
});

test('a large screen: the menus grow, and Rules and Menu keep their place with teams', async ({ browser }) => {
  for (const look of LOOKS) {
    const page = await openPage(browser, [2560, 1440], { look });
    for (const [where, name] of [['', 'home'], ['#solo', 'solo'], ['#free', 'free'], ['#story', 'story'], ['#stats', 'stats'], ['#achievements', 'achievements']] as const) {
      await page.goto('about:blank');
      await page.goto(`${server.url}/${where}`);
      await expect(page.locator('.screen button').first()).toBeVisible();
      await shot(page, `large-${name}-${look}`);
      const paper = await box(page, '.parchment');
      expect(paper.width, `${name}: the page`).toBeGreaterThan(1300);
      expect(Math.abs(paper.x + paper.width / 2 - 1280), `${name}: in the middle`).toBeLessThan(12);
      const tower = await box(page, '.tower-left');
      expect(tower.y + tower.height, `${name}: the tower stands on the ground`).toBeGreaterThanOrEqual(1439);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
  }
  for (const size of [[1366, 768], [2560, 1440]] as const) {
    const page = await openPage(browser, size);
    await freeGame(page, ['Teams', 'Side bets']);
    await startGame(page);
    await expect(page.locator('.side-bet')).toBeVisible();
    await shot(page, `table-${size[0]}`);
    const [cup, menu] = [await box(page, '.bar-tools'), await box(page, '.menu-btn')];
    expect(Math.abs(cup.y + cup.height / 2 - menu.y - menu.height / 2), `${size}: in one line`).toBeLessThan(6);
    expect(menu.x).toBeGreaterThan(cup.x);
    if (size[0] < 2000) continue;
    for (const small of ['.team-score b', '.side-bet .sb-btn']) {
      expect(await page.locator(small).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize)), small).toBeGreaterThan(22);
    }
  }
});

test('320 px: nothing is wider than its place on the home page, in the story and in "How to play"', async ({ browser }) => {
  /** What sticks out of the box it belongs to, sideways. */
  const sticksOut = (page: Page, inner: string, outer: string) => page.locator(inner).evaluateAll((els, outer) => els.flatMap((e) => {
    const range = document.createRange();
    range.selectNodeContents(e);
    const [a, b] = [e.matches('button') ? range.getBoundingClientRect() : e.getBoundingClientRect(), e.closest(outer)!.getBoundingClientRect()];
    return a.left < b.left || a.right > b.right ? [`${e.className || e.tagName} "${e.textContent?.slice(0, 20)}": ${Math.round(a.left)} to ${Math.round(a.right)} in ${Math.round(b.left)} to ${Math.round(b.right)}`] : [];
  }), outer);
  const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const look of LOOKS) {
    const page = await openPage(browser, [320, 568], { look });
    await page.goto(server.url);
    await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
    await shot(page, `narrow-home-${look}`);
    const [paper, panel] = [await box(page, '.screen'), await box(page, '.panel.choice')];
    expect.soft(Math.abs(panel.x + panel.width / 2 - paper.x - paper.width / 2), 'home is in the middle').toBeLessThan(2);
    expect.soft(await sticksOut(page, '.home :is(.showcase, .panel, .home-foot)', '.screen'), 'home').toEqual([]);
    await page.goto(`${server.url}/#story`);
    await expect(page.locator('button.level').first()).toBeVisible();
    await shot(page, `narrow-story-${look}`);
    expect.soft(await sticksOut(page, 'button.level', 'button'), 'story').toEqual([]);
    expect.soft(await page.locator('button.level').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)), 'story').toEqual([]);
    await page.goto(server.url);
    await page.getByRole('button', { name: 'How to play' }).click();
    await expect(page.locator('#how-glance table')).toBeAttached();
    expect.soft(await sticksOut(page, '.how :is(.how-steps li, .how-tile, .glance > div, .glance table)', '.how'), 'the page').toEqual([]);
    expect.soft(await sticksOut(page, '.how button', 'button'), 'its buttons').toEqual([]);
    expect.soft(await sticksOut(page, '.how-tile button', '.how-tile'), 'its tiles').toEqual([]);
    await page.locator('#how-glance table').scrollIntoViewIfNeeded();
    await shot(page, `narrow-glance-${look}`);
    expect.soft(await wide(page)).toBe(0);
  }
});

test('the keyboard goes on where it was after "How to play", and an arrow to the right never goes up', async ({ browser }) => {
  const page = await openPage(browser, [1366, 768]);
  await page.goto(server.url);
  const guide = page.getByRole('button', { name: 'How to play' });
  await guide.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.how')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Achievements' })).toBeFocused();
  // The story with only the first boss open: nothing lies to the right of it.
  await page.goto(`${server.url}/#story`);
  const first = page.locator('.boss-tile').first();
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('button.level:focus')).toHaveCount(1);
});

test('"Tap anywhere for sound" only for players who want sound', async ({ browser }) => {
  for (const sound of [true, false]) {
    const page = await openPage(browser, [390, 844], { sound });
    await page.goto(server.url);
    await expect(page.locator('.sound-btn')).toBeVisible();
    await expect(page.locator('.sound-hint')).toHaveCount(sound ? 1 : 0);
  }
});

test('a finger finds the volume, the tick boxes and "remove" beside a bot', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: test.info().project.name === 'chromium', reducedMotion: 'reduce' });
  await skipTale(ctx);
  open.push(ctx);
  await ctx.addInitScript(() => { sessionStorage.setItem('jg-entered', '1'); localStorage.setItem('jg-met-jester', '1'); });
  const page = await ctx.newPage();
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).tap();
  await page.getByRole('button', { name: 'Add medium bot' }).tap();
  const small = (selector: string) => page.locator(selector).evaluateAll((els) => els.map((e) => (e.closest('label') ?? e).getBoundingClientRect()).filter((r) => r.height < 40 || r.width < 40).map((r) => `${r.width}x${r.height}`));
  await expect(page.locator('.remove-bot')).toBeVisible();
  expect.soft(await small('.remove-bot')).toEqual([]);
  await page.getByRole('button', { name: 'Sound and music settings' }).tap();
  await expect(page.locator('.sound-panel')).toBeVisible();
  expect.soft(await small('.sound-panel input')).toEqual([]);
  await shot(page, 'finger');
});
