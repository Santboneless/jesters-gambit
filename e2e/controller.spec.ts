// Playing with a controller alone (D-117). The controllers here are made up: `navigator.getGamepads` answers with what
// the test presses, as a browser does for a real one. No real controller was involved.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContextOptions, BrowserContext, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installSpeed, setSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const FAST = 6;
const BUTTON = { bottom: 0, right: 1, left: 2, top: 3, l: 4, r: 5, select: 8, start: 9, up: 12, down: 13, dleft: 14, dright: 15 } as const;
type Name = keyof typeof BUTTON;
type Fake = { asked: number; front: boolean; plug(i: number): void; unplug(i: number): void; set(i: number, button: number, on: boolean): void; axis(i: number, axis: number, to: number): void };

/** Without animations: none of this is about them. `fast`: can be sped up while the others play (not while
 * buttons are pressed: in fast time a short press is a long one). `fresh`: starts at the title page. */
async function openPage(browser: Browser, opts: BrowserContextOptions = {}, fast = false, fresh = false): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript((known) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    if (known) sessionStorage.setItem('jg-entered', '1');
    const pads: (Gamepad | null)[] = [null, null, null, null];
    type Made = { buttons: { pressed: boolean; value: number }[]; axes: number[] };
    const at = (i: number) => pads[i] as unknown as Made;
    const tell = (type: string, gamepad: Gamepad) => window.dispatchEvent(Object.assign(new Event(type), { gamepad }));
    const all: Fake = {
      asked: 0,
      front: true,
      plug(i) {
        pads[i] = { index: i, id: 'made up', connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) } as unknown as Gamepad;
        tell('gamepadconnected', pads[i]!);
      },
      unplug(i) {
        const was = pads[i]!;
        pads[i] = null;
        tell('gamepaddisconnected', was);
      },
      set(i, button, on) { Object.assign(at(i).buttons[button]!, { pressed: on, value: on ? 1 : 0 }); },
      axis(i, axis, to) { at(i).axes[axis] = to; },
    };
    navigator.getGamepads = () => { all.asked++; return pads; };
    document.hasFocus = () => all.front;
    (window as unknown as { __pads: Fake }).__pads = all;
  }, !fresh);
  const page = await ctx.newPage();
  if (fast) await installSpeed(page, 1);
  return page;
}

/** Until the page has looked at the controllers twice. */
const looked = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
const plug = (page: Page, pad = 0) => page.evaluate((i) => (window as unknown as { __pads: Fake }).__pads.plug(i), pad);
const unplug = (page: Page, pad = 0) => page.evaluate((i) => (window as unknown as { __pads: Fake }).__pads.unplug(i), pad);
async function set(page: Page, name: Name, on: boolean, pad = 0) {
  await page.evaluate(([i, b, o]) => (window as unknown as { __pads: Fake }).__pads.set(i, b, o), [pad, BUTTON[name], on] as const);
  await looked(page);
}
async function axis(page: Page, n: number, to: number, pad = 0) {
  await page.evaluate(([i, a, v]) => (window as unknown as { __pads: Fake }).__pads.axis(i, a, v), [pad, n, to] as const);
  await looked(page);
}
async function press(page: Page, name: Name, pad = 0) {
  await set(page, name, true, pad);
  await set(page, name, false, pad);
}
/** Plugged in, and the first press, which only wakes it up. */
async function wake(page: Page) {
  await plug(page);
  await looked(page);
  await press(page, 'bottom');
}
const hints = (page: Page) => page.locator('.pad-hints');

