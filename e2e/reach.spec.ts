// Everything you have to press or read can be got at, in every window, with any number of players and in every mode (D-127).
// Every day: one game with all modes at once for each number of players, in Chromium only, because minutes on GitHub are few.
// After work on the layout: REACH=all plays every mode with every number, in every browser. SHOTS=<folder> keeps a picture of
// every measurement, LOOK=clockwork takes the other theme, PLAYERS=6,12 only these numbers.
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { daysBefore } from '../apps/web/src/daily.ts';
import { MIXES, mixOf } from '../apps/web/src/weekly.ts';
import { WINDOWS, unreachable } from './reach.ts';
import type { Ask } from './reach.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, setSpeed } from './speed.ts';
import { skipTale } from './told.ts';

const FULL = process.env['REACH'] === 'all';
test.skip(({ browserName }) => browserName !== 'chromium' && !FULL, 'in this browser only with REACH=all');

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

async function openPage(browser: Browser, speed = SKIP): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 } });
  await skipTale(ctx);
  open.push(ctx);
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    if (look) localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  }, process.env['LOOK'] ?? '');
  const page = await ctx.newPage();
  await installSpeed(page, speed);
  return page;
}

const MODES = {
  wheel: "The Jester's wheel", blind: 'Half-blind bidding', teams: 'Teams', bets: 'Side bets', sword: 'Double-edged sword', chaos: 'Absolute chaos',
} as const;
type Mode = keyof typeof MODES;
/** As long as a name can be. */
const NAME = 'Maximiliane-Wilhelmi';

async function start(page: Page, players: number, modes: readonly Mode[], rounds: number) {
  await page.goto('about:blank');
  await page.goto(`${server.url}/#free`);
  await page.getByLabel('Your name').fill(NAME);
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByLabel('Opponents').selectOption(String(players - 1));
  for (const m of modes) await page.getByText(MODES[m], { exact: true }).click();
  await setRounds(page, rounds);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
}
async function setRounds(page: Page, rounds: number) {
  await page.getByRole('textbox', { name: /^Rounds/ }).fill(String(rounds));
  await page.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
}

type Stage = 'bid' | 'predict' | 'sword' | 'trick' | 'results' | 'over';
/** Plays your cards until there is something to look at. `untilRound`: everything before that round is played without a stop. */
async function next(page: Page, untilRound = 0, seenTrick = true): Promise<Stage> {
  const seen = await page.waitForFunction(({ untilRound, seenTrick }) => {
    const on = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
    if (document.querySelector('.herald, .trump-reveal')) return false; // the words wait for them
    const ended = !document.querySelector('.next-round-btn') && document.querySelector('.overlay-foot button');
    const seal = on('.extreme .action-main > .row button'); // Sealed Fate: give one back
    if (!ended && Number(document.querySelector('.round')?.textContent?.match(/Round (\d+)/)?.[1]) < untilRound) {
      const sword = [...document.querySelectorAll<HTMLButtonElement>('.de-panel button')].find((b) => b.textContent === 'Decline');
      (on('.hand .cardbtn.legal') ?? on('.prompt .suit-btn') ?? seal ?? on('.next-round-btn') ?? on('.coin-calls button') ?? sword ?? on('.xpredict .primary') ?? on('.prompt button.bid'))?.click();
      return false;
    }
    const card = on('.hand .cardbtn.legal') ?? on('.prompt .suit-btn') ?? seal;
    if (card) {
      if (!seenTrick && document.querySelectorAll('.trick figure').length > 1) return 'trick';
      card.click();
      return false;
    }
    if (document.querySelector('.table-overlay, .coin-stage')) {
      on('.coin-calls button')?.click(); // a tie: crown
      return document.querySelector('.next-round-btn') ? 'results' : document.querySelector('.overlay-foot button') ? 'over' : false;
    }
    return on('.prompt button.bid') ? 'bid' : on('.xpredict .primary') ? 'predict' : on('.de-panel button') ? 'sword' : false;
  }, { untilRound, seenTrick }, { timeout: 180_000, polling: 20 });
  return await seen.jsonValue() as Stage;
}

