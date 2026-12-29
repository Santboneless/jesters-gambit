// The chat and the emotes in use (CHAT-1 to CHAT-5): the keys belong to whoever writes, nothing gets lost, everybody's bubble is where
// it belongs, muted stays muted. What the chat can do at all is in game.spec.ts ("chat and emotes (C01)").
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { installRectOf } from './rect.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

type Size = readonly [number, number];
const LAPTOP: Size = [1366, 768];
async function openPage(browser: Browser, [width, height]: Size = LAPTOP, more: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', ...more });
  open.push(ctx);
  await installRectOf(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  });
  return ctx.newPage();
}
const shot = async (page: Page, name: string) => {
  if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/chat-${name}.png` });
};

const box = (p: Page) => p.getByLabel('Message', { exact: true });
const log = (p: Page) => p.getByRole('log', { name: 'Messages' });
const chatButton = (p: Page) => p.locator('.chat-btn');
const say = async (p: Page, text: string) => {
  await box(p).fill(text);
  await box(p).press('Enter');
};
async function sitDown(p: Page, name: string, link = server.url) {
  await p.goto(link);
  await p.getByPlaceholder('e.g. Sam').fill(name);
  await p.getByRole('button', { name: link === server.url ? 'Create room' : 'Join', exact: true }).click();
  await expect(p).toHaveURL(/room=[A-Z0-9]{4}/);
  await expect(box(p)).toBeVisible();
}
/** The first page is the host's. Bots fill the table. */
async function lobby(pages: readonly Page[], players = 3) {
  const names = ['Ana', 'Ben', 'Cleo', 'Dora'];
  for (const [i, p] of pages.entries()) await sitDown(p, names[i]!, i ? pages[0]!.url() : server.url);
  for (let i = pages.length; i < players; i++) await pages[0]!.getByRole('button', { name: 'Add medium bot' }).click();
}
async function start(pages: readonly Page[]) {
  for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
  await pages[0]!.getByRole('button', { name: /^Start game with/ }).click();
  for (const p of pages) await expect(p.locator('.round')).toBeVisible();
}
/** Whoever is asked for a bid. */
async function asked(pages: readonly Page[]): Promise<Page> {
  let who: Page | undefined;
  await expect.poll(async () => {
    for (const p of pages) if (await p.locator('.prompt button.bid').first().isVisible()) who = p;
    return !!who;
  }, { timeout: 20_000 }).toBe(true);
  return who!;
}

test('while you write, the keys belong to you: no bid by arrow, Send or a held C (CHAT-1)', { tag: '@quick' }, async ({ browser }) => {
  const pages = [await openPage(browser), await openPage(browser)];
  await lobby(pages);
  // In the lobby the arrows don't lead from the text to "Your turn!", which Space would then call out to everybody.
  await box(pages[0]!).fill('hello');
  for (const key of ['ArrowDown', 'ArrowUp', 'Space']) await pages[0]!.keyboard.press(key);
  await expect(box(pages[0]!)).toBeFocused();
  await expect(box(pages[0]!)).toHaveValue('hello ');
  await box(pages[0]!).fill('');

  await start(pages);
  const p = await asked(pages);
  const bids = p.locator('.prompt button.bid');
  // A key that is held down repeats: it opens the chat once and writes nothing.
  for (let i = 0; i < 6; i++) await p.keyboard.down('c');
  await p.keyboard.up('c');
  await expect(box(p)).toBeFocused();
  await expect(box(p)).toHaveValue('');
  await p.keyboard.type('good');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('ArrowUp');
  await p.keyboard.type(' game');
  await expect(box(p)).toHaveValue('good game');

  // After a click on Send you can write on: Q would leave the table, a digit choose a bid.
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(log(p)).toContainText('good game');
  await p.keyboard.type('equal 1');
  await expect(box(p)).toHaveValue('equal 1');
  await expect(p.getByRole('dialog', { name: /Leave/ })).toHaveCount(0);
  // The same after an emote and a ready-made phrase, which leave alone what you were writing.
  await p.getByRole('button', { name: 'Emote: Wow!' }).click();
  await p.keyboard.type('!');
  await p.getByRole('button', { name: 'Nice trick!' }).click();
  await p.keyboard.type('!');
  await expect(box(p)).toHaveValue('equal 1!!');
  // With the keys alone: Tab to Send, Space sends, and Space again does nothing.
  await p.keyboard.press('Tab');
  for (let i = 0; i < 3; i++) await p.keyboard.press('Space');
  await expect(log(p)).toContainText('equal 1!!');
  await expect(bids.first()).toBeVisible();

  // Arrows go from emote to emote, and scroll the messages.
  await p.getByRole('button', { name: 'Emote: Haha!' }).focus();
  await p.keyboard.press('ArrowRight');
  await expect(p.getByRole('button', { name: 'Emote: Love it' })).toBeFocused();
  await p.keyboard.press('ArrowDown');
  await expect(p.locator('.chat-panel :focus')).toHaveCount(1);
  await p.keyboard.press('Space');
  await log(p).focus();
  await p.keyboard.press('ArrowUp');
  await expect(log(p)).toBeFocused();
  await expect(bids.first()).toBeVisible();
  // The chat closed: the arrows choose a bid again.
  await p.keyboard.press('Escape');
  await p.keyboard.press('c');
  await p.keyboard.press('Escape');
  await p.locator('.round').click();
  await p.keyboard.press('ArrowRight');
  await expect(p.locator('.prompt button.bid:focus')).toHaveCount(1);
});

test('against bots: C, an arrow and Space choose an emote, not a bid (CHAT-1)', { tag: '@quick' }, async ({ browser }) => {
  const p = await openPage(browser);
  await p.goto(`${server.url}/#free`);
  await p.getByRole('button', { name: /^Start/ }).click();
  await asked([p]);
  await p.keyboard.press('c');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Space');
  await expect(p.locator('.bubble.mine')).toBeVisible();
  await expect(p.locator('.prompt button.bid').first()).toBeVisible();
  // In every window all eight lie in the panel, one beside the other, under nothing else.
  for (const [width, height] of [[1920, 970], [1366, 625], [844, 390], [667, 331], [560, 760]] as const) {
    await p.setViewportSize({ width, height });
    await chatButton(p).click();
    const bad = await p.locator('.chat-panel').evaluate((panel) => {
      const [box, all] = [window.rectOf(panel), [...panel.querySelectorAll<HTMLElement>('button, input')]];
      return all.filter((b) => {
        const r = window.rectOf(b);
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom || !(b === top || b.contains(top));
      }).map((b) => b.getAttribute('aria-label') ?? b.parentElement!.textContent);
    });
    await shot(p, `emotes-${width}`);
    expect(bad, `${width}x${height}`).toEqual([]);
    await p.keyboard.press('Escape');
  }
});

