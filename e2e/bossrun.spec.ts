// The boss run (D-134): from the solo page over a win to a loss, reloads, a second window, the smallest phone and the
// keyboard. How a run goes and is kept is tested in apps/web/test/bossrun.test.ts; the controller: controller.spec.ts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, getPlayerView, sortHand } from '@wizard/game-engine';
import type { ClassicClientAction } from '@wizard/shared-types';
import { battleOf, bossOf, nextStep, openFight, startRun, withFight, yourMove } from '../apps/web/src/bossrun.ts';
import type { Fight, Run, Saved } from '../apps/web/src/bossrun.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, setSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const NOTHING: Saved = { run: null, best: null, last: null };
/** A browser profile past the title page, silent and without animations. `seed`: what the next run gets. */
async function profile(browser: Browser, saved: Saved | null, seed = 1, opts: BrowserContextOptions = {}, look = 'medieval'): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript(([saved, seed, look]) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    localStorage.setItem('jg-look', look);
    if (saved && !localStorage.getItem('jg-bossrun')) localStorage.setItem('jg-bossrun', JSON.stringify(saved));
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(a: T) => { (a as unknown as Uint32Array).fill(seed); return a; }) as typeof crypto.getRandomValues;
  }, [saved, seed, look] as const);
  return ctx;
}
async function newPage(ctx: BrowserContext, hash = '#run'): Promise<Page> {
  const page = await ctx.newPage();
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/${hash}`);
  return page;
}

/** What to play here: as a hard bot would, or as badly as possible (every trick bid, the first card played). */
function choice(f: Fight, well: boolean): ClassicClientAction {
  const v = getPlayerView(f.game, YOU_ID);
  if (well) return chooseBotMove(v, 'hard', { rng: createRng(f.run.steps), seen: cardsPlayedThisRound(f.game) })!;
  if (v.phase !== 'bidding') return { type: 'play', cardId: v.legalCardIds[0]! };
  const all: ClassicClientAction = { type: 'bid', bid: v.handSize };
  return yourMove(f, all).ok ? all : { type: 'bid', bid: v.handSize - 1 };
}
/** The battle played to the end; `before`: as it stood before your last move. */
function playOut(run: Run, well: boolean): { end: Fight; before: Fight } {
  let end = openFight(run, 'You');
  let before = end;
  while (!battleOf(end).winner) {
    const next = nextStep(end);
    if (next) { end = next; continue; }
    before = end;
    const r = yourMove(end, choice(end, well));
    if (!r.ok) throw new Error(r.error.message);
    end = r.fight;
  }
  return { end, before };
}
/** A seed with which the first battle is won by playing well, and the second (or `bosses` later) lost by playing badly, without dice. */
const SEED = Array.from({ length: 50 }, (_, i) => i + 1).find((seed) => {
  const first = playOut(startRun(NOTHING, 1, seed), true).end;
  if (first.dice || battleOf(first).winner !== 'you') return false;
  const second = playOut(withFight(NOTHING, first).run!, false).end;
  return !second.dice && battleOf(second).winner === 'boss';
})!;

const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-bossrun') ?? 'null') as Saved);
/** Plays the battle in the page, one move at a time, until it is decided (or `moves` of yours are made). */
async function play(page: Page, well: boolean, moves = Infinity): Promise<void> {
  const result = page.locator('.run-result');
  for (let n = 0; n < moves; n++) {
    const next = page.locator('.next-round-btn');
    const turn = page.locator('.prompt button.bid').or(page.locator('.hand .cardbtn.legal'));
    await expect(result.or(next).or(turn).first()).toBeVisible({ timeout: 30_000 });
    if (await result.isVisible()) return;
    if (await next.isVisible()) { await next.click(); n--; continue; }
    const f = openFight((await kept(page)).run!, 'You');
    if (currentPlayerId(f.game) !== YOU_ID) { n--; continue; }
    const move = choice(f, well);
    if (move.type === 'bid') await page.locator('.prompt').getByRole('button', { name: String(move.bid), exact: true }).click();
    else if (move.type === 'play') await page.locator('.hand .cardbtn').nth(sortHand(getPlayerView(f.game, YOU_ID).hand).findIndex((c) => c.id === move.cardId)).click();
    await expect.poll(async () => { const s = await kept(page); return s.run?.began === f.run.began && s.run.bosses === f.run.bosses && s.run.moves.length <= f.run.moves.length; }, { intervals: [20] }).toBe(false);
  }
}
const panel = (page: Page) => page.getByRole('region', { name: 'Boss run' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('a boss run from the start over a win to a loss: saved after every move, best and last kept, the win counts in the story', async ({ browser }) => {
  const page = await newPage(await profile(browser, null, SEED), '#solo');
  await button(page, 'Start a run').click();
  await expect(page.getByRole('heading', { name: /^Grik/ })).toBeVisible();
  await button(page, 'Fight').click();
  await play(page, true, 3);

  // In the middle of the battle: the Menu says that it is kept, and it is.
  await page.getByRole('button', { name: /Menu$/ }).click();
  await expect(page.getByRole('button', { name: 'Restart battle' })).toHaveCount(0);
  await page.getByRole('button', { name: /Main menu/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Your run is kept.');
  const round = await page.locator('.round').textContent();
  const moves = (await kept(page)).run!.moves;
  await page.reload();
  await expect(page.locator('.round')).toHaveText(round!);
  expect((await kept(page)).run!.moves.slice(0, moves.length)).toEqual(moves);

  await play(page, true);
  await expect(page.locator('.run-result')).toContainText(/Your run: 1 boss, \d+ points/);
  const points = (await kept(page)).run!.points;
  expect(points).toBeGreaterThan(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jg-bosses') ?? '{}').goblin?.stars.medium)).toBeGreaterThan(0);

  // Between two bosses: who is beaten, who comes next, the score. Stop, and go on later.
  await button(page, 'Next boss').click();
  await expect(page.getByRole('heading', { name: /^Wanda/ })).toBeVisible();
  await expect(page.locator('.run-head')).toContainText(`1 boss, ${points} points`);
  await expect(page.getByRole('list', { name: 'Beaten' }).getByRole('img', { name: 'Grik' })).toBeVisible();
  await button(page, 'Stop for today').click();
  await expect(panel(page)).toContainText(`This run: 1 boss, ${points} points`);
  await button(page, 'Continue the run').click();
  await button(page, 'Fight').click();
  await play(page, false);

  await expect(page.locator('.run-result')).toContainText('Your run is over: 1 boss');
  await expect(page.locator('.run-result')).toContainText('Your best run so far.');
  const { run, best, last } = await kept(page);
  expect(run).toBeNull();
  expect(best!.bosses).toBe(1);
  expect(last).toMatchObject(best!);
  // A loss costs the run and nothing in the story.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jg-bosses') ?? '{}').witch)).toBeUndefined();
  // A reload doesn't bring the battle back.
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Grik/ })).toBeVisible();
  await page.goto(`${server.url}/#solo`);
  await expect(panel(page)).toContainText('Best and last: 1 boss');
  await expect(button(page, 'Start a run')).toBeVisible();
});

