// The way of story mode (D-196), the book that tells its tale (D-205), the help for those who are stuck (D-198), and that the story
// begins anew (D-206). What is open, what is told when, and when help is offered is tested in apps/web/test/story.test.ts; here
// somebody plays the last card of a battle and goes on from there.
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
import { TALE as CLOCKWORK } from '../apps/web/src/themes/clockwork/tale.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close().catch(() => {})));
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
const book = (page: Page) => page.locator('.book');
/** What stands in the book, for a screen reader: all of it at once. */
const says = (page: Page, text: string) => expect(book(page).locator('.tale .sr-only')).toHaveText(text);
/** Reads a page to its last letter (before that a key only brings the rest of the words), and goes on with this key. */
const readOn = async (page: Page, text: string, key: string) => {
  await says(page, text);
  await expect(book(page).locator('.tale .unsaid')).toHaveText('');
  await page.keyboard.press(key);
};
const WORLDS = ['world:medieval', 'world:clockwork'];
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-story')!) as Record<string, { losses: number; row: number; passed?: boolean }>);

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

test('the tale: two books, the world, the letter, a win, what comes of it, and on to the next stop; every piece once', { tag: '@quick' }, async ({ browser }) => {
  const { save, hand } = almost('goblin', 'medium', 'you');
  const page = await openPage(browser, {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}/#story`);
  // Nobody hears of an old story who had none.
  await expect(page.getByRole('dialog', { name: 'Two books' })).toBeVisible();
  await expect(page.getByText('written anew')).toHaveCount(0);
  // Its name stands on the dark wall, not on a strip of paper, where nobody could read it.
  expect(await page.locator('.shelf .page-head').evaluate((e) => getComputedStyle(e).backgroundImage + getComputedStyle(e).backgroundColor)).toBe('nonergba(0, 0, 0, 0)');
  await button(page, /^The Old Kingdom/).click();
  // The world and the letter, page by page, with Enter alone.
  for (const text of [...TALE.world, ...TALE.begin]) {
    await readOn(page, text, 'Enter');
  }
  await expect(book(page)).toHaveCount(0);
  await expect(now(page)).toContainText('Stop 1 of 16');
  await expect(now(page)).toContainText('Grik the Coin Thief');
  await page.evaluate((save) => localStorage.setItem('jg-story-battle', save), save);
  await page.reload();
  await lastCard(page, hand);
  await expect(page.locator('.overlay-panel h2.ribbon')).toContainText('Victory!');
  await button(page, 'Go on').click();
  // What Grik does then, in the book; the next page is the next stop, and there its boss stands, without a look at the way (D-211).
  await says(page, TALE.stops.goblin.after);
  await book(page).getByRole('button', { name: 'Go on' }).click();
  await says(page, TALE.stops.golem.arrive);
  await button(page, 'Meet Old Clod').click();
  await expect(page.getByRole('heading', { name: /Old Clod/ })).toBeVisible();
  await expect(page.locator('.meet-place')).toHaveText('The Quarry');
  // Once: but all of it can be read again.
  await button(page, 'All bosses').click();
  await expect(now(page)).toContainText('Stop 2 of 16');
  await expect(page.locator('.boss-tile.next')).toContainText('Old Clod');
  await expect(page.locator('.boss-tile.beaten')).toHaveCount(1);
  await expect(page.locator('.boss-tile:disabled')).toHaveCount(14);
  await button(page, /^Old Clod/).click();
  await expect(page.locator('.meet-place')).toHaveText('The Quarry');
  await expect(book(page)).toHaveCount(0);
  await page.reload();
  await button(page, 'The tale so far').click();
  await expect(page.locator('.book-part b')).toHaveText(['The Old Kingdom', 'The Letter', 'The Old Road', 'The Quarry']);
  await button(page, /^The Old Road/).click();
  await says(page, TALE.stops.goblin.arrive);
  await page.keyboard.press('ArrowRight');
  await says(page, TALE.stops.goblin.after);
  await page.keyboard.press('ArrowRight');
  await says(page, TALE.stops.golem.arrive);
  await page.keyboard.press('ArrowLeft');
  await says(page, TALE.stops.goblin.after);
  // Escape: to the list, where the part you came from is chosen; then out of the book.
  await page.keyboard.press('Escape');
  await expect(button(page, /^The Old Road/)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(book(page)).toHaveCount(0);
  await expect(now(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('opening the other book puts its look on, and brings its own world; both can be had again from the shelf', async ({ browser }) => {
  const page = await openPage(browser, {});
  const look = () => page.evaluate(() => document.documentElement.dataset['look'] ?? 'medieval');
  await page.goto(`${server.url}/#story`);
  await expect(page.getByText('You can change that at any time in Settings.')).toBeVisible();
  await expect(button(page, /^The Old Kingdom/)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await says(page, CLOCKWORK.world[0]);
  expect(await look()).toBe('clockwork');
  // Skipped: it counts as told, all of it.
  await button(page, 'Skip').click();
  await expect(button(page, 'On to Chimney Row')).toBeFocused();
  await page.reload();
  await expect(now(page)).toContainText('Smudge');
  await expect(page.locator('.book, .shelf')).toHaveCount(0);
  // The other one tells its world once, and not the letter again.
  await button(page, 'The books').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.shelf')).toHaveCount(0);
  await button(page, 'The books').click();
  await button(page, /^The Old Kingdom/).click();
  for (const text of TALE.world) await readOn(page, text, 'Space');
  await expect(now(page)).toContainText('Grik');
  expect(await look()).toBe('medieval');
  await button(page, 'The books').click();
  await button(page, /^The Clockwork Court/).click();
  await expect(now(page)).toContainText('Smudge');
  await expect(book(page)).toHaveCount(0);
});

test('a book that cannot be fetched says so and stays on its shelf; Back leads out of it', async ({ browser }) => {
  const page = await openPage(browser, {});
  await page.route('**/assets/part-index-*.js', (r) => r.abort());
  await page.goto(`${server.url}/#story`);
  await button(page, /^The Clockwork Court/).click();
  await expect(page.getByRole('alert')).toContainText('That book could not be fetched.');
  await page.locator('.shelf .back').click();
  await expect(button(page, /^Story mode/)).toBeVisible(); // the home page: that is where story mode begins now (D-207)
  await page.goto(`${server.url}/#story`);
  await button(page, /^The Old Kingdom/).click();
  await says(page, TALE.world[0]);
});

test('with everything moving: letter by letter, whoever is faster has it all at once, and pages turn both ways', async ({ browser }) => {
  const page = await openPage(browser, { 'jg-story-tale': { told: WORLDS, due: [] } }, { still: false });
  await page.goto(`${server.url}/#story`);
  await expect(book(page)).toHaveClass(/moving/);
  // A press while it opens: it is open. The words come by themselves.
  await page.keyboard.press('ArrowRight');
  await expect(book(page)).not.toHaveClass(/moving/);
  const said = book(page).locator('.said');
  await expect.poll(async () => (await said.textContent())!.length).toBeGreaterThan(3);
  expect((await said.textContent())!.length).toBeLessThan(TALE.begin[0]!.length);
  await book(page).click({ position: { x: 300, y: 300 } });
  await expect(said).toHaveText(TALE.begin[0]!);
  await button(page, 'Go on').click();
  await says(page, TALE.begin[1]!);
  await expect(book(page)).not.toHaveClass(/moving/);
  // Back: what was read is there at once.
  await book(page).getByRole('button', { name: 'Back' }).click();
  await says(page, TALE.begin[0]!);
  await expect(book(page)).not.toHaveClass(/moving/);
  await expect(said).toHaveText(TALE.begin[0]!, { timeout: 400 });
  await page.keyboard.press('Escape');
  await expect(now(page)).toContainText('Stop 1 of 16');
  await expect(book(page)).toHaveCount(0);
  await page.reload();
  await expect(now(page)).toContainText('Stop 1 of 16');
  await expect(book(page)).toHaveCount(0);
});

test('a book that was taken from the shelf opens, also when Escape comes in the same moment', async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto(`${server.url}/#story`);
  await expect(page.locator('.shelf-book').first()).toBeVisible();
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.shelf-book')!.click();
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  });
  await expect(book(page)).toBeVisible();
  expect(page.url()).toContain('#story');
});

test('the story begins anew for everybody, once: the Road and what was unlocked stay (D-206)', async ({ browser }) => {
  const road = JSON.stringify({ run: null, best: { medium: { bosses: 4, points: 10, damage: 512 } }, last: null });
  const old = {
    'jg-bosses': Object.fromEntries(BOSS_IDS.slice(0, 7).map((id) => [id, { stars: { hard: 2 }, losses: 1, row: 0, tried: ['hard'] }])),
    'jg-tale': { told: ['begin', 'goblin'], due: ['witch'] }, 'jg-battle': almost('goblin', 'medium', 'you').save, 'jg-road': road, 'jg-back': 'moth',
  };
  const page = await openPage(browser, old);
  await page.goto(`${server.url}/#story`);
  await expect(page.getByText('The tale has been written anew')).toBeVisible();
  await button(page, /^The Old Kingdom/).click();
  await expect(book(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('0 of 16 beaten')).toBeVisible();
  await expect(page.locator('.boss-tile:enabled')).toHaveCount(1);
  await expect(button(page, 'Go on fighting')).toHaveCount(0);
  const stored = (k: string) => page.evaluate((k) => localStorage.getItem(k), k);
  expect([await stored('jg-bosses'), await stored('jg-tale'), await stored('jg-battle'), await stored('jg-road'), await stored('jg-back')]).toEqual([null, null, null, road, 'moth']);
  // The card back of the witch is still worn, and an old window that writes once more changes nothing.
  await expect(page.locator('html')).toBeVisible();
  await page.evaluate((v) => localStorage.setItem('jg-bosses', v), JSON.stringify(old['jg-bosses']));
  await page.reload();
  await expect(page.getByText('0 of 16 beaten')).toBeVisible();
  await expect(page.locator('.shelf')).toHaveCount(0);
});

test('after a win whoever wants to choose goes to all bosses: what came of it is told there, and there you stay', async ({ browser }) => {
  const { save, hand } = almost('goblin', 'medium', 'you');
  const page = await openPage(browser, { 'jg-story-battle': save, 'jg-story-tale': { told: [...WORLDS, 'begin', 'goblin'], due: [] } });
  await lastCard(page, hand);
  await expect(button(page, 'Go on')).toBeFocused();
  await button(page, 'All bosses').click();
  await says(page, TALE.stops.goblin.after);
  await book(page).getByRole('button', { name: 'Go on' }).click();
  await expect(book(page)).toHaveCount(0);
  await expect(now(page)).toContainText('Stop 2 of 16');
  await expect(button(page, 'On to the Quarry')).toBeFocused();
});

test('when the last of the sixteen falls the book tells it, and then somebody comes', async ({ browser }) => {
  const { save, hand } = almost('goblin', 'medium', 'you');
  const stars = Object.fromEntries(BOSS_IDS.filter((id) => id !== 'goblin' && id !== 'wizard').map((id) => [id, { stars: { medium: 1 }, losses: 0, row: 0, tried: [] }]));
  const page = await openPage(browser, { 'jg-story-battle': save, 'jg-story': stars, 'jg-story-tale': { told: [...WORLDS, 'begin', 'goblin'], due: [] } });
  await lastCard(page, hand);
  await button(page, 'Go on').click();
  await says(page, TALE.stops.goblin.after);
  await button(page, 'Who is there?').click();
  await expect(page.locator('.summon')).toBeVisible();
});

test('five lost battles in a row: an easier one is offered, and on Easy the next boss, which counts as passed by', async ({ browser }) => {
  test.setTimeout(90_000);
  const before = (at: Difficulty) => ({ goblin: { stars: {}, losses: 4, row: 4, tried: [at] } });
  const told = { told: [...WORLDS, 'begin', 'goblin'], due: [] };
  const medium = almost('goblin', 'medium', 'boss');
  const one = await openPage(browser, { 'jg-story-battle': medium.save, 'jg-story': before('medium'), 'jg-story-tale': told }, { size: [667, 331] });
  await lastCard(one, medium.hand);
  await expect(one.locator('.battle-help')).toContainText('5 lost in a row.');
  if (process.env['SHOTS']) await one.screenshot({ path: `${process.env['SHOTS']}/help-667.png` });
  for (const name of ['Try again', 'Try it on Easy', 'All bosses']) await expect(button(one, name)).toBeInViewport({ ratio: 1 });
  await button(one, 'Try it on Easy').click();
  await expect(one.locator('.round')).toHaveText(/Round 1/);
  await button(one, 'Menu').click();
  await expect(one.getByText('Battle: Grik, Easy')).toBeVisible();

  const easy = almost('goblin', 'easy', 'boss');
  const two = await openPage(browser, { 'jg-story-battle': easy.save, 'jg-story': before('easy'), 'jg-story-tale': told, 'jg-boss-level': 'easy' });
  await lastCard(two, easy.hand);
  if (process.env['SHOTS']) await two.screenshot({ path: `${process.env['SHOTS']}/help-1366.png` });
  await button(two, 'Go on to the next boss').click();
  await says(two, TALE.by);
  await book(two).getByRole('button', { name: 'Go on' }).click();
  await says(two, TALE.stops.golem.arrive);
  await button(two, 'Meet Old Clod').click();
  await button(two, 'All bosses').click();
  await expect(two.locator('.boss-tile').first()).toContainText('Passed by');
  await expect(button(two, 'On to the Quarry')).toBeFocused();
  await expect(two.getByText('You have passed by Grik.')).toBeVisible();
  await expect(two.getByText('0 of 16 beaten on Easy')).toBeVisible();
  expect((await kept(two))['goblin']).toMatchObject({ losses: 5, row: 5, passed: true });
  // And back whenever you like.
  await button(two, /^Grik/).click();
  await expect(button(two, 'Fight')).toBeVisible();

  // The fourth one says nothing.
  const three = await openPage(browser, { 'jg-story-battle': easy.save, 'jg-story': { goblin: { stars: {}, losses: 9, row: 3, tried: ['easy'] } }, 'jg-story-tale': told });
  await lastCard(three, easy.hand);
  await expect(button(three, 'All bosses')).toBeVisible();
  await expect(three.locator('.battle-help, button.help')).toHaveCount(0);
});

test('in every window: the whole page of the book, the list, the shelf and the next stop are in sight, and nothing sticks out', async ({ browser }) => {
  test.setTimeout(150_000);
  const stars = Object.fromEntries(BOSS_IDS.slice(0, 13).map((id) => [id, { stars: { medium: 2 }, losses: 0, row: 0, tried: ['medium'] }]));
  for (const size of [[1920, 1080], [1366, 768], [1366, 625], [844, 390], [667, 331], [390, 844], [320, 568]] as const) for (const look of ['medieval', 'clockwork']) {
    const page = await openPage(browser, { 'jg-story': stars, 'jg-look': look, 'jg-story-tale': { told: [...WORLDS, 'begin', ...BOSS_IDS.slice(0, 13)], due: ['king'] } }, { size });
    const where = `${size} ${look}`;
    /** Longer or wider than its place, or outside of the window. */
    const wrong = (inside: string) => page.evaluate((inside) => {
      const [wide, high] = [window.innerWidth, window.innerHeight];
      return [...document.querySelectorAll<HTMLElement>(inside)].flatMap((e) => {
        const r = e.getBoundingClientRect();
        const out = r.right > wide + 1 || r.left < -1 || r.bottom > high + 1 || r.top < -1;
        return out || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 ? [`${e.className || e.tagName}: ${Math.round(r.left)} to ${Math.round(r.right)}, ${Math.round(r.top)} to ${Math.round(r.bottom)}, ${e.scrollHeight} in ${e.clientHeight}`] : [];
      });
    }, inside);
    await page.goto(`${server.url}/#story`);
    await expect(button(page, 'Go on'), `${where}: after the last win`).toBeInViewport({ ratio: 1 });
    expect(await wrong('.book-room, .book-foot, .book-foot button, .book-skip'), `${where}: the page`).toEqual([]);
    // No line of the words lies under the button in the corner.
    expect(await page.evaluate(() => { const s = document.querySelector('.book-skip')!.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(document.querySelector('.book-room h2')!); const t = range.getBoundingClientRect(); return t.right > s.left && t.top < s.bottom && t.bottom > s.top && t.left < s.right; }), `${where}: the title`).toBe(false);
    await button(page, 'Go on').click();
    await expect(button(page, /^On to the/), `${where}: the next stop`).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => {
      const wide = document.documentElement.clientWidth;
      const over = [...document.querySelectorAll('.story-page *')].filter((e) => { const r = e.getBoundingClientRect(); return !e.closest('.place-pic, .meet-scene') && r.width > 0 && (r.right > wide + 1 || r.left < -1); }).map((e) => e.className);
      const cut = [...document.querySelectorAll<HTMLElement>('.boss-tile, .story-now, .story-now button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
      return [...over, ...cut];
    }), where).toEqual([]);
    await button(page, 'The tale so far').click();
    await expect(page.locator('.book-part')).toHaveCount(15);
    expect(await wrong('.book-title, .book-skip'), `${where}: the list`).toEqual([]);
    await button(page, 'Close').click();
    await button(page, 'The books').click();
    await expect(page.locator('.shelf-book')).toHaveCount(2);
    expect(await wrong('.shelf-head, .shelf-label, .shelf-cover, .shelf .back'), `${where}: the shelf`).toEqual([]);
    await page.context().close();
  }
});

test('the pictures come late: every one of them is drawn again when they are there, in both looks, also where nothing moves', async ({ browser }) => {
  const stars = Object.fromEntries(BOSS_IDS.slice(0, 5).map((id) => [id, { stars: { medium: 1 }, losses: 0, row: 0, tried: [] }]));
  const page = await openPage(browser, { 'jg-look': 'clockwork', 'jg-story': stars, 'jg-story-tale': { told: [...WORLDS, 'begin', ...BOSS_IDS.slice(0, 5)], due: ['witch'] } });
  let come = () => {};
  let here = new Promise<void>((done) => { come = done; });
  await page.route('**/assets/part-places-*.js', async (r) => { await here; await r.continue(); });
  /** How many colours there are in the upper rows of the next stop's place, and of the picture in the book. */
  const colours = (canvas: string, part: readonly [number, number, number, number]) => page.locator(canvas).first().evaluate((c: HTMLCanvasElement, [x, y, w, h]) => new Set(new Uint32Array(c.getContext('2d')!.getImageData(c.width * x, c.height * y, c.width * w, c.height * h).data.buffer)).size, part);
  const stop = () => colours('.story-now .meet-inner canvas', [0, 0, 1, 0.3]);
  await page.goto(`${server.url}/#story`);
  await says(page, CLOCKWORK.stops.witch.after);
  const sky = () => colours('.book > canvas', [0.1, 0.2, 0.25, 0.08]);
  expect([await stop(), await page.locator('.stop-pic .place-pic:not(.shut) img').count()]).toEqual([1, 0]);
  const plain = await sky();
  // In the first frame in which the small ones are there, the large one is, too.
  const together = page.evaluate(() => new Promise<number>((done) => {
    const seen = new MutationObserver(() => {
      if (!document.querySelector('.stop-pic .place-pic:not(.shut) img')) return;
      seen.disconnect();
      const c = document.querySelector<HTMLCanvasElement>('.story-now .meet-inner canvas')!;
      done(new Set(new Uint32Array(c.getContext('2d')!.getImageData(0, 0, c.width, c.height * 0.3).data.buffer)).size);
    });
    seen.observe(document.body, { childList: true, subtree: true });
  }));
  come();
  expect(await together).toBeGreaterThan(5);
  await expect.poll(sky).toBeGreaterThan(plain + 5);
  await expect(page.locator('.stop-pic .place-pic:not(.shut) img')).toHaveCount(6);
  // The other look, whose pictures are late as well.
  here = new Promise<void>((done) => { come = done; });
  await button(page, 'Go on').click();
  await button(page, 'The books').click();
  await button(page, /^The Old Kingdom/).click();
  await expect(now(page)).toContainText('The Hydra');
  await expect.poll(stop).toBe(1);
  come();
  await expect.poll(stop).toBeGreaterThan(5);
});

test('the arrows follow the way: to the right, down, and back to the left', async ({ browser }) => {
  const stars = Object.fromEntries(BOSS_IDS.slice(0, 9).map((id) => [id, { stars: { medium: 1 }, losses: 0, row: 0, tried: [] }]));
  const page = await openPage(browser, { 'jg-story': stars, 'jg-story-tale': { told: [...WORLDS, 'begin'], due: [] } });
  await page.goto(`${server.url}/#story`);
  await button(page, /^Wanda/).focus();
  await page.keyboard.press('ArrowRight');
  await expect(button(page, /^The Hydra/)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(button(page, /^Ignara/)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(button(page, /^Little Dot/)).toBeFocused();
});
