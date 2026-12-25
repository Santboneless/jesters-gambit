// Small and low windows (D-141, D-128): the dice duel can be played, and nothing lies over the cards on the table, neither in
// the additional modes nor in the lessons. Phones lie on their side and are played with a finger; what is higher than wide is a
// narrow window on a computer, with a mouse.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { LESSONS } from '@wizard/game-engine';
import type { LessonMove } from '@wizard/game-engine';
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

type Look = 'medieval' | 'clockwork';
const press = (what: Locator, opts?: { timeout?: number }) => { const at = what.page().viewportSize()!; return at.width > at.height && at.height < 500 ? what.tap(opts) : what.click(opts); };
/** A small window past the title page: no sound, no animations. */
async function phone(browser: Browser, width: number, height: number, look: Look): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width > height && height < 500, reducedMotion: 'reduce' });
  open.push(ctx);
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  }, look);
  const page = await ctx.newPage();
  await installSpeed(page, SKIP);
  return page;
}

type Setup = { modes?: RegExp[]; players?: number; rounds?: number };
async function startGame(page: Page, { modes = [], players = 4, rounds }: Setup) {
  await page.goto(`${server.url}/#free`);
  await press(page.getByRole('button', { name: /Additional game modes and options/ }));
  if (players > 6) await page.getByLabel('Big table', { exact: true }).selectOption(String(players));
  else await page.getByLabel('Opponents').selectOption(String(players - 1));
  for (const name of modes) await page.getByRole('checkbox', { name }).check();
  if (rounds) {
    const field = page.getByRole('textbox', { name: /^Rounds/ });
    await field.fill(String(rounds));
    await field.blur();
  }
  await press(page.getByRole('button', { name: /^Start: you vs/ }));
  await expect(page.locator('.round')).toContainText('Round 1');
}

/** What is wrong with what a finger finds at these elements: outside the window, or something else lies on top. */
const unreachable = (page: Page, selector: string) => page.locator(selector).evaluateAll((els) => els.flatMap((el) => {
  const r = el.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  const top = document.elementFromPoint(x, y);
  if (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) return [`${el.textContent} is outside`];
  return top && el.contains(top) ? [] : [`${el.textContent} is covered by ${top?.className ?? 'nothing'}`];
}));

/** The cards on the table that aren't in full view: something lies over them, or they are cut off. Their names and the tag of the best one may. */
const coveredCards = (page: Page) => page.evaluate(() => {
  const style = document.head.appendChild(document.createElement('style'));
  // The room behind the table and the frame round the words can't be seen: the words themselves lie on a sheet of their own.
  style.textContent = '.table.game, .table.game * { pointer-events: auto !important } .table.game > .table-scene, .table.game > .table-scene *, .table.game > .actionbar.actionbar { pointer-events: none !important }';
  // Cards are drawn with `zoom`. WebKit measures such an element in its own units, the others in those of the window.
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.cssText = 'position: fixed; width: 100px; zoom: 0.5';
  const ownUnits = probe.getBoundingClientRect().width > 75;
  probe.remove();
  const out = [...document.querySelectorAll('.trick-cards figure')].flatMap((card, i) => {
    const wrap = card.querySelector('.cardwrap')!;
    const k = ownUnits ? Number(getComputedStyle(wrap).zoom) : 1;
    const own = wrap.getBoundingClientRect();
    const r = { left: own.left * k, top: own.top * k, width: own.width * k, height: own.height * k };
    let seen = 0;
    for (let col = 0; col < 7; col++) for (let row = 0; row < 9; row++) {
      const top = document.elementFromPoint(r.left + (r.width * (col + 0.5)) / 7, r.top + (r.height * (row + 0.5)) / 9);
      if (top && (card.contains(top) || top.closest('.winning-tag'))) seen++;
    }
    return seen === 63 && r.width >= 14 && r.width < 140 ? [] : [`card ${i}: ${Math.round((100 * seen) / 63)}% in sight, ${Math.round(r.width)} px wide`];
  });
  style.remove();
  return out;
});

/** Makes the next move, or begins the next round (`again`: also the next game). Runs in the page, so that it takes no time. Without `card` it leaves your cards alone. */
const step = (page: Page, again = false, card = true) => page.evaluate(([again, card]) => {
  const all = [...document.querySelectorAll<HTMLButtonElement>('button:enabled')];
  const named = (name: RegExp) => all.find((b) => name.test(b.textContent ?? ''));
  if (document.querySelector('.duel')?.checkVisibility({ visibilityProperty: true })) return;
  (named(/^Next round/) ?? (again ? named(/^Play again$/) : undefined) ?? named(/^Decline$/) ?? all.find((b) => b.matches(`.prompt .bids .bid, .suit-btn${card ? ', .hand .cardbtn.legal' : ''}`)))?.click();
}, [again, card] as const);