test('one life: a reload before the last card ends the same way, and a second window can not play on', { tag: '@quick' }, async ({ browser }) => {
  const before = playOut(startRun(NOTHING, 1, SEED + 1), false).before.run;
  const best = { bosses: 4, points: 500 };
  const ctx = await profile(browser, { ...NOTHING, run: before, best });
  const page = await newPage(ctx);
  const other = await newPage(ctx);
  await page.reload();
  await expect(other.locator('.hand .cardbtn.legal').first()).toBeVisible();
  await play(page, false);
  await expect(page.locator('.run-result')).toContainText('Your run is over: 0 bosses');
  await expect(page.locator('.run-result')).toContainText('Your best: 4 bosses, 500 points');

  await other.locator('.hand .cardbtn.legal').first().click();
  await expect(other.getByRole('status').filter({ hasText: 'This run went on in another window.' })).toBeVisible();
  await expect(other.getByRole('heading', { name: /^Grik/ })).toBeVisible();
  expect((await kept(other)).run).toBeNull();

  // A new run in one window, and the other one goes on with the same.
  await button(page, 'New run').click();
  await button(page, 'Fight').click();
  await play(page, true, 1);
  await button(other, 'Fight').click();
  await expect(other.locator('.round')).toBeVisible();
  expect((await kept(other)).run!.moves.length).toBe(1);
  expect((await kept(other)).best).toEqual(best);
});