test('controller alone: from the title page through the setup, a bid and a card to the next round and the Menu', async ({ browser }) => {
  const page = await openPage(browser, {}, true, true);
  await page.goto(server.url);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(hints(page)).toHaveCount(0);
  await plug(page);
  await looked(page);
  await expect(hints(page)).toHaveCount(0); // plugged in isn't used
  await press(page, 'bottom');

  // The home page shows where you are by itself. Back does nothing there and isn't offered.
  const solo = page.getByRole('button', { name: /^Free play/ });
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeFocused();
  await press(page, 'down');
  await expect(solo).toBeFocused();
  await expect(hints(page)).toContainText('OK');
  await expect(hints(page).getByText('Back')).toBeHidden();
  expect(await solo.evaluate((b) => getComputedStyle(b).outlineWidth)).toBe('5px');
  await press(page, 'bottom');
  await expect(page.getByRole('button', { name: 'Set up a game' })).toBeFocused();
  await expect(hints(page).getByText('Back')).toBeVisible();
  await press(page, 'right');
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeFocused();
  await press(page, 'down');
  await press(page, 'bottom');
  await axis(page, 0, 0.9); // the stick does the same as the D-pad
  await axis(page, 0, 0);
  await expect(page.getByRole('button', { name: 'Play Sealed Fate' })).toBeFocused();
  await press(page, 'dleft');
  await expect(page.getByRole('button', { name: 'Set up a game' })).toBeFocused();
  await press(page, 'bottom');

  // The setup: a list changes with left and right, a field to type in holds nobody, a circle is ticked.
  const start = page.getByRole('button', { name: /^Start: you vs/ });
  await expect(start).toBeFocused();
  // (The list stands beside the name now, not below it: up goes to the name, and right from there to the list, D-172.)
  const bots = page.getByLabel('Opponents');
  const name = page.getByLabel('Your name');
  for (let i = 0; i < 12 && !(await name.evaluate((e) => e === document.activeElement)); i++) await press(page, 'up');
  await expect(name).toBeFocused();
  await press(page, 'dright'); // out of the field, not through its letters
  await expect(bots).toBeFocused();
  await press(page, 'dleft');
  await expect(bots).toHaveValue('2');
  // Above everything stands the way back (D-207), and down leads from there into the page again.
  await press(page, 'up');
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  await press(page, 'down');
  await expect(name).toBeFocused();
  await press(page, 'down');
  await press(page, 'bottom');
  await expect(page.getByRole('radio').first()).toBeChecked();
  for (let i = 0; i < 15 && !(await start.evaluate((e) => e === document.activeElement)); i++) await press(page, 'down');
  await expect(start).toBeFocused();
  await expect(start).toContainText('2 easy bots');
  await press(page, 'bottom');
  await setSpeed(page, FAST);

  // The bid: the frame comes by itself when it is your turn, and only the button plays it.
  await expect(page.locator('.round')).toHaveText(/Round 1/);
  const bid = page.locator('button.bid');
  await expect(bid.first()).toBeFocused({ timeout: 30_000 });
  await setSpeed(page, 1);
  await expect(hints(page).getByText('Menu')).toBeVisible();
  await press(page, 'dright');
  await expect(bid.nth(1)).toBeFocused();
  await expect(page.locator('.seat.me .seat-stats')).toContainText('bidding');
  await press(page, 'bottom');
  await expect(page.locator('.seat.me .seat-stats')).not.toContainText('bidding');
  await setSpeed(page, FAST);

  // The card.
  const card = page.locator('.hand .cardbtn.legal');
  await expect(card.first()).toBeFocused({ timeout: 30_000 });
  await press(page, 'bottom');
  await expect(page.locator('.hand .cardbtn')).toHaveCount(0);
  const next = page.getByRole('button', { name: /^Next round/ });
  await expect(next).toBeFocused({ timeout: 30_000 });
  await press(page, 'bottom');
  await expect(page.locator('.round')).toHaveText(/Round 2/);
  await setSpeed(page, 1);

  // The buttons with a meaning of their own.
  const dialog = page.getByRole('dialog');
  await press(page, 'right'); // nothing to go back from
  await expect(dialog).toHaveCount(0);
  await press(page, 'top');
  await expect(dialog.getByRole('heading', { name: 'Scoreboard' })).toBeVisible();
  await press(page, 'right');
  await expect(dialog).toHaveCount(0);
  await press(page, 'left');
  await expect(page.locator('.tip-pop')).toBeVisible();
  await press(page, 'right');
  await expect(page.locator('.tip-pop')).toHaveCount(0);
  await press(page, 'select');
  await expect(dialog.getByRole('tab', { name: 'Controller' })).toHaveAttribute('aria-selected', 'true'); // a page of Settings (D-170)
  await press(page, 'start');
  await expect(dialog).toHaveCount(0);

  // The Menu, and out of the game: it asks first.
  await press(page, 'start');
  await expect(dialog.getByRole('button', { name: /Resume game/ })).toBeFocused();
  await press(page, 'start');
  await expect(dialog).toHaveCount(0);
  await press(page, 'start');
  await press(page, 'down');
  await press(page, 'down');
  await expect(dialog.getByRole('button', { name: /Main menu/ })).toBeFocused();
  await press(page, 'bottom');
  await expect(dialog).toContainText('Leave to the main menu?');
  await press(page, 'dright');
  await press(page, 'bottom');
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeFocused();
});