test('a phone on its side: the messages can be read and every emote can be hit (CHAT-2)', async ({ browser }) => {
  const ana = await openPage(browser, [844, 390], { hasTouch: true, isMobile: browser.browserType().name() !== 'firefox' });
  const ben = await openPage(browser);
  await lobby([ana, ben]);
  await start([ana, ben]);
  await chatButton(ben).click();
  for (const [width, height, least] of [[844, 390, 170], [667, 375, 160], [667, 331, 130], [568, 320, 110]] as const) {
    await ana.setViewportSize({ width, height });
    await chatButton(ana).click();
    const at = `${width}x${height}`;
    expect((await log(ana).boundingBox())!.height, at).toBeGreaterThan(least);
    const panel = (await ana.locator('.chat-panel').boundingBox())!;
    expect(panel.x >= 0 && panel.y >= 0 && panel.x + panel.width <= width && panel.y + panel.height <= height, at).toBe(true);
    // Nothing lies over a button, and none is too small for a finger.
    const bad = await ana.locator('.chat-panel :is(.chat-head, .chat-emote-row, .chat-form) :is(button, input)').evaluateAll((all) => all.filter((b) => {
      const r = window.rectOf(b);
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.width < 40 || r.height < 38 || !top || !(b === top || b.contains(top));
    }).map((b) => b.getAttribute('aria-label') ?? b.textContent));
    expect(bad, at).toEqual([]);
    // Your cards are still there.
    await expect(ana.locator('.hand .cardbtn').first()).toBeInViewport({ ratio: 0.8 });
    await shot(ana, at);
    // An emote makes room for the table again.
    await ana.getByRole('button', { name: 'Emote: Haha!' }).click();
    await expect(ana.locator('.chat-panel')).toHaveCount(0);
  }
});

