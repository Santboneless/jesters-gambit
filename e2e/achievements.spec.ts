// Achievements (D-131): the notice with the results of a game, never during a round, and the list on the statistics page.
// What earns each of them is tested in packages/game-engine/test/achievements.test.ts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { ACHIEVEMENTS, HONOURS, HONOUR_GROUPS, WHERE, cardsPlayedThisRound, chooseBotMove, createRng, getPlayerView } from '@wizard/game-engine';
import type { Achieved, AchievementId } from '@wizard/game-engine';
import { YOU, newDaily, nextStep, withGame, yourMove } from '../apps/web/src/daily.ts';
import type { Daily } from '../apps/web/src/daily.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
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

/** A browser profile past the title page, silent and without animations; `saves` is what it has kept from before. */
async function profile(browser: Browser, saves: Record<string, unknown> = {}, opts: BrowserContextOptions = {}): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  await skipTale(ctx);
  open.push(ctx);
  await ctx.addInitScript((saves) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    for (const [k, v] of Object.entries(saves)) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v));
  }, saves);
  return ctx;
}
/** Easter eggs (D-195): who came out, and what it brought. */
const guest = (page: Page) => page.locator('.secret-out');
const FIRST = new Date(2026, 11, 1, 21, 0);
async function newPage(ctx: BrowserContext, speed = SKIP): Promise<Page> {
  const page = await ctx.newPage();
  // The clock belongs to the whole profile: set again for a second tab, WebKit falls over it.
  if (ctx.pages().length === 1) await page.clock.setFixedTime(FIRST);
  await installSpeed(page, speed);
  return page;
}
/** The daily deal of 1 December, played well (won, and every bid met) up to the last card that is yours. */
function oneCardLeft(): Record<string, unknown> {
  let d = newDaily('2026-12-01', 'You');
  let before: Daily = d;
  while (d.game.phase !== 'gameOver') {
    const next = nextStep(d);
    if (next) { d = next; continue; }
    before = d;
    const r = yourMove(d, chooseBotMove(getPlayerView(d.game, YOU), 'hard', { rng: createRng(4), seen: cardsPlayedThisRound(d.game) })!);
    if (!r.ok) throw new Error(r.error.message);
    d = r.daily;
  }
  return withGame({}, before);
}
/** Plays this page's turns until it is loaded again: the lowest bid (or the highest) or no seals, the first card, the next round. */
const autoplay = (page: Page, high = false) => page.evaluate((high) => {
  window.setInterval(() => {
    const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
    const none = [...document.querySelectorAll<HTMLButtonElement>('.prompt button')].find((b) => /^Take no seals/.test(b.textContent ?? '') && !b.disabled);
    (pick('.next-round-btn') ?? pick('.coin-calls button') ?? none ?? (high ? [...document.querySelectorAll<HTMLButtonElement>('.prompt button.bid:enabled')].at(-1) : pick('.prompt button.bid')) ?? pick('.cardbtn.legal') ?? pick('.prompt .sb-btn') ?? pick('.suit-btn'))?.click();
  }, 200);
}, high);
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-achievements') ?? '{"have":{},"modes":[]}') as Achieved);
const notice = (page: Page) => page.getByRole('region', { name: /^New achievement/ });
const nameOf = (id: AchievementId) => ACHIEVEMENTS.find((x) => x.id === id)!.name;
/** Four parts, one at a time (D-199). */
const part = (page: Page, name: 'Cards and bids' | 'Modes' | 'Story mode' | 'The Road' | 'Easter eggs') => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
const plate = (page: Page, id: AchievementId) => page.locator(`.achievements li[data-id="${id}"]`);
/** "3 of 33", at the top of the page. */
const counted = (page: Page) => page.locator('.achievements .have:visible b');
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the last card of a won game: the notice comes with the results, once, and the list has them; a second game says nothing again', async ({ browser }) => {
  const ctx = await profile(browser, { 'jg-daily-4': oneCardLeft() });
  const page = await newPage(ctx);
  await page.goto(`${server.url}/#daily`);
  await expect(page.locator('.cardbtn.legal')).toHaveCount(1);
  await expect(notice(page)).toHaveCount(0); // never during a round, whatever it has brought already
  await page.locator('.cardbtn.legal').click();
  await expect(notice(page)).toBeVisible();
  await expect(page.getByRole('dialog').or(page.locator('.overlay-panel')).filter({ has: notice(page) })).toContainText('Game over');
  await expect(notice(page).getByRole('listitem')).toHaveCount(3);
  for (const id of ['start', 'win', 'clean'] as const) await expect(notice(page)).toContainText(nameOf(id));
  // What it is, in words that everybody sees, and what can be put on now (D-133).
  await expect(notice(page).getByRole('heading', { name: 'New achievements' })).toBeVisible();
  await expect(notice(page)).toContainText('New in Settings: card back “The crown”');
  const before = await kept(page);
  const news = Object.keys(before.have);
  // Nothing for its being the daily deal (D-199): there is room for all it brought.
  expect(news.sort()).toEqual(['clean', 'start', 'win']);
  await expect(notice(page)).not.toContainText('more, on the page');

  // The end seen again after a reload, and in a second tab: the same, and nothing is added.
  await page.reload();
  await expect(notice(page).getByRole('listitem')).toHaveCount(3);
  const tab = await newPage(ctx);
  await tab.goto(`${server.url}/#achievements`);
  await expect(counted(tab)).toHaveText(`${news.length} of ${ACHIEVEMENTS.length}`);
  await expect(plate(tab, 'clean').getByRole('img', { name: 'yours' })).toBeVisible();
  await part(tab, 'Story mode');
  await expect(plate(tab, 'boss').getByRole('img', { name: 'yours' })).toHaveCount(0);
  expect(await kept(page)).toEqual(before);

  // Played again without a score: nothing counts.
  await page.getByRole('button', { name: 'Play again without a score' }).click();
  await expect(page.locator('.round')).toContainText('Round 1');
  await autoplay(page);
  await expect(page.getByRole('button', { name: 'Main menu' })).toBeVisible({ timeout: 60_000 });
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toEqual(before);
});