for (const [w, h, look, setup] of [
  [320, 568, 'medieval', {}],
  [844, 390, 'clockwork', {}],
  [390, 844, 'medieval', {}],
  [320, 568, 'clockwork', { players: 12, modes: [/^Teams/] }],
  [844, 390, 'medieval', { players: 12, modes: [/^Teams/] }],
  [667, 331, 'medieval', {}],
  [667, 331, 'clockwork', { players: 12, modes: [/^Teams/] }],
  [1280, 585, 'medieval', {}],
  [1280, 585, 'clockwork', { players: 12, modes: [/^Teams/] }],
] as [number, number, Look, Setup][]) {
  test(`dice duel in a small window at ${w}x${h}${setup.players ? `, ${setup.players} players in teams` : ''}: all 20 numbers in reach, played to its end (D-128)`, async ({ browser }) => {
    const page = await phone(browser, w, h, look);
    await startGame(page, { ...setup, rounds: 1 });
    // Games of one round, until one ends in a tie that you are part of.
    const number = page.locator('.duel-picks button:enabled').first();
    await expect(async () => {
      await step(page, true);
      expect(await number.count()).toBe(1);
    }).toPass({ timeout: 90_000, intervals: [30] });
    await expect(page.locator('.duel-picks button')).toHaveCount(20);
    expect(await unreachable(page, '.duel-picks button')).toEqual([]);
    expect(await unreachable(page, '.actionbar h2')).toEqual([]);
    if (w > h) expect(await unreachable(page, '.topbar .menu-btn')).toEqual([]);
    // A long name gets shorter; it doesn't push the die or the guesses out of the panel.
    expect(await page.evaluate(() => {
      for (const n of document.querySelectorAll('.duel-name')) n.textContent = 'Nell the Necromancer';
      const box = document.querySelector('.duel')!.getBoundingClientRect();
      return [...document.querySelectorAll('.duel .d20, .duel-guesses li')].filter((e) => e.checkVisibility())
        .map((e) => e.getBoundingClientRect()).filter((r) => r.left < box.left || r.right > box.right).length;
    })).toBe(0);
    // Guess until somebody has the number.
    const over = page.locator('.ribbon', { hasText: 'Game over' });
    await expect(async () => {
      if (await number.count()) await press(number, { timeout: 1_000 }).catch(() => {}); // the turn may just have passed
      await expect(over).toBeVisible({ timeout: 50 });
    }).toPass({ timeout: 60_000, intervals: [20] });
    await expect(over).toContainText('after a dice duel');
  });
}