for (const look of ['medieval', 'clockwork']) {
  test(`boss run on the smallest phone, by touch (${look}): every page fits, and the third win brings its achievement`, async ({ browser }) => {
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => { const f = playOut({ ...startRun(NOTHING, 1, s), bosses: 2, points: 300 }, true).end; return !f.dice && battleOf(f).winner === 'you'; })!;
    const { before } = playOut({ ...startRun(NOTHING, 1, seed), bosses: 2, points: 300 }, true);
    const ctx = await profile(browser, { ...NOTHING, run: { ...before.run, moves: [], steps: 0 } }, 1, { viewport: { width: 320, height: 568 }, hasTouch: true }, look);
    const page = await newPage(ctx, '#solo');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await button(page, 'Continue the run').tap();
    await expect(page.getByRole('list', { name: 'Beaten' }).getByRole('listitem')).toHaveCount(2);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.evaluate((run) => localStorage.setItem('jg-bossrun', JSON.stringify({ run, best: null, last: null })), before.run);
    await button(page, 'Fight').tap();
    await page.setViewportSize({ width: 568, height: 320 }); // at the table a phone lies on its side (D-141)
    await page.locator('.hand .cardbtn.legal').nth(0).waitFor();
    await play(page, true);
    await expect(page.locator('.run-result')).toContainText('Your run: 3 bosses');
    await expect(page.getByRole('region', { name: /^New achievement/ })).toBeVisible();
    expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('jg-achievements') ?? '{}').have))).toContain('run');
    expect(await page.locator('.overlay-panel').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await button(page, 'Next boss').tap();
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.getByRole('list', { name: 'Beaten' }).getByRole('listitem')).toHaveCount(3);
  });
}

for (const older of [false, true]) test(`where nothing can be saved, a run still goes on from boss to boss${older ? ', also over an older save' : ''}`, async ({ browser }) => {
  const ctx = await profile(browser, null, SEED);
  await ctx.addInitScript((older) => {
    const get = Storage.prototype.getItem;
    // Storage that is full, with what was saved before; or no storage at all, as in some private windows.
    if (older) localStorage.setItem('jg-bossrun', JSON.stringify({ run: null, best: { bosses: 4, points: 500 }, last: { bosses: 2, points: 90, began: 1 } }));
    Storage.prototype.setItem = function () { throw new Error('full'); };
    if (!older) Storage.prototype.getItem = function (k) { if (k === 'jg-bossrun') throw new Error('blocked'); return get.call(this, k); };
  }, older);
  const page = await newPage(ctx);
  await button(page, 'Fight').click();
  // Played from the same seed here, because there is nothing to read in the page.
  let f = openFight(startRun(NOTHING, 1, SEED), 'You');
  while (!battleOf(f).winner) {
    const next = nextStep(f);
    if (next) {
      if (f.game.phase === 'roundOver') await page.locator('.next-round-btn').click();
      f = next;
      continue;
    }
    const move = choice(f, true);
    if (move.type === 'bid') await page.locator('.prompt').getByRole('button', { name: String(move.bid), exact: true }).click();
    else if (move.type === 'play') {
      const i = sortHand(getPlayerView(f.game, YOU_ID).hand).findIndex((c) => c.id === move.cardId);
      await expect(page.locator('.hand .cardbtn')).toHaveCount(getPlayerView(f.game, YOU_ID).hand.length);
      await page.locator('.hand .cardbtn').nth(i).click();
    }
    const r = yourMove(f, move);
    if (!r.ok) throw new Error(r.error.message);
    f = r.fight;
  }
  await button(page, 'Next boss').click();
  await button(page, 'Fight').click();
  await expect(page.locator('.battle-bar')).toContainText('Wanda');
  // The page still knows all of it: the run, and the boss beaten in the story as well.
  await page.getByRole('button', { name: /Menu$/ }).click();
  await page.getByRole('button', { name: /Main menu/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /leave/i }).click();
  await page.getByRole('button', { name: 'Play solo' }).click();
  await expect(panel(page)).toContainText('This run: 1 boss');
  await expect(page.getByRole('region', { name: 'Story mode' })).toContainText('1 of 9 beaten');
});