test('whose bubble is it: no question and no bid button is covered, and out of sight it says the name (CHAT-3)', async ({ browser }) => {
  const pages = [await openPage(browser, [1366, 625]), await openPage(browser), await openPage(browser), await openPage(browser)];
  const [ana, ...others] = pages as [Page, Page, Page, Page];
  await lobby(pages, 7);
  await start(pages);
  for (const p of others) await chatButton(p).click();
  const long = 'I have never seen a hand as bad as this one, and I have seen a few in my time, believe me, quite a few of them';
  for (const [width, height] of [[1366, 625], [1280, 585], [844, 390], [560, 760]] as const) {
    await ana.setViewportSize({ width, height });
    await ana.waitForTimeout(300);
    for (const p of others) await say(p, `${long} ${width}`);
    await expect(ana.locator('.bubble')).toHaveCount(3);
    await ana.waitForTimeout(250);
    await shot(ana, `bubbles-${width}`);
    const seen = await ana.evaluate(() => {
      const r = window.rectOf;
      const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const busy = [...document.querySelectorAll('.actionbar .action-main, .prompt button')];
      return [...document.querySelectorAll<HTMLElement>('.bubble')].filter((b) => b.style.visibility !== 'hidden').map((b) => {
        const name = b.querySelector('.bubble-name, .sr-only')!.textContent!.replace(': ', '');
        const plate = [...document.querySelectorAll('[data-seat]')].find((s) => s.textContent!.includes(name))!;
        const [box, seat] = [r(b), r(plate)];
        const strip = plate.closest('.arena.strip .seats');
        const tail = getComputedStyle(b, '::after').display !== 'none';
        return {
          name, tail, named: !!b.querySelector('.bubble-name'), strip: !!strip,
          inWindow: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
          covers: busy.some((q) => over(box, r(q))),
          near: Math.max(box.left - seat.right, seat.left - box.right, box.top - seat.bottom, seat.top - box.bottom),
          plateInSight: !strip || (r(strip).left <= seat.left + seat.width / 2 && seat.left + seat.width / 2 <= r(strip).right),
        };
      });
    });
    expect(seen.map((b) => b.name).sort(), `${width}`).toEqual(['Ben', 'Cleo', 'Dora']);
    for (const b of seen) {
      const at = `${width}: ${JSON.stringify(b)}`;
      expect(b.inWindow, at).toBe(true);
      if (width > height) expect(b.covers, at).toBe(false);
      if (b.strip) expect(b.named, at).toBe(true);
      expect(b.tail, at).toBe(b.plateInSight);
      if (b.plateInSight) expect(b.near, at).toBeLessThan(16);
    }
    await expect(ana.locator('.bubble')).toHaveCount(0, { timeout: 8000 }); // 6 s at most
  }
});

test('nothing gets lost: a dead line, too many at once, a reload; and an open chat ends with its game (CHAT-4)', async ({ browser }) => {
  const [ana, ben] = [await openPage(browser), await openPage(browser)];
  await lobby([ana, ben]);
  await start([ana, ben]);
  for (const p of [ana, ben]) await chatButton(p).click();
  await say(ana, 'one');
  await expect(log(ben)).toContainText('one');

  // The server is gone: what you write waits in sight and goes out once, in order, when the line is back.
  await server.crash();
  await expect(ana.getByText('Connection lost, reconnecting…')).toBeVisible();
  await say(ana, 'two');
  await say(ana, 'three');
  await expect(ana.locator('.chat-log li.waiting')).toHaveCount(2);
  await expect(box(ana)).toHaveValue('');
  await ana.getByRole('button', { name: 'Emote: Wow!' }).click();
  await expect(ana.getByText('Not connected: that was not sent.')).toBeVisible();
  await server.restart();
  await expect(ana.locator('.chat-log li.waiting')).toHaveCount(0, { timeout: 20_000 });
  await expect(ana.getByText('Not connected: that was not sent.')).toHaveCount(0);
  await expect(log(ben)).toContainText('three', { timeout: 20_000 });
  const texts = (p: Page) => log(p).locator('.chat-text').allTextContents();
  expect(await texts(ben)).toEqual(['one', 'two', 'three']);
  expect(await texts(ana)).toEqual(['one', 'two', 'three']);

  // Too many at once: each one that was refused stays, with a way to send it again. The newest message stays in sight.
  await ana.waitForTimeout(8000);
  for (let i = 1; i <= 8; i++) await say(ana, `fast ${i}`);
  await expect(ana.getByText('Slow down a little')).toBeVisible();
  const failed = ana.locator('.chat-log li.failed');
  await expect(failed).toHaveCount(2);
  await expect(failed.last()).toBeInViewport({ ratio: 0.9 });
  await failed.last().getByRole('button', { name: 'Forget this message' }).click();
  await expect(failed).toHaveCount(1);
  await ana.waitForTimeout(8000);
  await failed.getByRole('button', { name: 'Send again' }).click();
  await expect(failed).toHaveCount(0);
  await expect(log(ben)).toContainText('fast 7');
  expect(await texts(ben)).not.toContain('fast 8');

  // You had scrolled up to read; what you send yourself comes into sight.
  await log(ana).evaluate((e) => { e.scrollTop = 0; });
  await ana.getByRole('button', { name: 'Good game!' }).click();
  await expect(log(ana).getByText('Good game!')).toBeInViewport();

  // What Ben missed is still new to him after a reload, and only that.
  await ben.keyboard.press('Escape');
  await say(ana, 'psst');
  await expect(ben.getByRole('button', { name: 'Chat, 1 new' })).toBeVisible();
  await ben.reload();
  await expect(ben.getByRole('button', { name: 'Chat, 1 new' })).toBeVisible();

  // How to play lies over an open chat, not under it.
  await ana.keyboard.press('Escape');
  await ana.keyboard.press('c');
  await ana.getByRole('button', { name: /^Menu/ }).click();
  await ana.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /How to play/ }).click();
  await expect(ana.locator('.how')).toBeVisible();
  await expect(ana.locator('.chat-panel')).toBeHidden();
  await ana.keyboard.press('Escape');
  await expect(ana.locator('.chat-panel')).toBeVisible();

  // The host ends the game with the chat open: in the next one it is closed.
  await ana.getByRole('button', { name: /^Menu/ }).click();
  await ana.getByRole('button', { name: /End game for everyone/ }).click();
  await ana.getByRole('dialog').getByRole('button', { name: /^(Yes|End)/ }).click();
  for (const p of [ana, ben]) await p.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: /^Start game with/ }).click();
  await expect(ana.locator('.round')).toBeVisible();
  await expect(chatButton(ana)).toHaveAttribute('aria-expanded', 'false');
  await expect(ana.locator('.chat-panel')).toHaveCount(0);
});

