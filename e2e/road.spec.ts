// The Road (D-157): from the solo page over a win to a loss, the keepsakes at the table, reloads, a second window, the smallest
// phone and the keyboard. How a run goes and is kept: apps/web/test/road.test.ts; what each keepsake does:
// packages/game-engine/test/road.test.ts; the controller: controller.spec.ts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { DIFFICULTIES, KEEPSAKES, ROAD, ROADS, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, foundBehind, getPlayerView, keepsake, lifeWith, mostOf, roadOrder, roadView, sortHand } from '@wizard/game-engine';
import type { BossId, KeepsakeId, RoadLevel } from '@wizard/game-engine';
import type { ClassicClientAction } from '@wizard/shared-types';
import { NOTHING, atStake, battleOf, biteOf, bossOf, choose, nextStep, offerOf, openFight, sleeping, startRun, withFight, yourMove } from '../apps/web/src/road.ts';
import type { Fight, RoadMove, Run, Saved } from '../apps/web/src/road.ts';
import { big } from '../apps/web/src/numbers.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, setSpeed, stopAt } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

/** A browser profile past the title page, silent and without animations. `seed`: what the next run gets. */
async function profile(browser: Browser, saved: Saved | null, seed = 1, opts: BrowserContextOptions = {}, look = 'medieval'): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript(([saved, seed, look]) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    localStorage.setItem('jg-look', look);
    if (saved && !localStorage.getItem('jg-road')) localStorage.setItem('jg-road', JSON.stringify(saved));
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(a: T) => { (a as unknown as Uint32Array).fill(seed); return a; }) as typeof crypto.getRandomValues;
  }, [saved, seed, look] as const);
  return ctx;
}
async function newPage(ctx: BrowserContext, hash = '#road'): Promise<Page> {
  const page = await ctx.newPage();
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/${hash}`);
  return page;
}

/** What to play here: as a hard bot would, or as badly as possible (every trick bid, the first card played). Keepsakes are left in the bag. */
function choice(f: Fight, well: boolean): ClassicClientAction {
  const v = roadView(getPlayerView(f.game, YOU_ID), f.game, f.run.kit, f.spied);
  if (v.phase === 'adjustBids') return { type: 'skipAdjust' };
  if (v.phase === 'duel') return { type: 'callCoin', side: 'crown' };
  if (well) {
    const move = chooseBotMove(v, 'hard', { rng: createRng(f.run.steps), seen: cardsPlayedThisRound(f.game) })!;
    return move.type === 'bid' ? { type: 'bid', bid: move.bid } : move; // no side bets: they take more than one click
  }
  if (v.phase !== 'bidding') return { type: 'play', cardId: v.legalCardIds[0]! };
  const all: ClassicClientAction = { type: 'bid', bid: v.tricks };
  return yourMove(f, all).ok ? all : { type: 'bid', bid: v.tricks - 1 };
}
/** The fight played to the end, or until `stop`; `before`: as it stood before your last move. */
function playOut(run: Run, well: boolean, stop: (f: Fight) => boolean = () => false): { end: Fight; before: Fight } {
  let end = openFight(run, 'You');
  let before = end;
  while (!battleOf(end).winner && !stop(end)) {
    const next = nextStep(end);
    if (next) { end = next; continue; }
    before = end;
    const move: RoadMove = battleOf(end).lastChance ? { type: 'take' } : choice(end, well);
    const r = yourMove(end, move);
    if (!r.ok) throw new Error(r.error.message);
    end = r.fight;
  }
  return { end, before };
}
/** A run at the beginning of a fight, with this in the bag. */
const ready = (seed: number, more: Partial<Run> = {}): Run => { const r = startRun(NOTHING, 1, seed, more.level ?? 'medium'); return { ...r, picked: (more.bosses ?? 0) + 1, ...more, life: more.life ?? lifeWith(more.kit ?? []) }; };
/** The first seed for which this is true. */
const seedFor = (is: (seed: number) => boolean): number => { const seed = Array.from({ length: 400 }, (_, i) => i + 1).find(is); if (!seed) throw new Error('no such run among 400'); return seed; };
/** The first choice, always the first of the three, on the road that is ticked for somebody new. */
const setOut = (seed: number, level: RoadLevel = 'easy'): Run => { const r = startRun(NOTHING, 1, seed, level); return choose(r, offerOf(r)[0]!); };
/** The first fight is won by playing well, the second lost by playing badly, both without a coin toss and without anything to use. */
const SEED = seedFor((seed) => {
  if (keepsake(offerOf(startRun(NOTHING, 1, seed, 'easy'))[0]!).use) return false;
  const first = playOut(setOut(seed), true).end;
  if (first.drawn || battleOf(first).winner !== 'you') return false;
  const next = withFight(NOTHING, first).run!;
  if (keepsake(offerOf(next)[1]!).use) return false;
  const second = playOut(choose(next, offerOf(next)[1]!), false).end;
  return !second.drawn && battleOf(second).winner === 'boss';
});

const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-road') ?? 'null') as Saved);
/** Plays the fight in the page, one move at a time, until it is decided (or `moves` of yours are made). */
async function play(page: Page, well: boolean, moves = Infinity): Promise<void> {
  const result = page.locator('.run-result');
  for (let n = 0; n < moves; n++) {
    const next = page.locator('.next-round-btn');
    const turn = page.locator('.prompt button.bid').or(page.locator('.hand .cardbtn.legal')).or(page.getByRole('button', { name: /^Decline/ }));
    await expect(result.or(next).or(turn).first()).toBeVisible({ timeout: 30_000 });
    if (await result.isVisible()) return;
    if (await next.isVisible()) { await next.click(); n--; continue; }
    const f = openFight((await kept(page)).run!, 'You');
    if (currentPlayerId(f.game) !== YOU_ID) { n--; continue; }
    const move = choice(f, well);
    if (move.type === 'bid') await page.locator('.prompt').getByRole('button', { name: String(move.bid), exact: true }).click();
    else if (move.type === 'play') await page.locator('.hand .cardbtn').nth(sortHand(getPlayerView(f.game, YOU_ID).hand).findIndex((c) => c.id === move.cardId)).click();
    else if (move.type === 'skipAdjust') await page.getByRole('button', { name: /^Decline/ }).click();
    await expect.poll(async () => { const s = await kept(page); return s.run?.began === f.run.began && s.run.bosses === f.run.bosses && s.run.moves.length <= f.run.moves.length; }, { intervals: [20] }).toBe(false);
  }
}
/** Its line on the home page (D-207). */
const line = (page: Page) => page.getByRole('button', { name: /^The Road/ });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const offers = (page: Page) => page.locator('.offer');
const bag = (page: Page) => page.getByRole('list', { name: 'What you carry' });

test('from the home page over a win to a loss: a keepsake before every fight, saved after every move, best and last kept', { tag: '@quick' }, async ({ browser }) => {
  const page = await newPage(await profile(browser, null, SEED), '');
  await expect(line(page)).toContainText('Up to 15 bosses, one life');
  await line(page).click();
  // Four roads, and for somebody new the shortest is ticked. Before anything has happened one can go back to them.
  const road = (name: string) => page.getByRole('radio', { name: new RegExp(`^${name}, \\d+ bosses`) });
  await expect(road('Easy')).toBeChecked();
  await road('Challenge').click();
  await expect(road('Challenge')).toBeChecked();
  await button(page, 'Set out').click();
  await expect(page.getByRole('list', { name: 'Challenge: 0 of 15 bosses beaten' })).toBeVisible();
  await button(page, 'Back').click();
  await expect(road('Challenge')).toBeChecked();
  await road('Easy').click();
  await button(page, 'Set out').click();
  await expect(offers(page)).toHaveCount(3);
  await expect(button(page, /^Rest instead/)).toHaveCount(0); // nobody is tired yet
  const [first] = offerOf(startRun(NOTHING, 1, SEED, 'easy'));
  const { name, gain, when, tale } = keepsake(first!);
  for (const words of [name, gain, when, tale]) await expect(offers(page).first()).toContainText(words);
  expect(await offers(page).locator('.thing').evaluateAll((all) => all.map((i) => (i as HTMLImageElement).naturalWidth))).toEqual([44, 44, 44]);
  await offers(page).first().click();
  await expect(bag(page).getByRole('button', { name: keepsake(first!).name })).toBeVisible();
  await button(page, 'Fight').click();
  await play(page, true, 2);

  // In the middle of the fight: the Menu says that it is kept, and it is.
  await page.getByRole('button', { name: /Menu$/ }).click();
  await expect(page.getByRole('button', { name: 'Restart battle' })).toHaveCount(0);
  await page.getByRole('button', { name: /Main menu/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Your run is kept.');
  const { moves } = (await kept(page)).run!;
  await page.reload();
  await expect(page.locator('.round')).toBeVisible();
  expect((await kept(page)).run!.moves.slice(0, moves.length)).toEqual(moves);

  await play(page, true);
  await expect(page.locator('.run-result')).toContainText(/So far: 1 of 6 bosses, \d+ points/);
  const run = (await kept(page)).run!;
  // Another boss than the one of the story, so it doesn't count there.
  expect(await page.evaluate(() => localStorage.getItem('jg-story'))).toBeNull();
  await button(page, 'Choose a keepsake').click();
  await expect(page.locator('.life-line')).toContainText(`${run.life} of ${lifeWith(run.kit)} life`);
  await expect(page.getByRole('list', { name: 'Easy: 1 of 6 bosses beaten' }).locator('.beaten')).toHaveCount(1);

  // Stop, and go on later: the same three.
  const three = await offers(page).allTextContents();
  await button(page, 'Stop for today').click();
  await expect(line(page)).toContainText('On the way: 1 of 6 bosses');
  await line(page).click();
  await expect(offers(page)).toHaveCount(3);
  expect(await offers(page).allTextContents()).toEqual(three);
  await offers(page).nth(1).click();
  await button(page, 'Fight').click();
  await play(page, false);

  await expect(page.locator('.run-result')).toContainText('Your road ends here: 1 of 6 bosses');
  await expect(page.locator('.run-result')).toContainText('Your best on Easy so far.');
  const after = await kept(page);
  expect(after.run).toBeNull();
  expect(after.last).toMatchObject(after.best.easy!);
  await page.goto(server.url);
  await expect(line(page)).toContainText('Your best on Easy: 1 of 6 bosses');
});

test('what you use yourself: the Spyglass, a swapped card, one more trick, and new cards for everybody', async ({ browser }) => {
  const kit: KeepsakeId[] = ['spyglass', 'sleeve', 'thoughts', 'sand', 'crown', 'fingers'];
  // Somebody else leads the first trick, so that your bid can still be changed after the others have begun. (Against Grik, who has no rule of his own.)
  const seed = seedFor((s) => { if (bossOf(ready(s))!.id !== 'goblin') return false; const f = playOut(ready(s, { kit }), true, (x) => x.game.phase === 'playing' && currentPlayerId(x.game) === YOU_ID && !x.game.completedTricks.length).end; return f.game.currentTrick.length > 0 && f.game.bids[YOU_ID]! < 3; });
  const page = await newPage(await profile(browser, { ...NOTHING, run: ready(seed, { kit }) }));
  await button(page, 'Fight').click();
  await page.locator('.prompt button.bid:enabled').first().waitFor();
  const now = async () => openFight((await kept(page)).run!, 'You');

  // The Crown lies in your hand, and the dialog doesn't take it.
  await expect(page.locator('.hand').getByRole('button', { name: /^The Crown/ })).toBeVisible();
  await button(page, 'Wide Sleeve').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: /^The Crown/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button(page, 'Wide Sleeve')).toBeEnabled();

  const before = (await now()).game.hands[YOU_ID]!.map((c) => c.id);
  await button(page, 'Wide Sleeve').click();
  await dialog.locator('.cardbtn:enabled').first().click();
  await expect(button(page, 'Wide Sleeve, used')).toBeDisabled();
  expect((await now()).game.hands[YOU_ID]!.filter((c) => !before.includes(c.id))).toHaveLength(1);

  await button(page, 'Handful of Sand').click();
  await expect(button(page, 'Handful of Sand, used')).toBeDisabled();
  expect((await now()).game.hands[YOU_ID]!.filter((c) => before.includes(c.id) && c.id !== 'crown').length).toBeLessThan(2);
  await page.locator('.prompt button.bid:enabled').first().waitFor({ timeout: 30_000 });

  await button(page, 'Spyglass').click();
  const { game } = await now();
  const boss = game.players.find((p) => p.id === 'boss')!;
  await dialog.getByRole('button', { name: boss.name }).click();
  await expect(page.locator('.seat[data-seat="boss"] .seat-hidden .mcard')).toHaveCount(3);
  await expect(page.locator('.seat[data-seat="boss"] .seat-hidden')).toHaveAttribute('aria-label', `${boss.name} holds:`);

  await page.locator('.prompt button.bid[data-n="1"]').click();
  await expect(button(page, 'Second Thoughts')).toBeEnabled({ timeout: 30_000 });
  await button(page, 'Second Thoughts').click();
  await dialog.getByRole('button', { name: 'One more: 2' }).click();
  await expect(page.locator('.bar .bid-meter, .topbar').first()).toContainText(/Bids/);
  expect((await now()).game.bids[YOU_ID]).toBe(2);
  await expect(button(page, 'Spyglass, used')).toBeDisabled();
  // After a reload everything is as it was: used, seen, changed.
  await page.reload();
  await expect(button(page, 'Second Thoughts, used')).toBeDisabled();
  await expect(page.locator('.seat[data-seat="boss"] .seat-hidden .mcard').first()).toBeVisible();
  expect((await now()).game.bids[YOU_ID]).toBe(2);

  // In the next round it can look at somebody else (D-176).
  while ((await now()).game.round === 1) await play(page, false, 1);
  await expect(page.locator('.seat .seat-hidden')).toHaveCount(0);
  await button(page, 'Spyglass').click();
  const other = game.players.find((p) => p.id === 'guest1')!;
  await dialog.getByRole('button', { name: other.name }).click();
  await expect(page.locator('.seat .seat-hidden')).toHaveCount(1);
  await expect(page.locator('.seat[data-seat="guest1"] .seat-hidden')).toHaveAttribute('aria-label', `${other.name} holds:`);
});

test('after a round: the coin and the hourglass can turn the last one, and giving up is final', async ({ browser }) => {
  const kit: KeepsakeId[] = ['coin', 'hourglass'];
  // Badly played with little life: this round would be the last.
  const run = ready(seedFor((s) => battleOf(playOut(ready(s, { kit, life: 12 }), false, (f) => battleOf(f).lastChance).end).lastChance), { kit, life: 12 });
  const { before, end } = playOut(run, false, (f) => battleOf(f).lastChance);
  const saved: Saved = { ...NOTHING, run: before.run };
  const last = async () => {
    const page = await newPage(await profile(browser, saved));
    await play(page, false, 1);
    await expect(page.locator('.last-chance')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.next-round-btn')).toHaveCount(0);
    return page;
  };
  const glass = await last();
  await button(glass, 'It never happened').click();
  await expect(glass.locator('.coin-says')).toHaveText('This round never happened.');
  await expect(glass.locator('.life.you .life-num')).toContainText('12');
  await expect(glass.locator('.next-round-btn')).toBeVisible();

  const coin = await last();
  await button(coin, /^Double or nothing/).click();
  // What is at stake, and a way back.
  const stage = coin.getByRole('dialog', { name: 'Double or nothing' });
  await expect(stage.locator('.bet-sum')).toHaveText(['0', `−${2 * atStake(end).hurt}`]);
  await expect(stage).toContainText('The end of your road');
  await stage.getByRole('button', { name: 'Not yet' }).click();
  await expect(stage).toHaveCount(0);
  expect((await kept(coin)).run!.moves).toHaveLength(end.run.moves.length);
  await button(coin, /^Double or nothing/).click();
  await stage.getByRole('button', { name: 'Toss the coin' }).click();
  await expect(coin.locator('.coin-stage')).toHaveCount(0, { timeout: 20_000 });
  const says = coin.locator('.coin-says');
  const f = openFight((await kept(coin)).run ?? before.run, 'You');
  if (f.rounds.at(-1)?.coin === 'nothing') await expect(says).toContainText('Nothing!');
  else await expect(says).toContainText('Double.');

  const page = await last();
  await button(page, 'Give up').click();
  await expect(page.locator('.run-result')).toContainText('Your road ends here');
  expect((await kept(page)).run).toBeNull();
});

test('after the coin the results still add up to both lives: what was not lost feeds nobody, and what fits in again counts', async ({ browser }) => {
  // The Lich drains what your missed bid costs you: nothing, if the coin says so.
  const nearLich = { kit: ['coin'] as KeepsakeId[], bosses: 6, life: 150 };
  // Herbs with all your life left: after the double more of them fits in.
  const healthy = { kit: ['coin', 'herbs', 'herbs', 'herbs'] as KeepsakeId[], life: 150 };
  const at = (s: number, more: Partial<Run>) => {
    const { end } = playOut(ready(s, more), false, (f) => f.rounds.length > 0);
    const tossed = battleOf(end).can.includes('coin') ? yourMove(end, { type: 'coin' }) : null;
    return { end, after: tossed?.ok ? tossed.fight : null };
  };
  const fell = (s: number, more: Partial<Run>, how: 'double' | 'nothing') => { const { after } = at(s, more); return after?.rounds.length === 1 && after.rounds[0]!.coin === how ? battleOf(after) : null; };
  const drained = seedFor((s) => bossOf(ready(s, nearLich))!.id === 'lich' && !!fell(s, nearLich, 'nothing')?.blows[0]!.healed);
  const mended = seedFor((s) => { const b = fell(s, healthy, 'double'); return !!b && b.blows[0]!.mended < 12 && b.you > 0 && b.you - 150 + 2 * b.blows[0]!.toYou === 12; });
  for (const [seed, more] of [[drained, nearLich], [mended, healthy]] as const) {
    const { end, after } = at(seed, more);
    const b = battleOf(after!);
    const page = await newPage(await profile(browser, { ...NOTHING, run: end.run }));
    if (more === nearLich) await expect(page.locator('.battle-damage')).toContainText('drained');
    await button(page, /^Double or nothing/).click();
    await button(page, 'Toss the coin').click();
    await expect(page.locator('.coin-says')).toBeVisible();
    await expect(page.locator('.life.you .life-num')).toContainText(`${b.you} / `);
    await expect(page.locator('.life.boss .life-num')).toContainText(`${b.boss} / `);
    if (more === nearLich) await expect(page.locator('.battle-damage')).not.toContainText('drained');
    else await expect(page.locator('.battle-damage')).toContainText('+12 life');
  }
});

test('with a candle left it is not the end: the words say so, and what it did stands there, also after the coin', async ({ browser }) => {
  const kit: KeepsakeId[] = ['coin', 'candle'];
  const hit = (s: number) => playOut(ready(s, { kit, life: 12 }), false, (f) => battleOf(f).lastChance).end;
  const run = hit(seedFor((s) => {
    const end = hit(s);
    const r = battleOf(end).lastChance && yourMove(end, { type: 'coin' });
    return !!r && r.ok && r.fight.rounds.at(-1)!.coin === 'double';
  })).run;
  const page = await newPage(await profile(browser, { ...NOTHING, run }));
  await expect(page.locator('.last-chance')).toContainText('a candle is left to burn');
  await expect(button(page, 'Give up')).toHaveCount(0);
  await button(page, /^Double or nothing/).click();
  const stage = page.getByRole('dialog', { name: 'Double or nothing' });
  await expect(stage).not.toContainText('The end of your road');
  await stage.getByRole('button', { name: 'Toss the coin' }).click();
  await expect(page.locator('.deeds')).toContainText('you go on with 75', { timeout: 20_000 });
  await expect(page.locator('.life.you .life-num')).toContainText('75');
  const other = await newPage(await profile(browser, { ...NOTHING, run }));
  await button(other, 'Let a candle burn').click();
  await expect(other.locator('.deeds')).toContainText('you go on with 75');
  await expect(other.locator('.next-round-btn')).toBeVisible();
  // The candle is one line more: the damage was added up before.
  await expect(other.locator('.sum.adding')).toHaveCount(0);
});

test('however long the road is, the page before a fight stays on its paper', async ({ browser }) => {
  for (const [width, height] of [[1366, 768], [1366, 625], [1280, 720], [1024, 768], [844, 390]] as const) {
    for (const level of ['medium', 'challenge'] as const) {
      // Somebody's very first choice, a later one, and the boss's page.
      for (const [picked, bosses] of [[0, 0], [2, 2], [1, 0]] as const) {
        const run: Run = { ...startRun(NOTHING, 1, 7, level), picked, bosses, kit: picked ? ['salt'] : [] };
        const ctx = await profile(browser, { ...NOTHING, run }, 1, { viewport: { width, height } });
        const page = await newPage(ctx);
        await expect(page.locator('.way')).toBeVisible();
        const over = await page.locator('.setup').evaluate((box) => {
          const { left, right } = box.getBoundingClientRect();
          return [...box.querySelectorAll('.way li, .life-line, .offer, h1, .jester-says')].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && (r.right > right + 1 || r.left < left - 1);
          }).map((e) => e.className || e.tagName);
        });
        expect(over, `${level}, ${width} × ${height}, ${picked} taken`).toEqual([]);
        await ctx.close();
      }
    }
  }
});

test('from one offer to the next and off the cards: no picture lands a second time', async ({ browser }) => {
  const page = await newPage(await profile(browser, { ...NOTHING, run: startRun(NOTHING, 1, 7, 'easy') }, 1, { reducedMotion: 'no-preference' }));
  await expect(offers(page)).toHaveCount(3);
  await page.evaluate(async () => { await Promise.all(document.getAnimations().filter((a) => a.effect!.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))); });
  // From now on every animation that begins is written down, and how much of each picture is to be seen.
  await page.evaluate(() => {
    const w = window as unknown as { began: string[]; faint: number };
    Object.assign(w, { began: [], faint: 1 });
    document.addEventListener('animationstart', (e) => w.began.push(e.animationName));
    const look = () => { for (const t of document.querySelectorAll('.offer .thing')) w.faint = Math.min(w.faint, Number(getComputedStyle(t).opacity)); requestAnimationFrame(look); };
    look();
  });
  for (const i of [0, 1, 2, 1]) { await offers(page).nth(i).hover(); await page.waitForTimeout(150); }
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  const { began, faint } = await page.evaluate(() => { const { began, faint } = window as unknown as { began: string[]; faint: number }; return { began, faint }; });
  expect(began).toContain('thing-hops'); // it does hop under the mouse
  expect(began.filter((a) => a.startsWith('thing-lands'))).toEqual([]);
  expect(faint).toBe(1);
});

test('an offer that rises under the mouse stays up, also with the mouse on its lowest edge', async ({ browser }) => {
  const page = await newPage(await profile(browser, { ...NOTHING, run: startRun(NOTHING, 1, 7, 'easy') }, 1, { reducedMotion: 'no-preference' }));
  const offer = page.locator('button.offer').first();
  await expect(offer).toBeVisible();
  await offer.evaluate(async (e) => { await Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)); });
  const { x, y, width, height } = (await offer.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height - 2);
  // It rises once: from then on it is in the same place in every picture.
  const places = await offer.evaluate(async (e) => {
    const seen: number[] = [];
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      seen.push(Math.round(e.getBoundingClientRect().top));
    }
    return seen;
  });
  expect([...new Set(places.slice(5))]).toEqual([Math.round(y - 5)]);
});

test('the coin as everybody sees it: it falls the way it was decided, a reload in the air changes nothing, and Space ends the show', async ({ browser }) => {
  const kit: KeepsakeId[] = ['coin'];
  const hit = (s: number) => { const { end } = playOut(ready(s, { kit, life: 150 }), false, (f) => battleOf(f).can.includes('coin')); return { end, tossed: yourMove(end, { type: 'coin' }) }; };
  for (const fall of ['nothing', 'double'] as const) {
    const { end } = hit(seedFor((s) => { const { end, tossed } = hit(s); return battleOf(end).can.includes('coin') && tossed.ok && tossed.fight.rounds.at(-1)!.coin === fall; }));
    const page = await newPage(await profile(browser, { ...NOTHING, run: end.run }, 1, { reducedMotion: 'no-preference' }));
    await button(page, /^Double or nothing/).click();
    await setSpeed(page, 1);
    await page.getByRole('button', { name: 'Toss the coin' }).click();
    await expect(page.locator('.coin-stage.tossed')).toBeVisible();
    // Behind the stage nothing gives it away: the life bar still shows what it was.
    expect(await page.locator('.life.you .life-num').textContent()).toContain(String(battleOf(end).you));
    if (fall === 'double') {
      await page.reload();
      await expect(page.locator('.coin-says')).toContainText('Double.');
      await expect(page.locator('.coin-stage')).toHaveCount(0);
      continue;
    }
    await page.waitForTimeout(400);
    await page.keyboard.press('Space');
    await expect(page.locator('.coin-stage.fell.good .coin-title')).toHaveText('Nothing!', { timeout: 1_500 });
    await expect(page.locator('.coin-half.won')).toContainText('Crown');
    await expect(page.locator('.coin-says')).toContainText('Nothing!');
    await expect(page.locator('.life.you .life-num')).toContainText(String(atStake(end).nothing));
  }
});

test('a drawn fight: it is called a draw, also aloud, and nothing on the page tells how it ends before the coin lies', async ({ browser }) => {
  const drawn = (s: number) => playOut(ready(s, { life: 10 }), true, (f) => f.drawn).end;
  const { run } = drawn(seedFor((s) => { const f = drawn(s); return f.drawn && !battleOf(f).winner; }));
  const page = await newPage(await profile(browser, { ...NOTHING, run }, 1, { reducedMotion: 'no-preference' }));
  await button(page, 'Crown').waitFor({ timeout: 30_000 });
  await expect(page.getByRole('log')).toContainText('A draw! The coin decides between you and ');
  await expect(page.getByRole('log')).not.toContainText('first place');
  await setSpeed(page, 1);
  await button(page, 'Crown').click();
  await expect(page.locator('.coin-stage.tossed')).toBeVisible();
  await expect(page.locator('.battle-end')).toHaveCount(0);
  await expect(page.locator('.battle-end')).toBeVisible();
  await expect(page.locator('.ribbon')).toContainText('by the coin');
});

test('one life: a reload before the last card ends the same way, and a second window can not play on', async ({ browser }) => {
  const before = playOut(ready(SEED + 1, { life: 20 }), false).before.run;
  const best = { medium: { bosses: 4, points: 0, damage: 500 } };
  const ctx = await profile(browser, { ...NOTHING, run: before, best });
  const page = await newPage(ctx);
  const other = await newPage(ctx);
  await page.reload();
  await expect(other.locator('.hand .cardbtn.legal').first()).toBeVisible();
  await play(page, false);
  await expect(page.locator('.run-result')).toContainText('Your road ends here: 0 of 9 bosses');
  await expect(page.locator('.run-result')).toContainText('Your best on Medium: 4 of 9 bosses, 500 damage');

  await other.locator('.hand .cardbtn.legal').first().click();
  await expect(other.getByRole('status').filter({ hasText: 'This run went on in another window.' })).toBeVisible();
  await expect(button(other, 'Set out')).toBeVisible();
  expect((await kept(other)).run).toBeNull();

  // A new run in one window; the other one notices, and doesn't begin a second one or choose twice.
  await button(page, 'New run').click();
  await button(page, 'Set out').click();
  await button(other, 'Set out').click();
  await expect(other.getByRole('status').filter({ hasText: 'This run went on in another window.' })).toBeVisible();
  await offers(page).first().click();
  await offers(other).nth(1).click();
  await expect(button(other, 'Fight')).toBeVisible();
  expect((await kept(other)).run!.kit).toHaveLength(1);
  expect((await kept(other)).best).toEqual(best);
});

for (const look of ['medieval', 'clockwork']) {
  test(`the Road on the smallest phone, by touch (${look}): every page fits, and the third win brings its achievement`, async ({ browser }) => {
    // Eleven things in the bag, four of them to use: more than anybody has after two bosses.
    const kit: KeepsakeId[] = ['heart', 'purse', 'soup', 'net', 'beads', 'salt', 'hat', 'spyglass', 'sleeve', 'thoughts', 'sand'];
    const more = { kit, bosses: 2, damage: 300 };
    const seed = seedFor((s) => { const f = playOut(ready(s, more), true).end; return !f.drawn && f.rounds.length < 5 && battleOf(f).winner === 'you'; });
    const { before } = playOut(ready(seed, more), true);
    const ctx = await profile(browser, { ...NOTHING, run: { ...before.run, moves: [], steps: 0 } }, 1, { viewport: { width: 320, height: 568 }, hasTouch: true }, look);
    const page = await newPage(ctx, '');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await line(page).tap();
    await expect(page.locator('.way .beaten')).toHaveCount(2);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 568, height: 320 }); // at the table a phone lies on its side (D-141)
    await button(page, 'Fight').tap();
    await page.locator('.prompt button.bid:enabled').first().waitFor();
    // What you carry and what you can use: all of it in sight, big enough to tap, and nothing lies on your cards or the bids.
    const box = (sel: string) => page.locator(sel).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, right: r.right, bottom: r.bottom }; }));
    const cards = await box('.hand .cardbtn');
    const bids = await box('.prompt button.bid');
    const [keeps, powers] = [await box('.keep'), await box('.power')];
    expect(keeps).toHaveLength(7);
    expect(powers).toHaveLength(4);
    for (const b of [...keeps, ...powers]) {
      expect(b.x >= 0 && b.right <= 568 && b.bottom <= 320, JSON.stringify(b)).toBe(true);
      for (const c of [...cards, ...bids]) expect(b.right <= c.x + 1 || b.x >= c.right - 1 || b.bottom <= c.y + 1 || b.y >= c.bottom - 1, JSON.stringify([b, c])).toBe(true);
    }
    for (const b of powers) expect(b.right - b.x).toBeGreaterThanOrEqual(36);
    await page.evaluate((run) => localStorage.setItem('jg-road', JSON.stringify({ run, best: {}, last: null })), before.run);
    await page.reload();
    await page.locator('.hand .cardbtn.legal').first().waitFor();
    await play(page, true);
    await expect(page.locator('.run-result')).toContainText('So far: 3 of 9 bosses');
    await expect(page.getByRole('region', { name: /^New achievement/ })).toBeVisible();
    expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('jg-achievements') ?? '{}').have))).toContain('run');
    expect(await page.locator('.overlay-panel').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await button(page, 'To the treasure').tap();
    for (const [width, height] of [[568, 320], [320, 568]] as const) {
      await page.setViewportSize({ width, height });
      await expect(offers(page)).toHaveCount(3);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await expect(offers(page).first()).toBeInViewport({ ratio: 0.99 });
    }
    await expect(page.getByRole('heading', { name: 'A treasure' })).toBeVisible();
  });
}

for (const [w, h] of [[1366, 768], [1366, 625], [844, 390], [667, 331]] as const) {
  test(`seven cards and a full bag at ${w} x ${h}: nothing lies on the cards, the bids or the plates`, async ({ browser }) => {
    const kit: KeepsakeId[] = ['heart', 'purse', 'soup', 'net', 'beads', 'salt', 'coat', 'crown', 'magpie', 'hat', 'spyglass', 'sleeve', 'thoughts', 'sand', 'fingers'];
    // The fifth round, on your turn to bid; a boss without a rule of its own.
    const at = (f: Fight) => f.game.round === 5 && f.game.phase === 'bidding' && currentPlayerId(f.game) === YOU_ID;
    const seed = seedFor((s) => { const r = ready(s, { kit, bosses: 6, life: 190 }); const f = playOut(r, true, at).end; return at(f); });
    const { end } = playOut(ready(seed, { kit, bosses: 6, life: 190 }), true, at);
    const page = await newPage(await profile(browser, { ...NOTHING, run: end.run }, 1, { viewport: { width: w, height: h }, hasTouch: h < 500 }));
    await expect(page.locator('.hand .cardbtn')).toHaveCount(7);
    await page.locator('.prompt button.bid:enabled').first().waitFor();
    const over = await page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const mine = [...document.querySelectorAll('.keep, .power')];
      const others = [...document.querySelectorAll('.hand .cardbtn, .prompt button, .action-main h2, .seat')];
      return mine.flatMap((m) => others.filter((o) => { const [a, b] = [box(m), box(o)]; return a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1; }).map((o) => `${m.className} on ${o.className || o.textContent}`));
    });
    expect(over).toEqual([]);
    for (const b of await page.locator('.keep, .power').all()) await expect(b).toBeInViewport({ ratio: 0.99 });
  });
}

for (const older of [false, true]) test(`where nothing can be saved, a run still goes on from boss to boss${older ? ', also over an older save' : ''}`, async ({ browser }) => {
  const ctx = await profile(browser, null, SEED);
  await ctx.addInitScript((older) => {
    const get = Storage.prototype.getItem;
    // Storage that is full, with what was saved before; or no storage at all, as in some private windows.
    if (older) localStorage.setItem('jg-road', JSON.stringify({ run: null, best: { bosses: 4, damage: 500 }, last: { bosses: 2, damage: 90, began: 1 } }));
    Storage.prototype.setItem = function () { throw new Error('full'); };
    if (!older) Storage.prototype.getItem = function (k) { if (k === 'jg-road') throw new Error('blocked'); return get.call(this, k); };
  }, older);
  const page = await newPage(ctx);
  await button(page, 'Set out').click();
  await offers(page).first().click();
  await button(page, 'Fight').click();
  // Nobody is told that it is saved (#36).
  await page.getByRole('button', { name: /Menu$/ }).click();
  await page.getByRole('button', { name: /Main menu/ }).click();
  await expect(page.getByRole('dialog')).toContainText("Your run is kept as long as this page stays open. This browser doesn't save anything.");
  await button(page, 'Keep playing').click();
  // Played from the same seed here, because there is nothing to read in the page.
  let f = openFight(setOut(SEED, older ? 'medium' : 'easy'), 'You');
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
      // Buttons only: under Vesper's gaze some cards lie face down until the last bid is in, and those are no buttons yet.
      const cards = page.locator('.hand button.cardbtn');
      await expect(cards).toHaveCount(getPlayerView(f.game, YOU_ID).hand.length);
      await cards.nth(i).click();
    } else if (move.type === 'skipAdjust') await page.getByRole('button', { name: /^Decline/ }).click();
    const r = yourMove(f, move);
    if (!r.ok) throw new Error(r.error.message);
    f = r.fight;
  }
  await button(page, 'Choose a keepsake').click();
  await offers(page).first().click();
  await button(page, 'Fight').click();
  await expect(page.locator('.battle-bar')).toBeVisible();
  // The page still knows all of it.
  await page.getByRole('button', { name: /Menu$/ }).click();
  await page.getByRole('button', { name: /Main menu/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /leave/i }).click();
  await expect(line(page)).toContainText(older ? 'On the way: 1 of 9 bosses' : 'On the way: 1 of 6 bosses');
});

test('by keyboard, with the entrances: a key skips each of them, P goes from one thing you can use to the next', async ({ browser }) => {
  const kit: KeepsakeId[] = ['sand', 'sleeve'];
  const seed = seedFor((s) => { const f = playOut(ready(s, { kit }), true).end; return !f.drawn && battleOf(f).winner === 'you'; });
  const { before } = playOut(ready(seed, { kit }), true);
  const page = await newPage(await profile(browser, { ...NOTHING, run: before.run }, 1, { reducedMotion: 'no-preference' }));
  await page.locator('.hand .cardbtn.legal').first().waitFor();
  await play(page, true);
  await expect(button(page, 'Choose a keepsake')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(offers(page).first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(offers(page).nth(1)).toBeFocused();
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
  await setSpeed(page, SKIP);
  await expect(page.locator('.prompt button.bid:enabled').first()).toBeFocused({ timeout: 30_000 });
  await page.keyboard.press('p');
  await expect(button(page, 'Handful of Sand')).toBeFocused();
  await page.keyboard.press('p');
  await expect(button(page, 'Wide Sleeve')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('1');
  await expect(page.locator('.prompt button.bid[data-n="1"]')).toBeFocused();
});

test('start over (D-159): from the page before a fight, from the Menu during one, with the R key; it asks first, and the run counts', { tag: '@quick' }, async ({ browser }) => {
  const { before } = playOut(ready(SEED), true);
  const run = { ...before.run, bosses: 2, picked: 2, damage: 150, moves: [], steps: 0 };
  const page = await newPage(await profile(browser, { ...NOTHING, run }));
  const dialog = page.getByRole('dialog', { name: 'Start the Road over?' });
  // Between two fights. "Keep going" changes nothing.
  await button(page, 'Start over').click();
  await expect(dialog).toContainText('This run ends here, with 2 of 9 bosses, 150 damage. It still counts for your best.');
  await button(page, 'Keep going').click();
  await expect(dialog).toHaveCount(0);
  expect((await kept(page)).run).toEqual(run);
  await page.keyboard.press('r');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('r');
  await expect(offers(page)).toHaveCount(3);
  await expect(page.locator('.life-line')).toContainText(`${ROAD.life} of ${ROAD.life} life`);
  await expect(page.getByRole('list', { name: 'Medium: 0 of 9 bosses beaten' })).toBeVisible();
  await expect(button(page, 'Start over')).toHaveCount(0); // nothing to lose yet
  const first = await kept(page);
  expect([first.best, first.last]).toEqual([{ medium: { bosses: 2, points: 0, damage: 150 } }, { bosses: 2, points: 0, damage: 150, began: run.began, level: 'medium' }]);

  // In the middle of a fight, from the Menu.
  await offers(page).first().click();
  await button(page, 'Fight').click();
  await play(page, true, 2);
  await page.getByRole('button', { name: /Menu$/ }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Start over' }).click();
  await expect(dialog).toContainText(/This run ends here, with 0 of 9 bosses, \d+ points/);
  await dialog.getByRole('button', { name: 'Start over' }).click();
  await expect(offers(page)).toHaveCount(3);
  const second = await kept(page);
  expect(second.run!.began).toBeGreaterThan(first.run!.began);
  expect(second.run!.kit).toEqual([]);
  expect(second.best).toEqual({ medium: { bosses: 2, points: 0, damage: 150 } });
  // A reload doesn't bring the old one back.
  await page.reload();
  await expect(offers(page)).toHaveCount(3);
});

test('the Sorcerer waits at the end of the Road, and behind him the next longer one', async ({ browser }) => {
  const wins = (bosses: number) => {
    const more = { bosses, damage: 900, kit: ['heart', 'crown', 'beads', 'purse', 'salt', 'thumb', 'stone', 'stone', 'heart'] as KeepsakeId[] };
    return playOut(ready(seedFor((s) => { const f = playOut(ready(s, more), true).end; return !f.drawn && battleOf(f).winner === 'you'; }), more), true).before.run;
  };
  const page = await newPage(await profile(browser, { ...NOTHING, run: wins(7) }));
  await play(page, true);
  await button(page, 'Choose a keepsake').click();
  await offers(page).first().click();
  await page.getByRole('button', { name: /^Face/ }).click();
  await expect(page.getByRole('heading', { name: /^The Sorcerer/ })).toBeVisible();
  await expect(page.locator('.way .beaten')).toHaveCount(8);

  const last = await newPage(await profile(browser, { ...NOTHING, run: wins(8) }));
  await play(last, true);
  await expect(last.locator('.run-result')).toContainText('You have walked the whole Road on Medium: 9 of 9 bosses');
  await button(last, 'New run').click();
  await expect(last.getByRole('radio', { name: /^Hard/ })).toBeChecked();
  await expect(last.getByRole('radio', { name: /^Medium/ })).toHaveAccessibleName(/Your best: 9 of 9 bosses/);
  await button(last, 'Set out').click();
  await expect(last.getByRole('list', { name: 'Hard: 0 of 12 bosses beaten' })).toBeVisible();
});

test('found again a keepsake counts again, and Nerine sings one of them to sleep (D-162)', async ({ browser }) => {
  const kit: KeepsakeId[] = ['stone', 'purse', 'purse', 'heart', 'vane', 'sleeve', 'sleeve'];
  // On this road the War Horn or a third purse is offered next, and after it Nerine is waiting.
  const at = (seed: number) => ready(seed, { bosses: 10, picked: 10, kit, level: 'challenge' });
  const seed = seedFor((s) => offerOf(at(s)).includes('purse'));
  const page = await newPage(await profile(browser, { ...NOTHING, run: at(seed) }));
  const purse = offers(page).and(page.locator('[data-id="purse"]'));
  await expect(purse).toContainText('×3');
  await expect(purse).toContainText('With the two you have:');
  await expect(purse).toContainText('+60 damage');
  await purse.click();
  await expect(bag(page).getByRole('button', { name: 'Empty Purse ×3' })).toBeVisible();
  await expect(bag(page).getByRole('button', { name: 'Big Heart', exact: true })).toBeVisible();

  const run = playOut(against('siren', 'hard', kit), true, (f) => currentPlayerId(f.game) === YOU_ID).end;
  const table = await newPage(await profile(browser, { ...NOTHING, run: run.run }));
  const asleep = sleeping(run)!;
  await expect(table.locator('.keep.spent')).toHaveCount(1);
  await expect(table.locator('.keep.spent')).toHaveAccessibleName(new RegExp(`^${keepsake(asleep).name}`));
  await expect(table.locator('.keep.spent .keep-mark')).toHaveText('zzz');

  // The Weathercock: another colour is trump, and the card that was turned up says nothing any more.
  const was = run.game.trump.suit;
  await table.locator('.power[data-id="vane"]').click();
  const colours = table.locator('.ask-suits button');
  await expect(colours).toHaveCount(was ? 3 : 4);
  const name = (await colours.last().innerText()).trim();
  await colours.last().click();
  await expect(table.locator('.trump-chip')).toHaveAccessibleName(new RegExp(`^Trump: ${name}`));
  await expect(table.locator('.trump-chip .trump-pic')).toHaveCount(0);
  await expect(table.locator('.power[data-id="vane"]')).toBeDisabled();
  await expect(table.locator('.power[data-id="sleeve"] .keep-many')).toHaveText('×2');
});

// The five bosses of the Road (TEST-22): what their page says is what happens at the table. The rules themselves, round by
// round in thousands of fights: tools/balance/bossrules.ts.
/** This boss, wherever it stands on this road. */
const against = (id: BossId, level: RoadLevel, kit: KeepsakeId[], also: (run: Run) => boolean = () => true): Run => {
  const at = (seed: number) => ready(seed, { bosses: Math.max(0, roadOrder(seed, level).indexOf(id)), kit, level });
  return at(seedFor((seed) => roadOrder(seed, level).includes(id) && also(at(seed))));
};
const yours = (f: Fight) => currentPlayerId(f.game) === YOU_ID;

test("the Giant's page says what a step of his costs at this place of the road, in both looks", async ({ browser }) => {
  const run = against('giant', 'challenge', []);
  const boss = bossOf(run)!;
  expect(boss.might).toBeGreaterThan(1);
  const cost = `costs you ${Math.round(10 * boss.stomps! * boss.might!) / 10} life`;
  for (const look of ['medieval', 'clockwork']) {
    const page = await newPage(await profile(browser, { ...NOTHING, run }, 1, {}, look));
    await expect(page.locator('.boss-about')).toContainText(`Every trick he wins ${cost}, whatever he bid.`);
    await button(page, 'Fight').click();
    await page.locator('.mod-badge').first().click();
    await expect(page.locator('.tip-pop')).toContainText(cost);
  }
});

test('against the Kraken five colours can be trump, and all of them are in sight, on a phone too', async ({ browser }) => {
  const kit: KeepsakeId[] = ['vane'];
  // A round without a trump: then there are five to choose from.
  const { run } = playOut(against('kraken', 'hard', kit, (r) => { const f = playOut(r, true, yours).end; return f.game.phase === 'bidding' && !f.game.trump.suit; }), true, yours).end;
  for (const [width, height, touch] of [[844, 390, true], [667, 331, true], [1366, 625, false]] as const) {
    const page = await newPage(await profile(browser, { ...NOTHING, run }, 1, { viewport: { width, height }, hasTouch: touch, isMobile: touch }));
    await page.locator('.power[data-id="vane"]').click();
    const colours = page.locator('.ask-suits button');
    await expect(colours).toHaveText(['Crimson', 'Gold', 'Verdant', 'Azure', 'Onyx'].map((name) => new RegExp(name)), { ignoreCase: true });
    const dialog = page.locator('.modal.ask');
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    for (const b of [...await colours.all(), button(page, 'Not now')]) await expect(b).toBeInViewport({ ratio: 1 });
  }
});

test('which keepsake sleeps is said in words too, and the rule of the boss comes before a full bag', async ({ browser }) => {
  const kit: KeepsakeId[] = ['stone', 'purse', 'soup', 'coat', 'net', 'herbs'];
  const { run } = playOut(against('siren', 'hard', kit), true, yours).end;
  const name = keepsake(sleeping(openFight(run, 'You'))!).name;
  const page = await newPage(await profile(browser, { ...NOTHING, run }, 1, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }));
  const asleep = page.getByRole('button', { name: `${name}, does nothing in this round`, exact: true });
  await expect(asleep).toHaveCount(1);
  await expect(page.getByRole('log', { name: 'What happens at the table' })).toContainText(`${name}: does nothing in this round.`); // #35
  await asleep.click();
  await expect(page.locator('.tip-pop')).toContainText('Does nothing in this round');
  expect(await page.locator('.tip-pop').evaluate((t) => t.scrollWidth - t.clientWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Nerine: rules of this battle' }).click();
  await expect(page.locator('.tip-pop h3')).toHaveText(['Boss rule: Lullaby', 'The Road: Nerine', 'What you carry']);
  await expect(page.locator('.tip-pop').getByText('In every round one of your keepsakes sleeps, all you have of it.')).toBeInViewport({ ratio: 1 });
});

test('the words fit the table and the look: the fifth colour is called Onyx, and what the Magnet takes has not slept', async ({ browser }) => {
  const kraken = against('kraken', 'hard', []);
  const siren = playOut(against('siren', 'hard', ['stone']), true, (f) => f.game.phase === 'roundOver').end;
  for (const [look, words] of [['medieval', 'Whetstone slept through this round.'], ['clockwork', 'Whetstone was stuck to him in this round.']] as const) {
    const before = await newPage(await profile(browser, { ...NOTHING, run: kraken }, 1, {}, look));
    await expect(before.locator('.boss-about')).toContainText('the deck has a fifth colour, Onyx, which is black.');
    const after = await newPage(await profile(browser, { ...NOTHING, run: siren.run }, 1, {}, look));
    await expect(after.locator('.road-why')).toContainText(words);
  }
});

test('loaded again before your first bid you sit at the table, not in front of the boss (#36)', async ({ browser }) => {
  // You bid first: nobody has moved yet.
  const run = ready(seedFor((seed) => currentPlayerId(openFight(ready(seed), 'You').game) === YOU_ID));
  const page = await newPage(await profile(browser, { ...NOTHING, run }));
  await button(page, 'Fight').click();
  await expect(page.locator('.prompt button.bid').first()).toBeVisible();
  expect((await kept(page)).run!.steps).toBe(0);
  await page.reload();
  await expect(page.locator('.prompt button.bid').first()).toBeVisible();
  await expect(button(page, 'Fight')).toHaveCount(0);
});

const done = (level: Exclude<RoadLevel, 'endless'>, points: number) => ({ bosses: ROADS[level].bosses, points, damage: 900 });
const FOUR = { easy: done('easy', 1620), medium: done('medium', 3410), hard: done('hard', 7200), challenge: done('challenge', 14210) };
const pick = (page: Page, name: string) => page.getByRole('radio', { name: new RegExp(`^${name},`) });

test('the endless road is shut until all four were walked, and then has no end (D-179)', async ({ browser }) => {
  const { challenge: _, ...three } = FOUR;
  const shut = await newPage(await profile(browser, { ...NOTHING, best: three }));
  await expect(pick(shut, 'Endless')).toHaveAccessibleName(/Locked/);
  await pick(shut, 'Endless').click();
  await expect(shut.locator('.road-about')).toContainText('You have walked 3 of them');
  await expect(button(shut, 'Set out')).toBeDisabled();
  await expect(shut.locator('.finds .hidden')).toHaveCount(3); // what waits behind Challenge

  const kit: KeepsakeId[] = ['stone', 'stone', 'horn', 'heart', 'heart', 'crown', 'shell', 'jar', 'purse', 'salt', 'stone', 'boots'];
  const more = { level: 'endless' as const, bosses: 14, points: 9000, kit, open: DIFFICULTIES };
  const seed = seedFor((s) => { const f = playOut(ready(s, more), true).end; return !f.drawn && battleOf(f).winner === 'you'; });
  const page = await newPage(await profile(browser, { ...NOTHING, best: FOUR, run: playOut(ready(seed, more), true).before.run }));
  await play(page, true);
  // The fifteenth boss is beaten, and it goes on.
  await expect(page.locator('.run-result')).toContainText(/So far: 15 bosses, [\d,]+ points/);
  await button(page, 'To the treasure').click();
  await expect(page.locator('.life-line')).toContainText('Boss 16');
  await offers(page).first().click();
  const run = (await kept(page)).run!;
  await expect(page.getByRole('main')).toContainText(`, ${bossOf(run)!.name} ${big(bossOf(run)!.life.boss)}.`);
  await expect(page.locator('.way > li')).toHaveCount(15); // the second round of all fifteen
  await expect(page.locator('.way .beaten')).toHaveCount(0);
});

test('a road walked to its end: three new keepsakes, the result to send, and its place among the best runs', async ({ browser }) => {
  const more = { level: 'easy' as const, bosses: 5, points: 700, kit: ['stone', 'stone', 'heart', 'horn', 'crown', 'shell'] as KeepsakeId[] };
  const seed = seedFor((s) => { const f = playOut(ready(s, more), true).end; return !f.drawn && battleOf(f).winner === 'you'; });
  const other = { ...done('medium', 3410), began: 0, level: 'medium' as const };
  const page = await newPage(await profile(browser, { ...NOTHING, best: { medium: FOUR.medium }, last: other, top: [other], run: playOut(ready(seed, more), true).before.run }));
  await page.evaluate(() => {
    const w = window as unknown as { copied: string };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { w.copied = t; } } });
    Object.defineProperty(navigator, 'share', { value: undefined });
  });
  await play(page, true);
  await expect(page.locator('.found')).toContainText('three new keepsakes');
  for (const id of foundBehind('easy')) await expect(page.locator('.found')).toContainText(keepsake(id).name);
  const { points } = (await kept(page)).last!;
  expect(points).toBeGreaterThan(700 + 500);
  await button(page, 'Copy result').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { copied: string }).copied)).toContain(`the Road (Easy)\n6 of 6 bosses, ${big(points)} points ★☆☆\nWith Whetstone ×2,`);
  await button(page, 'New run').click();
  await expect(page.locator('.finds .hidden')).toHaveCount(6);
  await button(page, 'Best runs').click();
  const rows = page.getByRole('dialog', { name: 'Your best runs' }).locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('3,410');
  await expect(rows.nth(1)).toContainText(`${big(points)}`);
  await expect(rows.nth(1)).toHaveClass('newest');
});

/** What is to be seen after the last card of the second round, picture by picture, until the results are there. */
async function blowAtTheTable(browser: Browser, more: Partial<Run>, fits: (f: Fight) => boolean) {
  const seed = seedFor((s) => { const f = playOut(ready(s, more), true, (x) => x.rounds.length === 2).end; return f.rounds.length === 2 && !f.drawn && !battleOf(f).blows.at(-1)!.rose && fits(f); });
  const { before, end } = playOut(ready(seed, more), true, (x) => x.rounds.length === 2);
  const page = await newPage(await profile(browser, { ...NOTHING, run: before.run }, 1, { reducedMotion: 'no-preference' }));
  await stopAt(page, '.blow-stage', 1);
  await play(page, true, 1);
  await page.locator('.blow-stage').waitFor({ timeout: 30_000 });
  return { page, end, blow: battleOf(end).blows.at(-1)! };
}
test('the blow is made on the table, both are hit in the same moment, and nothing says before how it ends (D-183)', async ({ browser }) => {
  const kit: KeepsakeId[] = ['stone', 'horn', 'shell', 'coat', 'soup', 'salt'];
  const { page, blow } = await blowAtTheTable(browser, { level: 'medium', bosses: 5, life: 60, kit }, (f) => battleOf(f).winner === 'you' && battleOf(f).blows.at(-1)!.toYou > 0 && battleOf(f).blows.at(-1)!.deeds.some((d) => d.times));
  const seen = await page.evaluate(async () => {
    const all: { sum: string; you: string; boss: string; told: boolean; over: boolean; seats: string }[] = [];
    const bar = (who: string) => document.querySelector(`.life.${who} [role=meter]`)!.getAttribute('aria-valuenow')!;
    for (let i = 0; i < 900; i++) {
      const stage = document.querySelector('.blow-stage');
      all.push({
        sum: stage?.querySelector('.sum:not(.thrown)')?.textContent ?? '', you: bar('you'), boss: bar('boss'), over: !!document.querySelector('.table-overlay'),
        told: /Victory|Defeated|is beaten|points\. You go on/.test(document.querySelector<HTMLElement>('.table.game')!.innerText), seats: [...document.querySelectorAll('.seat')].map((e) => { const r = e as HTMLElement; return `${r.offsetLeft},${r.offsetTop}`; }).join(' '),
      });
      if (all.at(-1)!.over) break;
      await new Promise(requestAnimationFrame);
    }
    return all;
  });
  const first = seen[0]!;
  // Your damage grows to all that he loses.
  const sums = seen.map((s) => Number(s.sum.replace(/\D/g, ''))).filter(Boolean);
  expect(sums).toEqual([...sums].sort((a, b) => a - b));
  expect(new Set(sums).size).toBeGreaterThan(2);
  expect(sums.at(-1)).toBe(blow.toBoss);
  // Until it is thrown both lives are what they were; then both fall in the same picture.
  expect(seen.filter((s) => s.sum).every((s) => s.you === first.you && s.boss === first.boss)).toBe(true);
  const [you, boss] = (['you', 'boss'] as const).map((who) => seen.findIndex((s) => s[who] !== first[who]));
  expect(you).toBe(boss);
  expect([seen[you!]!.you, seen[you!]!.boss]).toEqual([String(blow.you), String(blow.boss)]);
  // The results come after that, and no word before them; the players stay where they are.
  expect(seen.slice(0, -1).some((s) => s.told || s.over)).toBe(false);
  expect(seen.at(-1)!.over).toBe(true);
  expect(new Set(seen.slice(0, -1).map((s) => s.seats)).size).toBe(1);
  await expect(page.locator('.ribbon')).toContainText('Victory!');
});
test('when somebody has little life left the music gets restless, but not before the blow has landed (D-210)', async ({ browser }) => {
  const mood = (page: Page) => page.evaluate(() => (window as unknown as { __jgAudio(): { mood: string } }).__jgAudio().mood);
  const low = (f: Fight) => { const b = battleOf(f); return b.winner === null && Math.min(b.you / b.max.you, b.boss / b.max.boss) <= 0.3 && Math.min(b.blows[0]!.you / b.max.you, b.blows[0]!.boss / b.max.boss) > 0.3; };
  const { page } = await blowAtTheTable(browser, { level: 'medium', bosses: 5, kit: ['stone', 'horn', 'bear'] }, low);
  expect(await mood(page)).toBe('boss-play');
  await page.locator('.blow-stage').click();
  await expect(page.locator('.next-round-btn')).toBeVisible();
  await expect.poll(() => mood(page)).toBe('boss-rest');
  await page.locator('.next-round-btn').click();
  await expect.poll(() => mood(page)).toMatch(/^boss-low/);
});
test('a click ends the blow: it has landed, and the results are there', async ({ browser }) => {
  const { page, blow } = await blowAtTheTable(browser, { level: 'endless', bosses: 17, kit: ['stone', 'horn', 'shell', 'jar', 'paper', 'purse', 'bear'] }, (f) => battleOf(f).winner === null && battleOf(f).you > 0 && battleOf(f).blows.at(-1)!.deeds.filter((d) => d.times).length > 2);
  await page.locator('.blow-stage').click();
  await expect(page.locator('.next-round-btn')).toBeVisible({ timeout: 700 });
  await expect(page.locator('.blow-stage')).toHaveCount(0);
  await expect(page.locator('.battle-damage')).toContainText(`−${big(blow.toBoss)}`);
  await expect(page.locator('.life.boss [role=meter]')).toHaveAttribute('aria-valuenow', String(blow.boss));
});

/** A bag that does millions, and the heart to live through what comes back. */
const HEAVY: Partial<Run> = { level: 'endless', bosses: 50, kit: [...KEEPSAKES.filter((k) => k.kind === 'blade' && k.id !== 'worm').flatMap((k) => Array<KeepsakeId>(Math.min(3, mostOf(k.id, 'endless'))).fill(k.id)), ...Array<KeepsakeId>(60).fill('heart')] };
const millions = (f: Fight) => battleOf(f).winner === null && battleOf(f).you > 0 && battleOf(f).blows.at(-1)!.toBoss >= 1e6;
/** Where the table is, how big its room and what is on it, picture by picture, for so long. */
const watchTable = (page: Page, until: string) => page.evaluate(async (until) => {
  const all: { x: number; y: number; room: number; seats: string; wide: number }[] = [];
  // Every look of the number, also one that a slow computer paints in no picture of its own.
  const hot = new Set<string>();
  new MutationObserver(() => document.querySelectorAll('.blow-stage .sum, .blow-flies.number').forEach((e) => hot.add(/hot\w+/.exec(e.className)?.[0] ?? ''))).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  const table = document.querySelector<HTMLElement>('.table.game')!;
  for (let i = 0; i < 900; i++) {
    const [x = 0, y = 0] = getComputedStyle(table).translate.split(' ').map((v) => parseFloat(v) || 0);
    const scene = table.querySelector('.table-scene')!.getBoundingClientRect();
    const frame = table.parentElement!.getBoundingClientRect();
    all.push({ x, y, room: Math.max(scene.left - frame.left, frame.right - scene.right, scene.top - frame.top, frame.bottom - scene.bottom), wide: document.documentElement.scrollWidth - innerWidth,
      seats: [...document.querySelectorAll<HTMLElement>('.seat')].map((e) => `${e.offsetLeft},${e.offsetTop},${e.offsetWidth}`).join(' ') });
    if (document.querySelector(until)) break;
    await new Promise(requestAnimationFrame);
  }
  return { all, hot: [...hot] };
}, until);
test('a blow of millions shakes the whole table, shows nothing behind its edges, and has died away when the results come (D-209)', async ({ browser }) => {
  const { page } = await blowAtTheTable(browser, HEAVY, millions);
  const { all: seen, hot } = await watchTable(page, '.table-overlay');
  const far = seen.map((s) => Math.hypot(s.x, s.y));
  // A slow computer paints only a few moments of it. How far it goes at its most is for force.test.ts to say.
  expect(Math.max(...far)).toBeGreaterThan(4);
  expect(Math.max(...far)).toBeLessThan(45);
  expect(far.at(-1)!).toBeLessThan(2);
  expect(seen.every((s) => Number.isInteger(s.x) && Number.isInteger(s.y))).toBe(true);
  // Wherever it is, the room behind it reaches as far as it does when it stands still; nothing changes its place, and no scroll bar comes.
  expect(Math.max(...seen.map((s) => s.room))).toBeLessThanOrEqual(seen[0]!.room + 1);
  expect(new Set(seen.map((s) => s.seats)).size).toBe(1);
  expect(Math.max(...seen.map((s) => s.wide))).toBeLessThanOrEqual(0);
  // The number gets hotter on its way.
  expect(hot.length).toBeGreaterThan(3);
  expect(hot.join(' ')).toMatch(/hot(million|billion|trillion)/);
});
test('whoever clicks a blow of millions away has the results at once, and the buttons in them stand still; with less motion there is no blow at all', async ({ browser }) => {
  const { page } = await blowAtTheTable(browser, HEAVY, millions);
  await page.locator('.blow-stage').click();
  await expect(page.locator('.next-round-btn')).toBeVisible({ timeout: 900 });
  const after = await page.evaluate(async () => { const all: string[] = []; for (let i = 0; i < 30; i++) { all.push(getComputedStyle(document.querySelector('.table.game')!).translate); await new Promise(requestAnimationFrame); } return all; });
  expect(new Set(after)).toEqual(new Set(['none']));
  // The same round with less motion.
  const run = (await kept(page)).run!;
  const calm = await newPage(await profile(browser, { ...NOTHING, run: { ...run, moves: run.moves.slice(0, -1) } }, 1));
  await calm.evaluate(() => { const w = window as unknown as { moved: number }; w.moved = 0; new MutationObserver(() => { if (document.querySelector('.blow-stage, .blow-flies')) w.moved++; }).observe(document.body, { childList: true, subtree: true }); });
  await play(calm, true, 1);
  await expect(calm.locator('.next-round-btn')).toBeVisible();
  expect(await calm.evaluate(() => [(window as unknown as { moved: number }).moved, getComputedStyle(document.querySelector('.table.game')!).translate])).toEqual([0, 'none']);
});

test('far down the road the results say why its points cost you more, and after a win where your new life comes from', async ({ browser }) => {
  // The Hydra: a third of what its heads score, and that 1.6 times. On your turn to play the last card of a round in which they score.
  const more = { kit: ['stone', 'magpie', 'herbs'] as KeepsakeId[], bosses: 8, level: 'challenge' as const };
  const over = (f: Fight) => f.game.phase === 'roundOver' && !!biteOf(f);
  const seed = seedFor((s) => roadOrder(s, 'challenge')[8] === 'hydra' && (() => { const f = playOut(ready(s, more), true, over).end; return over(f) && !battleOf(f).winner; })());
  const { end } = playOut(ready(seed, more), true, over);
  const { points, counts } = biteOf(end)!;
  const page = await newPage(await profile(browser, { ...NOTHING, run: end.run }));
  // (If you missed your bid as well, that comes after it: no table of points says it any more, D-197.)
  await expect(page.locator('.road-why')).toContainText(`A third of The Hydra's ${points} points counts as ${counts} this far down the road.`);
  // A win gives a little back, and the page says how much.
  const won = seedFor((s) => { const f = playOut(ready(s, { bosses: 1, life: 90 }), true).end; return !f.drawn && battleOf(f).winner === 'you'; });
  const last = playOut(ready(won, { bosses: 1, life: 90 }), true);
  const other = await newPage(await profile(browser, { ...NOTHING, run: last.before.run }));
  await play(other, true);
  await expect(other.locator('.run-result')).toContainText(`You go on with ${battleOf(last.end).you + ROAD.heal} life (+${ROAD.heal} for the win).`);
});