test('boss run by keyboard, with the entrances: a key skips each of them', async ({ browser }) => {
  const { before } = playOut(startRun(NOTHING, 1, SEED), true);
  const ctx = await profile(browser, { ...NOTHING, run: before.run }, 1, { reducedMotion: 'no-preference' });
  const page = await newPage(ctx);
  await page.locator('.hand .cardbtn.legal').first().waitFor();
  await play(page, true);
  await expect(button(page, 'Next boss')).toBeFocused();
  await setSpeed(page, 1);
  await page.keyboard.press('Enter');
  await expect(page.locator('.be')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.be')).toHaveCount(0);
  await expect(button(page, 'Fight')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.vs')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.vs')).toHaveCount(0);
  await expect(page.locator('.round')).toContainText('Round 1');
  expect((await kept(page)).run!.bosses).toBe(1);
});

test('after the nine somebody else is waiting, and beating them all ends the run', async ({ browser }) => {
  const nine = (seed: number, bosses: number): Run => ({ ...startRun(NOTHING, 1, seed), bosses, points: 900 });
  const wins = (bosses: number) => Array.from({ length: 200 }, (_, i) => playOut(nine(i, bosses), true)).find((x) => !x.end.dice && battleOf(x.end).winner === 'you')!;
  const page = await newPage(await profile(browser, { ...NOTHING, run: wins(8).before.run }));
  await play(page, true);
  await button(page, 'Who is there?').click();
  await page.getByRole('button', { name: /^Face/ }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${bossOf({ bosses: 9, points: 0 })!.name}`) })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Beaten' }).getByRole('listitem')).toHaveCount(9);

  const last = await newPage(await profile(browser, { ...NOTHING, run: wins(9).before.run }));
  await play(last, true);
  await expect(last.locator('.run-result')).toContainText('You have beaten them all: 10 bosses');
  await button(last, 'New run').click();
  await expect(last.getByRole('heading', { name: /^Grik/ })).toBeVisible();
});

test('the first win against a boss says which card back it brings, above the points; the next one says nothing', async ({ browser }) => {
  // Against the witch, the second boss, up to the last card that is yours.
  const run = Array.from({ length: 50 }, (_, i) => playOut({ ...startRun(NOTHING, 1, i + 1), bosses: 1, points: 90 }, true)).find((x) => !x.end.dice && battleOf(x.end).winner === 'you')!.before.run;
  for (const beaten of [false, true]) {
    const ctx = await profile(browser, { ...NOTHING, run }, 1, { viewport: { width: 1366, height: 650 } });
    if (beaten) await ctx.addInitScript(() => localStorage.setItem('jg-bosses', JSON.stringify({ witch: { stars: { easy: 1 }, losses: 0 } })));
    const page = await newPage(ctx);
    await play(page, true);
    await expect(page.locator('.run-result')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.battle-end .stars')).toBeInViewport({ ratio: 1 });
    if (beaten) await expect(page.getByText('Night moth')).toHaveCount(0);
    else await expect(page.getByRole('region', { name: /^New/ })).toContainText('New under Theme: ');
    if (!beaten) await expect(page.locator('.new-covers')).toContainText('card back “Night moth”');
  }
});