test('in the lobby you notice a new message that lies below the window (CHAT-4)', async ({ browser }) => {
  // (In a wide window the chat stands beside the players now and is always in sight, D-172: here everything is below each other.)
  const [ana, ben] = [await openPage(browser, [700, 640]), await openPage(browser)];
  await lobby([ana, ben], 2);
  await ana.evaluate(() => scrollTo(0, 0));
  await expect(ana.locator('.chat-lobby .chat-head')).not.toBeInViewport({ ratio: 0.5 });
  await say(ben, 'hello?');
  const news = ana.getByRole('button', { name: '1 new message' });
  await expect(news).toBeInViewport({ ratio: 1 });
  await say(ben, 'anybody there?');
  await expect(ana.getByRole('button', { name: '2 new messages' })).toBeVisible();
  await shot(ana, 'news');
  await ana.getByRole('button', { name: '2 new messages' }).click();
  await expect(log(ana).getByText('anybody there?')).toBeInViewport();
  await expect(ana.locator('.chat-news')).toHaveCount(0);
});

test('muted stays muted: after leaving and coming back, under another name, and in a second window (CHAT-5)', { tag: '@quick' }, async ({ browser }) => {
  const [ana, ben] = [await openPage(browser), await openPage(browser)];
  await lobby([ana, ben], 2);
  const link = ana.url();
  const options = () => ana.getByRole('button', { name: 'Chat options' }).click();
  const back = () => ana.getByRole('button', { name: 'Back to the messages' }).click();
  await say(ben, 'spam one');
  await expect(log(ana)).toContainText('spam one');
  await options();
  await ana.getByRole('button', { name: 'Mute Ben' }).click();
  await back();
  await expect(log(ana)).not.toContainText('spam');

  // A second window of Ana's: what she changes there leaves the mute alone, and counts here at once.
  const second = await ana.context().newPage();
  await second.goto(link);
  await expect(second.locator('.chat-lobby')).toBeVisible();
  await expect(log(second)).not.toContainText('spam');
  await second.getByRole('button', { name: 'Chat options' }).click();
  await second.getByLabel('Emote sounds').uncheck();
  await options();
  await expect(ana.getByLabel('Emote sounds')).not.toBeChecked();
  await expect(ana.getByRole('button', { name: 'Unmute Ben' })).toBeVisible();
  await back();
  await second.close();

  // Ben leaves, comes back and calls himself something else.
  await ben.getByRole('button', { name: /^Leave/ }).click();
  await expect(ben).not.toHaveURL(/room=/);
  await sitDown(ben, 'Ben', link);
  await say(ben, 'spam two');
  await ben.waitForTimeout(400);
  await expect(log(ana)).not.toContainText('spam');
  await ben.getByLabel('Your name').fill('Benno');
  await ben.getByRole('button', { name: 'Change name' }).click();
  await expect(ana.getByText('Benno').first()).toBeVisible();
  await say(ben, 'spam three');
  await ben.waitForTimeout(400);
  await expect(log(ana)).not.toContainText('spam');
  await expect(ana.locator('.chat-news')).toHaveCount(0);

  // Unmuted, everything he said is there again.
  await options();
  await ana.getByRole('button', { name: 'Unmute Benno' }).click();
  await back();
  for (const text of ['spam one', 'spam two', 'spam three']) await expect(log(ana)).toContainText(text);
});