test('free play on the smallest phone, by touch: the notice fits; the statistics start from zero and the achievements stay', { tag: '@quick' }, async ({ browser }) => {
  const ctx = await profile(browser, {}, { viewport: { width: 320, height: 568 }, hasTouch: true });
  const page = await newPage(ctx);
  await page.goto(`${server.url}/#stats`);
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await page.goto(`${server.url}/#achievements`);
  await expect(counted(page)).toHaveText(`0 of ${ACHIEVEMENTS.length}`);
  // The hidden ones say that they are there, and no more than a hint.
  for (const [name, secrets, strangers] of [['Cards and bids', 5, 0], ['Modes', 0, 0], ['Story mode', 2, 7], ['The Road', 1, 0], ['Easter eggs', 4, 0]] as const) {
    await part(page, name);
    await expect(page.getByRole('heading', { name: 'Still a secret' })).toHaveCount(secrets);
    // Nor is anything said about a boss that you haven't come to.
    await expect(page.getByRole('heading', { name: 'Somebody you will meet' })).toHaveCount(strangers);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }
  await expect(page.locator('.achievements')).not.toContainText(/Wanda|Mortimer/);

  await page.goto(`${server.url}/#free`);
  await page.getByText('Additional game modes and options').tap();
  await page.getByRole('textbox', { name: /^Rounds/ }).fill('2');
  await page.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
  await page.getByRole('button', { name: /^Start: you vs/ }).tap();
  await autoplay(page);
  await expect(notice(page)).toBeVisible({ timeout: 60_000 });
  await expect(notice(page)).toContainText(nameOf('start'));
  expect(await page.locator('.overlay-panel').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

  await page.goto(`${server.url}/#achievements`);
  const count = await counted(page).textContent();
  await page.goto(`${server.url}/#stats`);
  await page.getByRole('button', { name: 'Start from zero' }).tap();
  await expect(page.getByRole('dialog')).toContainText('Your achievements and your progress in story mode stay.');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete my statistics' }).tap();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await page.goto(`${server.url}/#achievements`);
  await page.reload();
  await expect(counted(page)).toHaveText(count!);
  await expect(plate(page, 'start').getByRole('img', { name: 'yours' })).toBeVisible();
});

test('older saves: what they prove is there at once, with how far you are, and no game takes it for its own', { tag: '@quick' }, async ({ browser }) => {
  const stats = { bots: { games: 3, wins: 1, bids: [[4, 6], [2, 6]], bestRound: 30, bestGame: 90 }, people: {}, bosses: {}, row: 4, longestRow: 6, counted: [] };
  const ctx = await profile(browser, { 'jg-stats': stats, 'jg-story': { goblin: { stars: { easy: 1 }, losses: 0 } }, 'jg-daily-4': oneCardLeft() });
  const page = await newPage(ctx);
  await page.goto(`${server.url}/#achievements`);
  for (const id of ['start', 'win'] as const) await expect(plate(page, id).getByRole('img', { name: 'yours' })).toBeVisible();
  await expect(plate(page, 'row')).toContainText('4 of 10');
  await part(page, 'Story mode');
  await expect(plate(page, 'boss').getByRole('img', { name: 'yours' })).toBeVisible();
  await expect(plate(page, 'nine')).toContainText('1 of 9');
  await expect(plate(page, 'sixteen')).toContainText('1 of 16');
  await page.goto(`${server.url}/#daily`);
  await page.locator('.cardbtn.legal').click();
  await expect(notice(page)).toContainText(nameOf('clean'));
  await expect(notice(page)).not.toContainText(nameOf('win'));
});

test('a boss and Sealed Fate count too', async ({ browser }) => {
  test.setTimeout(480_000);
  const ctx = await profile(browser);
  const page = await newPage(ctx);
  await page.goto(`${server.url}/#story`);
  await page.locator('.boss-tile').first().click();
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  await expect(page.locator('.round')).toContainText('Round 1', { timeout: 30_000 });
  await expect(notice(page)).toHaveCount(0);
  await autoplay(page);
  await expect(notice(page)).toContainText(nameOf('start'), { timeout: 180_000 });

  await page.goto(`${server.url}/#extreme`);
  await page.getByLabel('Opponents').selectOption('2');
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await autoplay(page);
  await expect.poll(async () => (await kept(page)).modes, { timeout: 240_000 }).toEqual(['extreme']);
  await page.goto(`${server.url}/#achievements`);
  await part(page, 'Modes');
  await expect(plate(page, 'modes')).toContainText('1 of 8');
  await expect(plate(page, 'modes')).toContainText('Still to play: Half-blind bidding');
});

test('online with a friend: what a game brings, each gets on their own device', async ({ browser }) => {
  test.setTimeout(240_000);
  const [ana, ben] = [await newPage(await profile(browser), 1), await newPage(await profile(browser), 1)];
  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  await ana.getByRole('button', { name: 'Add medium bot' }).click();
  await expect(ana.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  const code = (await ana.locator('.room-code').first().textContent())!.trim();
  await ben.goto(`${server.url}/?room=${code}`);
  await ben.getByPlaceholder('e.g. Sam').fill('Ben');
  await ben.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ana.getByRole('heading', { name: 'Players (3)' })).toBeVisible();
  await ana.getByText('Additional game modes and options').click();
  await ana.getByRole('textbox', { name: /^Rounds/ }).fill('1');
  await ana.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
  for (const p of [ana, ben]) await p.getByRole('button', { name: "I'm ready" }).click();
  await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
  // Different bids, so that hardly ever two are level.
  await autoplay(ana, true);
  await autoplay(ben);
  for (const p of [ana, ben]) await expect(notice(p)).toContainText(nameOf('start'), { timeout: 180_000 });
  for (const p of [ana, ben]) expect(Object.keys((await kept(p)).have)).toEqual(expect.arrayContaining(['start']));
  // Ben was away at the very end, and comes back while the results are still there: they say it to him now.
  await ben.evaluate(() => { localStorage.removeItem('jg-achievements'); localStorage.removeItem('jg-stats'); });
  await ben.reload();
  await expect(notice(ben)).toContainText(nameOf('start'));
  await expect.poll(() => ben.evaluate(() => (JSON.parse(localStorage.getItem('jg-stats') ?? 'null') as { people: { games: number } } | null)?.people.games)).toBe(1);
});

test('the list with the keyboard and with a controller: it scrolls to its end, and Back is reached', async ({ browser }) => {
  for (const by of ['keyboard', 'controller'] as const) {
    const ctx = await profile(browser);
    await ctx.addInitScript(() => {
      const pad = { index: 0, id: 'made up', connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
      navigator.getGamepads = () => [pad as unknown as Gamepad];
      document.hasFocus = () => true;
      (window as unknown as { __set: (b: number, on: boolean) => void }).__set = (b, on) => Object.assign(pad.buttons[b]!, { pressed: on, value: on ? 1 : 0 });
    });
    const page = await newPage(ctx, 1);
    await page.goto(server.url);
    await page.goto(`${server.url}/#achievements`);
    await expect(plate(page, 'start')).toHaveCount(1);
    const frames = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
    const pad = async (button: number) => {
      for (const on of [true, false]) {
        await page.evaluate(([b, o]) => (window as unknown as { __set: (b: number, on: boolean) => void }).__set(b, o), [button, on] as const);
        await frames();
      }
    };
    if (by === 'controller') {
      await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: navigator.getGamepads()[0] })));
      await frames();
      await pad(5); // the first press only wakes it up
    }
    const down = () => (by === 'keyboard' ? page.keyboard.press('ArrowDown') : pad(13));
    const back = page.getByRole('button', { name: 'Back', exact: true });
    // Right and left turn to the next part and back, wherever you are.
    const [right, left] = by === 'keyboard' ? ['ArrowRight', 'ArrowLeft'] as const : [15, 14] as const;
    const turn = (to: string | number) => (typeof to === 'string' ? page.keyboard.press(to) : pad(to));
    for (const name of ['Modes', 'Story mode', 'The Road', 'Easter eggs', 'Cards and bids']) {
      await turn(right);
      await expect(page.getByRole('tab', { selected: true })).toContainText(name);
    }
    await turn(left);
    await turn(left);
    await expect(plate(page, 'found')).toHaveCount(1);
    // The arrows go from one to the next, and the page comes along; each says where it can be had (D-208). Back stays in sight.
    const at = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset['id'] ?? '');
    for (let i = 0; i < 40 && !['alike', 'found'].includes(await at()); i++) await down();
    if ((await at()) !== 'found') await turn(right);
    await expect(plate(page, 'found'), by).toBeFocused();
    await expect(plate(page, 'found'), by).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.tip-pop'), by).toContainText('The Road');
    await expect(page.locator('.tip-pop'), by).toHaveCount(1);
    await expect(page.getByRole('tab', { selected: true }), by).toContainText('The Road');
    await expect(back, by).toBeInViewport({ ratio: 1 });
    // The first press closes what is open there, the second one the page.
    const out = () => (by === 'keyboard' ? page.keyboard.press('Escape') : pad(1));
    await out();
    await expect(page.locator('.tip-pop'), by).toHaveCount(0);
    await out();
    await expect(page.getByRole('button', { name: /^Story mode/ }), by).toBeVisible();
  }
});