for (const [w, h, look, name, setup] of [
  [844, 390, 'medieval', 'chaos', { modes: [/^Absolute chaos/] }],
  [844, 390, 'clockwork', "the Jester's wheel", { modes: [/^The Jester's wheel/] }],
  [844, 390, 'clockwork', 'all modes, 6 players', { players: 6, modes: [/^Teams/, /^Half-blind/, /^Side bets/, /^Double-edged/, /^Absolute chaos/] }],
  [844, 390, 'medieval', '12 players in teams', { players: 12, modes: [/^Teams/] }],
  [320, 568, 'clockwork', 'chaos', { modes: [/^Absolute chaos/] }],
  [320, 568, 'medieval', 'all modes, 6 players', { players: 6, modes: [/^Teams/, /^Half-blind/, /^Side bets/, /^Double-edged/, /^Absolute chaos/] }],
  [390, 844, 'clockwork', 'chaos', { modes: [/^Absolute chaos/] }],
  [667, 331, 'medieval', 'chaos', { modes: [/^Absolute chaos/] }],
  [667, 331, 'clockwork', '12 players', { players: 12 }],
  [1280, 585, 'medieval', 'all modes, 6 players', { players: 6, modes: [/^Teams/, /^Half-blind/, /^Side bets/, /^Double-edged/, /^Absolute chaos/] }],
] as [number, number, Look, string, Setup][]) {
  test(`on your turn you see every card on the table at ${w}x${h}, ${name} (D-128)`, async ({ browser }) => {
    const page = await phone(browser, w, h, look);
    await startGame(page, setup);
    const problems = new Set<string>();
    let turns = 0;
    await expect(async () => {
      const round = Number((await page.locator('.round').textContent())!.match(/\d+/)![0]);
      if (round > 3) return;
      const mine = await page.locator('.hand .cardbtn.legal').count() > 0;
      if (mine && await page.locator('.trick-cards figure').count()) {
        turns++;
        // A banner ("Chaos!") may still be passing over the table; what lies there while you think, stays.
        let now = await coveredCards(page);
        for (let i = 0; i < 20 && now.length; i++) {
          await page.waitForTimeout(50);
          now = await coveredCards(page);
        }
        for (const p of now) problems.add(`round ${round}: ${p}`);
      }
      await step(page, false, mine); // a turn that begins just now is looked at first
      expect(round).toBeGreaterThan(3);
    }).toPass({ timeout: 90_000, intervals: [40] });
    expect(turns).toBeGreaterThan(0);
    expect([...problems]).toEqual([]);
  });
}

const COLOUR: Record<string, string> = { H: 'Crimson', S: 'Azure', C: 'Verdant', D: 'Gold', Z: 'Sorcerer', N: 'Jester' };
const cardLabel = (id: string) => (/[ZN]/.test(id) ? COLOUR[id[0]!]! : `${COLOUR[id[0]!]} ${id.slice(1)},`);
const makeMove = (page: Page, m: LessonMove) =>
  press('bid' in m ? page.locator('.bids .bid', { hasText: String(m.bid) }) : page.locator(`.hand .cardbtn.legal[aria-label^="${cardLabel((m as { play: string }).play)}"]`));

for (const [w, h, look] of [[320, 568, 'medieval'], [844, 390, 'clockwork'], [390, 844, 'clockwork'], [667, 331, 'medieval'], [1280, 585, 'medieval']] as const) {
  test(`the Jester never covers the cards or the results he explains, at ${w}x${h} (D-128)`, async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await phone(browser, w, h, look);
    await page.goto(server.url);
    await press(page.getByRole('button', { name: 'How to play' }).first());
    await press(page.getByRole('button', { name: 'Start the tutorial' }));
    const flat = (t: string | null) => (t ?? '').replace(/\s+/g, ' ').trim();
    const said = page.locator('.coach-say');
    let looked = 0;
    for (const [i, lesson] of LESSONS.entries()) {
      await expect(page.getByText(`Lesson ${i + 1} / ${LESSONS.length}`)).toBeVisible();
      for (const step of lesson.steps) {
        if ('by' in step) continue;
        await expect.poll(async () => flat(await said.textContent()), { timeout: 20_000, intervals: [50] }).toBe(flat(step.say));
        await expect(page.locator('.coach-next.later')).toHaveCount(0); // his button comes a moment after his words
        const where = `${lesson.id}: "${step.say.slice(0, 40)}…"`;
        expect(await unreachable(page, '.coach-say, .coach-next'), where).toEqual([]);
        if (await page.locator('.table-overlay').count()) {
          await expect(page.locator('.summary tbody tr')).toHaveCount(3);
          expect(await unreachable(page, '.summary tbody td:last-child'), where).toEqual([]);
        } else {
          looked += await page.locator('.trick-cards figure').count();
          expect(await coveredCards(page), where).toEqual([]);
        }
        if ('next' in step) await press(page.locator('.coach-next'));
        else await makeMove(page, step.you);
      }
    }
    expect(looked).toBeGreaterThan(20);
    // Your own round, and the way out.
    const done = page.getByRole('button', { name: 'Finish the tutorial' });
    await expect(async () => {
      await press(page.locator('.bids .bid:enabled, .hand .cardbtn.legal:enabled').first(), { timeout: 300 }).catch(() => {});
      await expect(done).toBeVisible({ timeout: 100 });
    }).toPass({ timeout: 60_000, intervals: [50] });
    await press(done);
    await expect(page.getByText('You know the game!')).toBeVisible();
  });
}

for (const [w, h] of [[844, 390], [667, 331]] as const) {
  test(`the chat on a phone held sideways at ${w}x${h}: room to read, and everything in it can be tapped (CHAT-2)`, async ({ browser }) => {
    const page = await phone(browser, w, h, 'medieval');
    await page.goto(server.url);
    await page.getByPlaceholder('e.g. Sam').fill('Ana');
    await press(page.getByRole('button', { name: 'Create room' }));
    for (let i = 0; i < 2; i++) await press(page.getByRole('button', { name: 'Add medium bot' }));
    await press(page.getByRole('button', { name: "I'm ready" }));
    await press(page.getByRole('button', { name: /^Start game/ }));
    await expect(page.locator('.round')).toContainText('Round 1');
    await press(page.locator('.chat-btn'));
    const panel = page.getByRole('dialog', { name: 'Chat' });
    await panel.getByLabel('Message', { exact: true }).fill('hello from my phone');
    await press(panel.getByRole('button', { name: 'Send' }));
    await expect(panel.getByRole('log')).toContainText('hello from my phone');
    expect(await panel.getByRole('log').evaluate((e) => e.clientHeight)).toBeGreaterThan(140);
    expect(await unreachable(page, '.chat-panel :is(button, input)')).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-sideways-${w}.png` });
    // The bar keeps its one line, and a tap on an emote brings the table back.
    expect(await page.locator('.topbar').evaluate((e) => e.clientHeight)).toBeLessThan(60);
    await press(panel.getByRole('button', { name: /^Emote: / }).first());
    await expect(panel).toBeHidden();
    await expect(page.locator('.bubble.mine')).toBeVisible();
  });
}