const SHOTS = process.env['SHOTS'];
/** Asks the same in all windows. */
async function everywhere(page: Page, asks: readonly Ask[], name: string): Promise<string[]> {
  const wrong: string[] = [];
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    // The table finds its new places a few frames after the window has changed: until nothing has moved for five of them.
    await page.evaluate(async () => {
      const where = () => [...document.querySelectorAll('.arena, .seat, .trick figure, .action-main, .overlay-panel, .prompt button')].map((e) => Object.values(e.getBoundingClientRect().toJSON()).join()).join('|');
      for (let same = 0, last = '', i = 0; same < 5 && i < 120; i++) {
        await new Promise(requestAnimationFrame);
        const now = where();
        same = now === last ? same + 1 : 0;
        last = now;
      }
    });
    wrong.push(...(await unreachable(page, asks)).map((w) => `${name}, ${width}x${height}: ${w}`));
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}-${width}x${height}.png` });
    }
  }
  return wrong;
}

const MENU: Ask = { what: '.topbar button.menu-btn', how: 'now' };
const QUESTION: Ask = { what: '.prompt h2', how: 'now' };
const BIDS: Ask = { what: '.prompt button.bid', how: 'scrolls' };
const SIDE_BET: Ask = { what: '.side-bet button', how: 'scrolls' };
const TRICK: Ask = { what: '.trick figure', how: 'peeks' };
const RESULTS: Ask[] = [
  MENU,
  { what: '.overlay-foot button, .next-round-btn', how: 'now' },
  { what: '.summary thead th', how: 'scrolls' },
  { what: '.summary tr > :is(:first-child, :last-child)', how: 'scrolls' },
];
/** A fight has no table of points (D-197): what both sides lost. */
const FIGHT_RESULTS: Ask[] = [MENU, { what: '.overlay-foot button, .next-round-btn', how: 'now' }, { what: '.battle-damage > span', how: 'scrolls' }];

/**
 * A game from the first bid to its end, looked at wherever something has to be pressed or read. `untilRound`: from this round on;
 * `jump`: after this many results, straight on to the end; 0: that is all.
 */
async function look(page: Page, name: string, untilRound = 0, jump = 99): Promise<string[]> {
  const wrong: string[] = [];
  let seenTrick = false;
  let results = 0;
  for (let i = 1; ; i++) {
    const stage = await next(page, results >= jump ? 99 : untilRound, seenTrick);
    const at = `${name}, ${i} ${stage}`;
    if (stage === 'bid') {
      const bets = await page.locator('.side-bet').count() > 0;
      wrong.push(...await everywhere(page, [MENU, QUESTION, BIDS, ...(bets ? [SIDE_BET] : [])], at));
      if (bets) {
        await page.locator('.side-bet button').last().click(); // now it asks how many tricks, too
        wrong.push(...await everywhere(page, [QUESTION, BIDS, SIDE_BET], `${at} with a side bet`));
        await page.locator('.side-bet button.num').first().click();
      }
      await page.locator('.prompt button.bid:enabled').first().click();
    } else if (stage === 'predict') {
      wrong.push(...await everywhere(page, [MENU, QUESTION, { what: '.xpredict button', how: 'scrolls' }], at));
      await page.locator('.xpredict .primary').click();
    } else if (stage === 'sword') {
      const free = page.locator('.de-panel .sb-btn:enabled').filter({ hasNotText: 'Decline' });
      if (await free.count()) await free.last().click();
      wrong.push(...await everywhere(page, [QUESTION, { what: '.de-panel button', how: 'scrolls' }], at));
      await page.locator('.de-panel button', { hasText: 'Decline' }).click();
    } else if (stage === 'trick') {
      wrong.push(...await everywhere(page, [QUESTION, TRICK], at));
      seenTrick = true;
    } else {
      wrong.push(...await everywhere(page, await page.locator('.table.fight').count() ? FIGHT_RESULTS : RESULTS, at));
      if (stage === 'over') return wrong;
      if (jump === 0) return wrong;
      results++;
      await page.locator('.next-round-btn').click();
    }
  }
}

const ALL: readonly Mode[] = ['blind', 'teams', 'bets', 'sword', 'chaos'];
const ALONE: (readonly Mode[])[] = [[], ['wheel'], ['blind'], ['bets'], ['sword'], ['chaos'], ['teams'], ['teams', 'bets']];
const counts = (process.env['PLAYERS'] ?? '3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
for (const players of counts) test(`${players} players: the bid panel, the trick, the results and the end of the game`, async ({ browser }) => {
  test.setTimeout(FULL ? 900_000 : 120_000);
  const page = await openPage(browser);
  const teams = players % 2 === 0;
  const wrong: string[] = [];
  const games = [ALL.filter((m) => m !== 'teams' || teams), ...(FULL ? ALONE.filter((g) => teams || !g.includes('teams')) : [])];
  for (const modes of games) {
    await start(page, players, modes, modes.includes('sword') || modes.includes('wheel') ? 3 : 2);
    wrong.push(...await look(page, `${players} players, ${modes.join(' + ') || 'no modes'}`));
  }
  expect(wrong).toEqual([]);
});

test('3 players in the last round: 21 bids, a side bet with as many, and results to the end', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openPage(browser);
  await start(page, 3, ['blind', 'bets'], 20);
  expect(await look(page, '3 players, round 20', 20)).toEqual([]);
});

test('Sealed Fate with 3 to 5 players: the prediction, the trick, the results and the end of the game', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openPage(browser);
  const wrong: string[] = [];
  for (const players of [3, 4, 5]) {
    await page.goto('about:blank');
    await page.goto(`${server.url}/#extreme`);
    await page.getByLabel('Opponents').selectOption(String(players - 1));
    await page.getByRole('button', { name: /^Start: you vs/ }).click();
    wrong.push(...await look(page, `Sealed Fate, ${players} players`, 0, players === 5 ? 1 : 0));
  }
  expect(wrong).toEqual([]);
});