for (const look of ['medieval', 'clockwork']) {
  test(`pointing at an achievement, or tapping it, says where it can be had, and nothing moves; a secret stays one (D-208, ${look})`, async ({ browser }) => {
    for (const [width, height, touch] of [[1366, 768, false], [844, 390, true], [320, 568, true]] as const) {
      const ctx = await profile(browser, {}, { viewport: { width, height }, hasTouch: touch });
      await ctx.addInitScript((l) => localStorage.setItem('jg-look', l), look);
      const page = await newPage(ctx, 1);
      await page.goto(`${server.url}/#achievements`);
      const tip = page.locator('.tip-pop');
      for (const [id, name] of Object.entries(HONOUR_GROUPS)) {
        await part(page, name);
        const lies = () => page.locator('.achievements li[data-id]').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height].map(Math.round).join(); }));
        const before = await lies();
        for (const x of HONOURS.filter((a) => a.group === id)) {
          const it = plate(page, x.id);
          await it.scrollIntoViewIfNeeded();
          if (touch) await it.tap({ position: { x: 20, y: 12 } });
          else { const b = (await it.boundingBox())!; await page.mouse.move(b.x + 9, b.y + 9); await page.mouse.move(b.x + 24, b.y + 16); }
          await expect(tip).toHaveCount(1);
          const words = (await tip.textContent())!;
          const names = await tip.locator('.where li').allTextContents();
          if (x.hint) expect([words, names], x.id).toEqual(['Where?That is a part of the secret.', []]);
          else expect(names, x.id).toEqual(x.where.map((w) => WHERE[w]));
          if (x.when && !x.hint) expect(words, x.id).toContain(x.when);
          const r = (await tip.boundingBox())!;
          expect(r.x >= 0 && r.y >= 0 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1, `${x.id}: all of it in the window`).toBe(true);
          // It lies on others, but not on the one it is about.
          const me = (await it.boundingBox())!;
          expect(r.y >= me.y + me.height - 1 || r.y + r.height <= me.y + 1, `${x.id}: beside it`).toBe(true);
          if (touch) await page.keyboard.press('Escape');
        }
        expect(await lies(), name).toEqual(before);
      }
      await ctx.close();
    }
  });
}

