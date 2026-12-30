// The examples that play by themselves (D-158), and the ways that lead to them and on from them: the solo page, the twists,
// "How to play", the lobby. That every move in them is allowed, and that every number the Jester names is the real one, is
// tested in packages/game-engine/test/showcases.test.ts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { SHOWCASES } from '@wizard/game-engine';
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

async function openPage(browser: Browser, hash = '', { width = 1366, height = 768, look = 'medieval', speed = SKIP } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: height < 520 });
  open.push(ctx);
  await ctx.addInitScript((look) => {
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
const player = (page: Page) => page.getByRole('dialog', { name: /^Example:/ });
/** Opens an example as a page that is loaded again does. */
async function watch(page: Page, id: string) {
  await page.evaluate((id) => history.pushState({ show: id }, ''), id);
  await page.reload();
  await expect(player(page)).toBeVisible();
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
/** It has said its last word. */
const ended = (page: Page) => expect(player(page).getByRole('button', { name: 'Again', exact: true })).toBeVisible({ timeout: 60_000 });
const kept = (page: Page) => page.evaluate(() => ['jg-stats', 'jg-achievements', 'jg-bosses', 'jg-road', 'jg-daily', 'jg-weekly'].map((k) => localStorage.getItem(k)));

for (const look of ['medieval', 'clockwork']) {
  test(`every example plays to its end by itself, and nothing of it is kept (${look})`, { tag: look === 'medieval' ? '@quick' : [] }, async ({ browser }) => {
    const page = await openPage(browser, '#solo', { look });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const before = await kept(page);
    const words: string[] = [];
    for (const { id, title } of SHOWCASES) {
      await test.step(id, async () => {
        await watch(page, id);
        await page.evaluate(() => {
          const all = ((window as unknown as { __said: Set<string> }).__said = new Set());
          const hear = () => { const now = document.querySelector('.coach-say .sr-only')?.textContent; if (now) all.add(now); };
          hear();
          new MutationObserver(hear).observe(document.body, { childList: true, subtree: true, characterData: true });
        });
        await ended(page);
        words.push(...(await page.evaluate(() => [...(window as unknown as { __said: Set<string> }).__said])));
        await expect(player(page).locator('.overlay-panel'), title).toBeVisible();
        await expect(player(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', String((await player(page).locator('.show-line i').count())));
        await button(page, 'Close').first().click();
        await expect(player(page)).toHaveCount(0);
      });
    }
    expect(await kept(page)).toEqual(before);
    expect(errors).toEqual([]);
    // He calls the cards by the names they have on this table ("the Jester's wheel" is the name of the mode).
    expect(words.length).toBeGreaterThan(40);
    const named = words.filter((w) => /\b(Dragon|King|Golem|Sorcerer|Jester)s?\b(?!'s wheel)/.test(w));
    if (look === 'medieval') expect(named.length).toBeGreaterThan(5);
    else expect(named).toEqual([]);
  });
}

test('an example is stopped, goes on, back and forth; the viewer\'s own clicks play nothing; Escape and the browser\'s Back close it', async ({ browser }) => {
  const page = await openPage(browser, '#solo', { speed: 8 });
  await button(page, /^Watch: a round/).click();
  await expect(player(page)).toBeVisible();
  const at = () => player(page).getByRole('progressbar').getAttribute('aria-valuenow').then(Number);
  await expect.poll(at, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await page.keyboard.press('Space');
  await expect(button(page, 'Go on')).toBeVisible();
  const stood = await at();
  const cards = await player(page).locator('.hand .cardbtn').count();
  // Not by the player: neither with the mouse nor with the keys of the table.
  await player(page).locator('.hand .cardbtn').first().click({ force: true });
  await page.keyboard.press('1');
  await page.waitForTimeout(700);
  expect([await at(), await player(page).locator('.hand .cardbtn').count()]).toEqual([stood, cards]);
  await page.keyboard.press('ArrowRight');
  await expect.poll(at).toBe(stood + 1);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(at).toBeLessThanOrEqual(stood + 1);
  await page.keyboard.press('Escape');
  await expect(player(page)).toHaveCount(0);
  await expect(button(page, /^Watch: a round/)).toBeFocused();
  // Once more, and back with the browser.
  await button(page, /^Watch: the Road/).click();
  await expect(player(page)).toBeVisible();
  await page.goBack();
  await expect(player(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Solo' })).toBeVisible();
});

test('from the solo page over a twist to its example, its lesson, and a game with it', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser, '#solo');
  // A click goes straight to setting up a game with it: the example and the lesson are offered there (D-172).
  await button(page, 'Double-edged sword').click();
  await expect(page).toHaveURL(/#free$/);
  await button(page, 'Watch an example: Double-edged sword').click();
  await ended(page);
  await button(page, 'Try it yourself').click();
  await expect(player(page)).toHaveCount(0);
  await expect(page.locator('.coach')).toContainText('The sword!');
  await button(page, 'Menu').click();
  await page.getByRole('button', { name: 'Leave the lesson' }).click();
  // Back where it began, and the mode is still on.
  await expect(page.getByRole('checkbox', { name: /^Double-edged sword/ })).toBeChecked();
  await expect(page.locator('.exp-count')).toHaveText('1 on');
  await button(page, /^Start: you vs/).click();
  await expect(page.locator('.mod-badge')).toContainText('Double-edged sword');
  // Somebody who opens free play the usual way starts with nothing switched on.
  await page.goto(`${server.url}/#solo`);
  await button(page, 'Big table').click();
  await expect(button(page, /^Start: you vs 7/)).toBeVisible();
  await button(page, 'Back').click();
  await button(page, 'Set up a game').click();
  await expect(page.locator('.exp-count')).toHaveText('0 on'); // (it always stands there: nothing moves when something is switched on, D-172)
});

test('from the example of the Road to the Road; on the first one the Jester says what is new, on the second he is quiet', async ({ browser }) => {
  const page = await openPage(browser);
  // One click from the home page, too.
  await page.getByRole('list', { name: 'Straight to' }).getByRole('button', { name: /^The Road/ }).click();
  await button(page, 'Watch an example').click();
  await ended(page);
  await player(page).getByRole('button', { name: 'Set out' }).click();
  await expect(player(page)).toHaveCount(0);
  await button(page, 'Set out').click();
  await expect(page.locator('.jester-says')).toContainText('Your first road!');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('jg-road')!); localStorage.setItem('jg-road', JSON.stringify({ ...s, last: { bosses: 1, damage: 90, began: 1 } })); });
  await page.reload();
  await expect(page.locator('.offer')).toHaveCount(3);
  await expect(page.locator('.jester-says')).toHaveCount(0);
});

test('the Jester on your first road: his face, his words and the three keepsakes beside and below each other, all in sight', async ({ browser }) => {
  for (const [width, height] of [[1366, 768], [1366, 625], [844, 390], [667, 331]] as const) {
    const page = await openPage(browser, '#road', { width, height });
    await button(page, 'Set out').click();
    const [face, say, offer] = [page.locator('.jester-says .coach-face'), page.locator('.jester-says .coach-say'), page.locator('.offer').first()];
    for (const l of [face, say, offer]) await expect(l).toBeInViewport({ ratio: 0.99 });
    const [f, s, o] = [(await face.boundingBox())!, (await say.boundingBox())!, (await offer.boundingBox())!];
    expect(f.x + f.width, `${width} x ${height}`).toBeLessThan(s.x);
    expect(f.width, `${width} x ${height}: a face, not a card`).toBeLessThan(80);
    expect(Math.max(f.y + f.height, s.y + s.height), `${width} x ${height}`).toBeLessThan(o.y);
    expect(await say.evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft))).toBeGreaterThan(5);
  }
});

test('"How to play": an example over the page leads to its lesson and back to the same place', async ({ browser }) => {
  const page = await openPage(browser);
  await button(page, 'How to play').click();
  await page.getByRole('navigation', { name: 'On this page' }).getByRole('button', { name: 'Bosses' }).click();
  // Closed again, the page stands where it stood.
  const y = () => page.evaluate(() => Math.round(document.querySelector('#how-story')!.getBoundingClientRect().top));
  await page.waitForTimeout(300);
  const stood = await y();
  await button(page, 'Watch: Story mode').click();
  await expect(player(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(player(page)).toHaveCount(0);
  await expect.poll(async () => Math.abs((await y()) - stood)).toBeLessThan(4);
  await button(page, 'Watch: Story mode').click();
  await ended(page);
  await button(page, 'Try it yourself').click();
  await expect(page.locator('.battle-bar')).toBeVisible();
  await expect(page.locator('.coach')).toContainText('A boss battle!');
  await button(page, 'Menu').click();
  await page.getByRole('button', { name: 'Leave the lesson' }).click();
  await expect(page.locator('#how-story')).toBeInViewport();
  await button(page, 'Back').click();
  await expect(button(page, 'Play solo')).toBeVisible();
});

test('the new lessons, played as the Jester asks: tricks of the trade and the first boss', async ({ browser }) => {
  const page = await openPage(browser);
  await button(page, 'How to play').click();
  for (const name of ['Count the bids', 'Trumps first', 'Somebody has to take it', 'Play: Story mode']) {
    await test.step(name, async () => {
      const way = page.getByRole('button', { name: new RegExp(`^${name}`) });
      await way.click();
      await expect(page.locator('.coach')).toBeVisible();
      await page.waitForFunction(() => {
        const on = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
        // One button after the other until the page is back. Where he asks, every answer but the right one is refused.
        const next = on('.coach-next');
        if (next) next.click();
        else {
          const all = [...document.querySelectorAll<HTMLButtonElement>('.prompt button.bid, .hand .cardbtn.legal')].filter((b) => !b.disabled);
          all[Math.floor(Math.random() * all.length)]?.click();
        }
        return !!document.querySelector('#how-glance');
      }, undefined, { polling: 60, timeout: 60_000 });
      await expect(page.locator('.how li').filter({ has: way }).locator('.how-done')).toHaveCount(1);
      await expect(way).toBeFocused();
    });
  }
});

test('the game begins while somebody watches in the lobby: the example makes room for the table', async ({ browser }) => {
  const ana = await openPage(browser, '', { speed: 1 });
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await button(ana, 'Create room').click();
  const code = (await ana.locator('.room-code').textContent())!;
  const ben = await openPage(browser, `?room=${code}`, { speed: 1 });
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await button(ben, 'Join').click();
  await button(ana, /^Add .* bot$/).click();
  await ana.getByRole('button', { name: /Additional game modes and options/ }).click();
  // (Not `check`: the switch turns when the server says so.)
  await ana.getByRole('checkbox', { name: /^Side bets/ }).click();
  await expect(ana.getByRole('checkbox', { name: /^Side bets/ })).toBeChecked();
  await ben.locator('.ready-btn').click();
  await ana.locator('.ready-btn').click();
  await button(ben, 'Watch: Side bets').click();
  await expect(player(ben)).toBeVisible();
  // Nothing leads away from the room.
  await button(ana, /^Start game with 3/).click();
  await expect(player(ben)).toHaveCount(0);
  await expect(ben.locator('.round')).toContainText('Round 1');
});

for (const [width, height] of [[1366, 768], [1366, 625], [844, 390], [667, 331]] as const) {
  test(`examples at ${width} x ${height}: the buttons to stop and close are never covered, nor is what the hand presses`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openPage(browser, '#solo', { width, height });
    for (const id of ['round', 'road', 'sidebets', 'sword', 'big', 'extreme', 'story']) {
      await watch(page, id);
      // At every moment until the end: whose middle belongs to somebody else?
      const covered = await page.waitForFunction(() => {
        const w = window as unknown as { __covered?: Set<string> };
        const bad = (w.__covered ??= new Set());
        // (While it is asked whose cards to see, that dialog lies over the buttons, until the hand has answered.)
        for (const el of document.querySelectorAll<HTMLElement>(document.querySelector('.modal.ask') ? '.hand-at' : '.show-tools > button, .show-tools .sound-tool > button, .hand-at')) {
          const r = el.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!r.width || r.left < 0 || r.right > innerWidth || r.top < 0 || r.top + r.height / 2 > innerHeight || !(top && (el.contains(top) || top.contains(el)))) bad.add(`${el.getAttribute('aria-label') ?? el.className} under ${top?.className}`);
        }
        // The Jester's face doesn't cover his words.
        const [face, say] = ['.coach-face', '.coach-say'].map((s) => document.querySelector(s));
        if (face && say) {
          const words = document.createRange();
          words.selectNodeContents(say);
          if (words.getBoundingClientRect().left < face.getBoundingClientRect().right + 4) bad.add('the first words under his face');
        }
        const done = document.querySelector('.show-tools > button[aria-label="Again"]') && document.querySelector('.show-foot');
        return done ? [...bad].join('; ') || 'nothing' : false;
      }, undefined, { polling: 30, timeout: 60_000 });
      expect(await covered.jsonValue(), id).toBe('nothing');
      await expect(player(page).locator('.show-foot button').first()).toBeInViewport({ ratio: 0.9 });
      await page.evaluate(() => { delete (window as unknown as { __covered?: Set<string> }).__covered; });
    }
  });
}

for (const [width, height] of [[1366, 768], [1366, 625], [1280, 585], [1920, 950], [1024, 768]] as const) {
  test(`the solo page at ${width} x ${height}: every way to play and every twist in sight, nothing over anything`, { tag: height === 768 && width === 1366 ? '@quick' : [] }, async ({ browser }) => {
    const page = await openPage(browser, '#solo', { width, height, speed: 1 });
    const names = ['Start the story', 'Set out', 'Set up a game', "Play today's deal", /^Play this week's challenge/, 'Play Sealed Fate', "The Jester's wheel", 'Half-blind bidding', 'Side bets', 'Absolute chaos', 'Double-edged sword', 'Teams', 'Stacked decks', 'Big table', 'Back'];
    for (const name of names) await expect(button(page, name), String(name)).toBeInViewport({ ratio: 1 });
    const over = await page.evaluate(() => {
      const all = [...document.querySelectorAll('.solo-menu button')].map((b) => [b.textContent!, b.getBoundingClientRect()] as const);
      return all.flatMap(([a, x], i) => all.slice(i + 1).filter(([, y]) => x.right > y.left + 1 && x.left < y.right - 1 && x.bottom > y.top + 1 && x.top < y.bottom - 1).map(([b]) => `${a} and ${b}`));
    });
    expect(over).toEqual([]);
  });
}