test('controller: hints and the frame only while it is used; without one nobody is asked', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(`${server.url}/#free`);
  await expect(page.getByRole('button', { name: /^Start: you vs/ })).toBeVisible();
  const asked = () => page.evaluate(() => (window as unknown as { __pads: Fake }).__pads.asked);
  // At the start the page looks once if there is one already.
  await expect.poll(asked).toBeGreaterThan(0);
  const before = await asked();
  for (let i = 0; i < 5; i++) await looked(page);
  expect(await asked()).toBe(before);

  await wake(page);
  await expect(hints(page)).toBeVisible();
  await page.mouse.move(300, 300);
  await page.mouse.move(320, 310);
  await expect(hints(page)).toHaveCount(0);
  await press(page, 'down');
  await expect(hints(page)).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(hints(page)).toHaveCount(0);

  // Unplugged: it is left alone again. Another one, on another place, can go on.
  await press(page, 'down');
  await set(page, 'down', true); // pulled out while a button is held
  await unplug(page);
  await looked(page);
  const after = await asked();
  for (let i = 0; i < 5; i++) await looked(page);
  expect(await asked()).toBe(after);
  await plug(page, 2);
  await looked(page);
  await press(page, 'right', 2);
  await expect(page.getByRole('button', { name: 'Set up a game' })).toBeVisible();
  // Two at once: both may.
  await plug(page, 0);
  await looked(page);
  await press(page, 'bottom', 0);
  await expect(page.getByRole('heading', { name: 'Set up a game' })).toBeVisible();
  await press(page, 'right', 2);
  await expect(page.getByRole('button', { name: 'Set up a game' })).toBeFocused();
});

test('controller: a held button does nothing on the next screen, and nothing happens in the background', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(server.url);
  await wake(page);
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeFocused();
  await press(page, 'down');
  await set(page, 'bottom', true);
  const story = page.getByRole('button', { name: 'Set up a game' });
  await expect(story).toBeFocused();
  await page.waitForTimeout(900);
  await expect(story).toBeFocused();
  await set(page, 'bottom', false);

  // A direction goes on while it is held, but not on a screen that comes up meanwhile.
  await press(page, 'right');
  await page.evaluate(() => { location.hash = 'free'; });
  await expect(page.getByRole('button', { name: /^Start: you vs/ })).toBeFocused();
  await set(page, 'up', true);
  await page.evaluate(() => { location.hash = 'solo'; });
  await expect(story).toBeFocused();
  await page.waitForTimeout(900);
  await expect(story).toBeFocused();
  await set(page, 'up', false);

  // Another window lies in front. What is still held when you come back doesn't count either.
  const front = (on: boolean) => page.evaluate((o) => { (window as unknown as { __pads: Fake }).__pads.front = o; }, on);
  await front(false);
  await press(page, 'bottom');
  await press(page, 'right');
  await set(page, 'bottom', true);
  await front(true);
  await looked(page);
  await expect(story).toBeVisible();
  await expect(page).toHaveURL(/#solo$/);
  await set(page, 'bottom', false);
  await press(page, 'right');
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeFocused();
});

test('controller: who plays the music in the Clockwork Court (D-125)', async ({ browser }) => {
  const page = await openPage(browser);
  await page.addInitScript(() => localStorage.setItem('jg-look', 'clockwork'));
  await page.goto(server.url);
  await wake(page);
  const speaker = page.getByRole('button', { name: 'Sound and music settings' });
  for (let i = 0; i < 40 && !(await speaker.evaluate((e) => e === document.activeElement)); i++) await press(page, 'r');
  await press(page, 'bottom');
  await press(page, 'down');
  for (const name of ['Music', 'Effects', 'Signals', 'Steam machine', 'Airship band']) {
    await press(page, 'down');
    await expect(page.getByLabel(name, { exact: true })).toBeFocused();
  }
  await press(page, 'bottom');
  await expect(page.getByRole('radio', { name: 'Airship band' })).toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wizard.sound.v2')!).band)).toBe('airship');
  await press(page, 'right');
  await expect(page.locator('.sound-panel')).toHaveCount(0);
});