test('what a game brought that you left: the home page says so until you have looked (#36)', async ({ browser }) => {
  const have = { start: 'g:you', zero: 'g:you' };
  const ctx = await profile(browser, { 'jg-achievements': { have, modes: [] }, 'jg-told': ['start'] });
  const page = await newPage(ctx);
  await page.goto(server.url);
  const door = page.getByRole('button', { name: /^Achievements/ });
  await expect(door).toHaveText(/New$/);
  await door.click();
  await expect(page.locator('li[data-id="zero"] .new-tag')).toHaveText('New');
  await expect(page.locator('.achievements li .new-tag')).toHaveCount(1);
  await expect(page.locator('.honour-tabs .new-tag')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(door).toHaveText(/Achievements$/);
});

test('easter eggs: the title, the wall, the magic word and the secret that is poked; each brings its achievement once', { tag: '@quick' }, async ({ browser }) => {
  const ctx = await profile(browser, {}, { viewport: { width: 1280, height: 800 } });
  const page = await newPage(ctx, 1); // they stay for a while
  await page.goto(server.url);
  const title = page.locator('.hero h1');
  for (let i = 0; i < 4; i++) await title.click();
  await expect(guest(page)).toHaveCount(0);
  await title.click();
  await expect(guest(page)).toContainText('That tickles!');
  await expect(guest(page)).toContainText('New achievement');
  // Whoever came goes again with a tap; the second time there is something else to hear, and nothing to win.
  await guest(page).click();
  await expect(guest(page)).toHaveCount(0);
  for (let i = 0; i < 5; i++) await title.click();
  await expect(guest(page)).toContainText('Again?');
  await expect(guest(page)).not.toContainText('New achievement');

  for (let i = 0; i < 3; i++) await page.locator('.tower-left').click({ position: { x: 40, y: 300 } });
  await expect(guest(page)).toContainText('Nobody home');

  // A name is asked for: part of the word is a name like any other, and nothing takes the focus away.
  const name = page.getByLabel('Your name');
  await name.fill('abracadabr');
  await expect(guest(page)).toContainText('Nobody home');
  await name.pressSequentially('a');
  await expect(guest(page)).toContainText('The magic word');
  await expect(name).toBeFocused();

  await page.goto(`${server.url}/#achievements`);
  await expect(counted(page)).toHaveText(`3 of ${ACHIEVEMENTS.length}`);
  await expect(page.locator('.achievements .new-tag')).toHaveCount(0); // told already
  await part(page, 'Easter eggs');
  const secret = plate(page, 'poke');
  await expect(secret).toContainText('Still a secret');
  for (let i = 0; i < 3; i++) await secret.click();
  await expect(guest(page)).toContainText(nameOf('poke'));
  await expect(secret).toHaveClass('yours');
  await expect(counted(page)).toHaveText(`4 of ${ACHIEVEMENTS.length}`);
  expect((await kept(page)).have).toEqual({ tickled: '', knock: '', magic: '', poke: '' });
});

test('easter eggs on a phone: whoever comes out fits, and the wall is above the page', async ({ browser }) => {
  const ctx = await profile(browser, {}, { viewport: { width: 320, height: 568 }, hasTouch: true });
  const page = await newPage(ctx, 1); // they stay for a while
  await page.goto(server.url);
  for (let i = 0; i < 3; i++) await page.locator('.battlements').tap({ position: { x: 100, y: 10 } });
  await expect(guest(page)).toContainText('Nobody home');
  const box = (await guest(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y).toBeGreaterThanOrEqual(0);
  await guest(page).tap();
  await expect(guest(page)).toHaveCount(0);
  for (let i = 0; i < 5; i++) await page.locator('.hero h1').tap();
  await expect(guest(page)).toContainText('That tickles!');
});