test('every page between the fights: the button that leads on is in sight, no treasure waits behind the last boss, and no label lies on another', async ({ browser }) => {
  const kit: KeepsakeId[] = ['stone', 'purse', 'horn', 'beads', 'paper', 'magpie', 'word', 'folk', 'salt', 'cat', 'hedgehog', 'coat', 'soup', 'herbs', 'shell'];
  // The first page on the smallest phone, with a best on every road.
  const best = { easy: { bosses: 6, points: 1620, damage: 1204 }, medium: { bosses: 9, points: 3410, damage: 2987 }, hard: { bosses: 11, points: 6900, damage: 7421 }, challenge: { bosses: 15, points: 14210, damage: 21874 } };
  const small = await newPage(await profile(browser, { ...NOTHING, best, last: { began: 1, level: 'challenge', bosses: 3, points: 300, damage: 1 } }, 1, { viewport: { width: 667, height: 331 }, hasTouch: true }));
  await expect(button(small, 'Set out')).toBeInViewport({ ratio: 1 });
  // The Sorcerer, two rules and fifteen things in the bag, on the most ordinary laptop.
  const page = await newPage(await profile(browser, { ...NOTHING, run: ready(2, { kit, bosses: 14, level: 'challenge' }) }, 1, { viewport: { width: 1366, height: 768 } }));
  await expect(button(page, 'Fight')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.way .guards')).toHaveCount(4);
  // Upright, something that is used three times a round.
  const have: KeepsakeId[] = ['sleeve', 'sleeve'];
  const seed = seedFor((s) => offerOf({ ...ready(s, { kit: have, bosses: 4 }), picked: 4 }).includes('sleeve'));
  const upright = await newPage(await profile(browser, { ...NOTHING, run: { ...ready(seed, { kit: have, bosses: 4 }), picked: 4 } }, 1, { viewport: { width: 390, height: 844 }, hasTouch: true }));
  const box = (sel: string) => upright.locator(`.offer[data-id=sleeve] ${sel}`).evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  expect((await box('.keep-many')).bottom).toBeLessThanOrEqual((await box('.uses')).top);
});

test('Dax, King Ralf and two cards to a trick on the long roads: the page says their rule, the partner is in the sum, and the bag covers no card (D-201)', async ({ browser }) => {
  const kit: KeepsakeId[] = ['net', 'beads', 'coat', 'cat', 'heart', 'heart', 'sleeve', 'thoughts', 'spyglass', 'herbs', 'horn'];
  // Fourteen cards at once.
  const full = (f: Fight) => yours(f) && f.game.hands[YOU_ID]!.length === 14;
  const { run } = playOut(against('siren', 'challenge', kit, (r) => full(playOut(r, true, full).end)), true, full).end;
  for (const [width, height, touch] of [[1366, 625, false], [844, 390, true], [667, 331, true]] as const) {
    const page = await newPage(await profile(browser, { ...NOTHING, run }, 1, { viewport: { width, height }, hasTouch: touch, isMobile: touch }));
    const cards = page.locator('.hand .cardbtn');
    await expect(cards).toHaveCount(14);
    await expect(page.locator('.mod-badge')).toHaveText('Stacked decks', { ignoreCase: true });
    const box = async (what: string) => page.locator(what).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
    const [hand, left, right] = [await box('.hand .cardbtn'), await box('.beside-hand.left .tile'), await box('.beside-hand.right .power')];
    expect(Math.max(...left.map((b) => b.right))).toBeLessThanOrEqual(Math.min(...hand.map((b) => b.left)));
    expect(Math.min(...right.map((b) => b.left))).toBeGreaterThanOrEqual(Math.max(...hand.map((b) => b.right)));
    // Every card can be pressed: at least so much of it is in sight.
    const lefts = hand.map((b) => b.left).sort((a, b) => a - b);
    for (let i = 1; i < lefts.length; i++) expect(lefts[i]! - lefts[i - 1]!).toBeGreaterThan(20);
  }
  const banquet = await newPage(await profile(browser, { ...NOTHING, run: against('king', 'challenge', []) }, 1));
  await expect(banquet.locator('.boss-about')).toContainText('costs him a fortieth of his life');
  await button(banquet, 'Fight').click();
  await expect(banquet.locator('.seat')).toHaveCount(7);
  // Your partner has made points: they stand there beside yours, and count by halves.
  const over = (f: Fight) => f.game.phase === 'roundOver' && (battleOf(f).blows.at(-1)!.mate ?? 0) > 0 && (battleOf(f).blows.at(-1)!.base ?? 0) > 0;
  const team = playOut(against('demon', 'challenge', ['heart', 'heart'], (r) => over(playOut(r, true, over).end)), true, over).end;
  const blow = battleOf(team).blows.at(-1)!;
  const page = await newPage(await profile(browser, { ...NOTHING, run: team.run }, 1));
  await expect(page.locator('.deeds')).toContainText(`+${blow.base} half of your points`);
  await expect(page.locator('.deeds')).toContainText(`+${blow.mate} half of Unicorn Una's`);
});
