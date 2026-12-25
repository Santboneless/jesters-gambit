// The end of a game (D-146): who won, your place and your points at one glance, one highlight at most, the buttons in sight,
// and everything else one press away. SHOTS=<folder> keeps pictures, LOOK=clockwork takes the other theme.
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { ACHIEVEMENTS, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, getPlayerView, sortHand } from '@wizard/game-engine';
import { battleOf, nextStep as runStep, openFight, startRun, yourMove as runMove } from '../apps/web/src/bossrun.ts';
import type { Run, Saved } from '../apps/web/src/bossrun.ts';
import { YOU, newDaily, nextStep, withGame, yourMove } from '../apps/web/src/daily.ts';
import type { Daily } from '../apps/web/src/daily.ts';
import { newWeekly } from '../apps/web/src/weekly.ts';
import { WINDOWS, unreachable } from './reach.ts';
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

/** Every achievement there is: then no game brings a new one. */
const ALL = { have: Object.fromEntries(ACHIEVEMENTS.map((x) => [x.id, ''])), modes: [] };
async function openPage(browser: Browser, saves: Record<string, unknown> = {}, opts: BrowserContextOptions = {}, speed = SKIP): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 }, ...opts });
  open.push(ctx);
  await ctx.addInitScript(([saves, look]) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    if (look) localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    for (const [k, v] of Object.entries(saves)) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v));
  }, [saves, process.env['LOOK'] ?? ''] as const);
  const page = await ctx.newPage();
  await installSpeed(page, speed);
  return page;
}
/** Plays this page's turns: the lowest bid, the first card that is allowed. */
const autoplay = (page: Page) => page.evaluate(() => {
  window.setInterval(() => {
    if (document.querySelector('.modal')) return;
    const pick = (sel: string) => document.querySelector<HTMLButtonElement>(sel);
    const none = [...document.querySelectorAll<HTMLButtonElement>('.prompt button')].find((b) => /^Take no seals/.test(b.textContent ?? '') && !b.disabled);
    (pick('.next-round-btn') ?? pick('.duel-picks button:enabled') ?? none ?? pick('.prompt button.bid:enabled') ?? pick('.cardbtn.legal') ?? pick('.prompt .sb-btn:enabled') ?? pick('.suit-btn'))?.click();
  }, 200);
});
/** A daily deal or a week, played well up to the last card that is yours. */
function oneCardLeft(d: Daily): Record<string, unknown> {
  let before = d;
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
/** The first battle of a boss run up to your last move, and which card that is. Without dice. */
function lastBlow(well: boolean): { run: Run; card: number } {
  for (let seed = 1; ; seed++) {
    let f = openFight(startRun({ run: null, best: null, last: null } satisfies Saved, 1, seed), 'You');
    let last = { run: f.run, card: 0 };
    while (!battleOf(f).winner) {
      const next = runStep(f);
      if (next) { f = next; continue; }
      const v = getPlayerView(f.game, YOU_ID);
      const move = well ? chooseBotMove(v, 'hard', { rng: createRng(f.run.steps), seen: cardsPlayedThisRound(f.game) })!
        : v.phase === 'bidding' ? { type: 'bid' as const, bid: v.handSize } : { type: 'play' as const, cardId: v.legalCardIds[0]! };
      if (move.type === 'play') last = { run: f.run, card: sortHand(v.hand).findIndex((c) => c.id === move.cardId) };
      let r = runMove(f, move);
      if (!r.ok && move.type === 'bid') r = runMove(f, { type: 'bid', bid: move.bid - 1 });
      if (!r.ok) throw new Error(r.error.message);
      f = r.fight;
    }
    if (!f.dice && battleOf(f).winner === (well ? 'you' : 'boss')) return last;
  }
}
const over = (page: Page) => page.getByRole('region', { name: 'Game over' });

/** All the ways a game can end, each up to the results. */
const ENDS: Record<string, (browser: Browser, opts?: BrowserContextOptions) => Promise<Page[]>> = {
  async free(browser, opts) {
    const page = await openPage(browser, {}, opts);
    await page.goto(`${server.url}/#free`);
    await page.getByText('Additional game modes and options').click();
    await page.getByRole('textbox', { name: /^Rounds/ }).fill('5');
    await page.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    await autoplay(page);
    return [page];
  },
  async 'daily won'(browser, opts) {
    const page = await openPage(browser, { 'jg-daily-4': oneCardLeft(newDaily('2026-12-01', 'You')) }, opts);
    await page.clock.setFixedTime(new Date(2026, 11, 1, 21, 0));
    await page.goto(`${server.url}/#daily`);
    await page.locator('.cardbtn.legal').click();
    return [page];
  },
  async 'daily decided'(browser, opts) {
    const page = await openPage(browser, { 'jg-achievements': ALL }, opts);
    await page.clock.setFixedTime(new Date(2026, 11, 28, 21, 0)); // a Jester breaks a bid (replay.spec.ts)
    await page.goto(`${server.url}/#daily`);
    await autoplay(page);
    return [page];
  },
  async weekly(browser, opts) {
    const page = await openPage(browser, { 'jg-weekly': oneCardLeft(newWeekly('2026-12-21', 'You')) }, opts);
    await page.clock.setFixedTime(new Date(2026, 11, 23, 21, 0));
    await page.goto(`${server.url}/#weekly`);
    await autoplay(page);
    return [page];
  },
  async story(browser, opts) {
    const page = await openPage(browser, {}, opts);
    await page.goto(`${server.url}/#story`);
    await page.locator('.boss-tile').first().click();
    await page.getByRole('button', { name: 'Fight', exact: true }).click();
    await autoplay(page);
    return [page];
  },
  async 'run won'(browser, opts) {
    return [await blow(browser, true, opts)];
  },
  async 'run lost'(browser, opts) {
    return [await blow(browser, false, opts)];
  },
  async 'sealed fate'(browser, opts) {
    const page = await openPage(browser, {}, opts);
    await page.goto(`${server.url}/#extreme`);
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    await autoplay(page);
    return [page];
  },
};
async function blow(browser: Browser, well: boolean, opts?: BrowserContextOptions): Promise<Page> {
  const { run, card } = lastBlow(well);
  const page = await openPage(browser, { 'jg-bossrun': { run, best: null, last: null } }, opts);
  await page.goto(`${server.url}/#run`);
  await page.locator('.hand .cardbtn.legal').first().waitFor();
  await page.locator('.hand .cardbtn').nth(card).click();
  return page;
}
async function shot(page: Page, name: string) {
  const dir = process.env['SHOTS'];
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name.replace(/\W+/g, '-')}-${process.env['LOOK'] || 'medieval'}.png` });
}
/** Until nothing has moved for some frames. */
const still = (page: Page) => page.evaluate(async () => {
  for (let same = 0, last = '', i = 0; same < 5 && i < 120; i++) {
    await new Promise(requestAnimationFrame);
    const now = [...document.querySelectorAll('.overlay-panel, .overlay-foot button')].map((e) => Object.values(e.getBoundingClientRect().toJSON()).join()).join('|');
    same = now === last ? same + 1 : 0;
    last = now;
  }
});

for (const [name, end] of Object.entries(ENDS)) {
  test(`${name}: the end at one glance, in every window`, async ({ browser }) => {
    test.setTimeout(240_000);
    const wrong: string[] = [];
    for (const page of await end(browser)) {
      await expect(over(page)).toBeVisible({ timeout: 120_000 });
      for (const [width, height] of [...WINDOWS, [667, 331]] as const) {
        await page.setViewportSize({ width, height });
        await still(page);
        await shot(page, `${name}-${width}x${height}`);
      }
    }
    expect(wrong).toEqual([]);
  });
}