test('controller: options, numbers, sound and the long page of How to play', async ({ browser }) => {
  const page = await openPage(browser, { viewport: { width: 390, height: 844 } });
  await page.goto(`${server.url}/#free`);
  await wake(page);
  const at = (what: ReturnType<Page['locator']>) => what.evaluate((e) => e === document.activeElement);
  const to = async (what: ReturnType<Page['locator']>, by: Name, most = 40) => {
    for (let i = 0; i < most && !(await at(what)); i++) await press(page, by);
    await expect(what).toBeFocused();
  };
  await to(page.getByLabel('Your name'), 'up');
  await to(page.getByRole('button', { name: /Additional game modes/ }), 'down');
  await press(page, 'bottom');
  const wheel = page.getByRole('checkbox', { name: /wheel/ });
  await to(wheel, 'down');
  await press(page, 'bottom');
  await expect(wheel).toBeChecked();
  // One card less than usual, and one round less; back to the usual one is empty again.
  const cards = page.getByLabel('Cards per colour');
  await to(cards, 'down');
  await press(page, 'dleft');
  await expect(cards).toHaveValue('12');
  await press(page, 'dright');
  await expect(cards).toHaveValue('');
  const rounds = page.getByLabel('Rounds', { exact: false }).last();
  await press(page, 'down');
  await expect(rounds).toBeFocused();
  await press(page, 'dleft');
  await expect(rounds).toHaveValue('14');
  await press(page, 'down');
  await expect(rounds).not.toBeFocused();

  // The speaker in the corner: with L and R everything can be reached.
  const speaker = page.getByRole('button', { name: 'Sound and music settings' });
  await to(speaker, 'r');
  await press(page, 'bottom');
  await press(page, 'down');
  await expect(page.getByRole('checkbox', { name: 'Sound' })).toBeFocused();
  await press(page, 'bottom');
  await expect(page.getByRole('checkbox', { name: 'Sound' })).toBeChecked();
  await press(page, 'dright');
  const volume = page.getByLabel('Sound volume');
  await expect(volume).toBeFocused();
  await press(page, 'dleft');
  await expect(volume).toHaveValue('65');
  await press(page, 'right');
  await expect(page.locator('.sound-panel')).toHaveCount(0);
  await expect(speaker).toBeFocused();

  // How to play: the page scrolls, with the right stick or because there is nothing to choose near by.
  await to(page.getByRole('button', { name: 'How to play' }), 'l');
  await press(page, 'bottom');
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
  await axis(page, 3, 1);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
  await axis(page, 3, 0);
  const was = await page.evaluate(() => scrollY);
  for (let i = 0; i < 30; i++) await press(page, 'down');
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(was + 1500);
  await press(page, 'right');
  await expect(page.getByRole('button', { name: /^Start: you vs/ })).toBeVisible();
});

test('controller: the Road, from the home page over a keepsake to the first bid (D-157)', async ({ browser }) => {
  const page = await openPage(browser, {}, true);
  await page.goto(server.url);
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  await wake(page);
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeFocused();
  await press(page, 'down');
  await press(page, 'down');
  await expect(page.getByRole('button', { name: /^The Road/ })).toBeFocused();
  await press(page, 'bottom');
  await expect(page.getByRole('heading', { name: 'The Road' })).toBeVisible();
  await press(page, 'right');
  await expect(page.getByRole('region', { name: 'Solo' })).toBeVisible();
  await page.getByRole('button', { name: /^The Road/ }).focus();
  await press(page, 'bottom');
  await expect(page.getByRole('button', { name: 'Set out' })).toBeFocused();
  await press(page, 'bottom');
  await expect(page.locator('.offer').first()).toBeFocused();
  await press(page, 'dright');
  await expect(page.locator('.offer').nth(1)).toBeFocused();
  await press(page, 'bottom');
  await expect(page.getByRole('button', { name: 'Fight' })).toBeFocused();
  await press(page, 'bottom');
  await setSpeed(page, FAST);
  await expect(page.locator('button.bid:enabled').first()).toBeFocused({ timeout: 30_000 }); // (Wanda may forbid the first one)
  await setSpeed(page, 1);
  await press(page, 'bottom');
  await expect(page.locator('.seat.me .seat-stats')).not.toContainText('bidding');
});

test('controller: the weekly challenge, from the home page over its rules to the first bid (D-137)', async ({ browser }) => {
  const page = await openPage(browser, {}, true);
  await page.goto(server.url);
  await expect(page.getByRole('button', { name: /^Story mode/ })).toBeVisible();
  await wake(page);
  await press(page, 'dright');
  await expect(page.getByRole('button', { name: /^Daily deal/ })).toBeFocused();
  await press(page, 'down');
  await expect(page.getByRole('button', { name: /^Weekly challenge/ })).toBeFocused();
  await press(page, 'bottom');
  await expect(page.getByRole('button', { name: "Let's play" })).toBeFocused();
  await press(page, 'bottom');
  await expect(page.locator('.odd-rules')).toHaveCount(0);
  await setSpeed(page, FAST);
  await expect(page.locator('.actionbar button:focus')).toBeVisible({ timeout: 30_000 });
  await setSpeed(page, 1);
  await press(page, 'bottom');
  await expect(page.locator('.seat.me .seat-stats')).not.toContainText('bidding');
});