// Nobody would see the last of them for months: each is played to its end now.
for (let i = 0; i < MIXES.length; i++) {
  const monday = daysBefore('2026-12-21', -7 * i);
  test(`the weekly challenge from ${monday}, ${mixOf(monday).name}: the first round, the end, and nothing goes wrong between them`, async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await openPage(browser);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const [y, m, d] = monday.split('-').map(Number) as [number, number, number];
    await page.clock.setFixedTime(new Date(y, m - 1, d + 2, 21, 0)); // only the date: timers go on
    await page.goto(`${server.url}/#weekly`);
    await page.getByRole('button', { name: "Let's play" }).click();
    expect(await look(page, mixOf(monday).name, 0, 1)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('a boss battle: the bid panel, the damage and the verdict', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openPage(browser);
  await page.goto(server.url);
  await page.evaluate(() => localStorage.setItem('jg-story', JSON.stringify(Object.fromEntries(['goblin', 'witch', 'crusader', 'basilisk', 'hydra'].map((id) => [id, { stars: 1, losses: 0 }])))));
  await page.goto(`${server.url}/#story`);
  await page.reload();
  await page.getByRole('button', { name: /^(Neferu|Meridian)/ }).click();
  await page.getByRole('button', { name: 'Fight' }).click();
  expect(await look(page, 'boss battle', 0, 3)).toEqual([]);
});

test('online: the host gets back to the lobby', async ({ browser }) => {
  test.setTimeout(240_000); // coin tosses in real time: with one card each, the totals are often level
  // The server keeps real time. With a fast clock the page takes 2 s of silence for a dead line (D-129) and connects again,
  // and each time the bot that is up starts to think anew: sometimes nobody ever bid.
  const page = await openPage(browser, 1);
  await page.goto(server.url);
  // Online the server keeps real time. With a fast clock the page takes every pause for a dead line (75 s, D-129) and connects anew.
  await setSpeed(page, 1);
  await page.getByPlaceholder('e.g. Sam').fill(NAME);
  await page.getByRole('button', { name: 'Create room' }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Add medium bot' }).click();
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await setRounds(page, 1);
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 6 players' }).click();
  const wrong = await look(page, 'online');
  await expect(page.getByRole('button', { name: 'Back to lobby' })).toBeVisible();
  expect(wrong).toEqual([]);
});
