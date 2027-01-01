// In a fight only damage and your own score count (D-197): on the plates, after a round, at the end and on the page of its rounds,
// in the story and on the Road. What the numbers are: apps/web/test/fightsum.test.ts; how it looks: tools/look/fights.mts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { YOU_ID } from '@wizard/game-engine';
import { fightHistory, whyHurt } from '../apps/web/src/fightsum.ts';
import { bossOf } from '../apps/web/src/savekinds.ts';
import { MOMENTS, between, fightOf, findBattle, stored } from './fights.ts';
import type { Played } from './fights.ts';
import { faults } from './lies.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, stopAt } from './speed.ts';
import { settle } from './tables.ts';
import { skipTale } from './told.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => { server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex); });
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const minus = (n: number) => (n ? `−${n}` : '0');
const plus = (n: number) => (n > 0 ? `+${n}` : minus(-n));
/** At the table of this battle. */
async function sit(browser: Browser, table: Played['table'], opts: BrowserContextOptions = {}, look = 'medieval'): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 }, ...opts });
  await skipTale(ctx);
  open.push(ctx);
  const { local, tab } = stored(table);
  await ctx.addInitScript(([local, tab]) => {
    for (const [k, v] of Object.entries(local)) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(tab)) sessionStorage.setItem(k, v);
  }, [{ ...local, 'wizard.sound.v2': '{"muted":true}', 'jg-met-jester': '1', 'jg-look': look }, { ...tab, 'jg-entered': '1' }] as const);
  const page = await ctx.newPage();
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/#story`);
  await page.locator('.table.game').waitFor();
  return page;
}
/** Nobody's points but yours, wherever one looks or listens. */
async function onlyYours(page: Page) {
  await expect(page.locator('.seat:not(.me) :is(.seat-score, .shield-frame, .delta)')).toHaveCount(0);
  await expect(page.locator('.summary')).toHaveCount(0);
  await expect(page.locator('.team-strip, .team-badge')).toHaveCount(0);
  await expect(page.locator('.narrator')).not.toContainText(/Totals|Team [AB]/);
}

test('after a round: your bid with its points, what both sides lost, why, and nobody else\'s points; then the page of the rounds adds up with the lives', { tag: '@quick' }, async ({ browser }) => {
  for (const boss of ['goblin', 'king', 'demon'] as const) {
    const { table } = findBattle(boss, (t) => between(t) && t.state.game.round >= 3 && MOMENTS['both']!(t));
    const { history, round } = table.state.game;
    const battle = fightOf(table);
    const now = battle.blows.at(-1)!;
    const page = await sit(browser, table);
    await expect(page.locator('.ribbon-sub')).toContainText(`: ${plus(history.at(-1)!.scoreDelta[YOU_ID]!)} points`);
    await expect(page.locator('.battle-damage > span').nth(0)).toContainText(minus(now.toBoss));
    await expect(page.locator('.battle-damage > span').nth(1)).toHaveText(`${minus(now.toYou)} you`);
// (That your own missed bid cost you something says the ribbon already.)
    const why = whyHurt(bossOf(table.from), history.at(-1)!).join(' ');
    if (why) await expect(page.locator('.road-why')).toContainText(why);
    if (boss === 'demon') expect(why).toMatch(/Half of the \d+ points/);
    await expect(page.locator('.seat.me .shield-frame')).toBeVisible();
    await expect(page.locator('.narrator')).toContainText(`you lose ${now.toYou}. `);
    await onlyYours(page);
    // Every round from the first lives to those in the bars.
    await page.getByRole('button', { name: 'Scoreboard' }).click();
    const sheet = page.getByRole('dialog', { name: 'The fight so far' });
    await expect(sheet.locator('tbody tr')).toHaveCount(round + 1);
    const rows = await sheet.locator('tbody tr').evaluateAll((all) => all.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent!.replace('−', '-'))));
    let [you, his] = [Number(rows[0]![4]), Number(rows[0]![6])];
    expect([you, his]).toEqual([battle.max.you, battle.max.boss]);
    for (const r of rows.slice(1)) {
      [you, his] = [Math.max(0, you + Number(r[3])), Math.max(0, his + Number(r[5]))];
      expect([Number(r[4]), Number(r[6])]).toEqual([you, his]);
    }
    for (const [who, life] of [['you', you], ['boss', his]] as const) await expect(page.locator(`.life.${who} [role=meter]`)).toHaveAttribute('aria-valuenow', String(life));
    await page.context().close();
  }
});

test('the end: stars, what is left, the best round and the last one, and no ranking', async ({ browser }) => {
  for (const won of [true, false]) {
    const { table, before } = findBattle('goblin', MOMENTS[won ? 'won' : 'lost']!, { well: won, level: won ? 'easy' : 'medium' });
    const battle = fightOf(table);
    const rounds = fightHistory(battle, table.state.game.history);
    const page = await sit(browser, before!.table);
    await page.locator(`.hand [data-id="${before!.card}"]`).click();
    const end = page.locator('.battle-end');
    await expect(end).toContainText(won ? `you have ${battle.you} of ${battle.max.you} life left` : `Grik had ${battle.boss} of ${battle.max.boss} life left`);
    await expect(end).toContainText(`Your best blow: ${Math.max(...rounds.map((r) => r.toBoss))} in round`);
    await expect(end.locator('.stars')).toHaveCount(won ? 1 : 0);
    await expect(page.locator('.last-round')).toContainText(`${minus(rounds.at(-1)!.toBoss)} Grik`);
    await onlyYours(page);
    await page.context().close();
  }
});

test('Dax: your partner and his helper are marked, and the blow on the table begins with half of your points', async ({ browser }) => {
  const half = (t: Played['table']) => MOMENTS['both']!(t) && (t.state.game.history.at(-1)!.scoreDelta[YOU_ID] ?? 0) > 0 && (t.state.game.history.at(-1)!.scoreDelta['mate'] ?? 0) > 0;
  const { table, before } = findBattle('demon', half);
  const page = await sit(browser, before!.table, { reducedMotion: 'no-preference' });
  await expect(page.locator('.seat[data-seat=mate] .seat-tag')).toHaveText('partner');
  await expect(page.locator('.seat[data-seat=boss] .seat-tag')).toHaveText('boss');
  await expect(page.locator('.seat[data-seat=head2] .seat-tag')).toHaveText('with Dax');
  await onlyYours(page);
  await stopAt(page, '.blow-stage', 1);
  await page.locator(`.hand [data-id="${before!.card}"]`).click();
  await expect(page.locator('.blow-word')).toHaveText('Half of your points', { timeout: 30_000 });
  await expect(page.locator('.battle-damage')).toContainText(`−${fightOf(table).blows.at(-1)!.toBoss} Dax`);
  await expect(page.locator('.deeds')).toContainText("half of Unicorn Una's");
});

test('seven at the table, teams, stacked decks and a fifth colour: no plate, card or word lies on another, on a laptop and on the smallest phone', async ({ browser }) => {
  test.slow();
  for (const boss of ['king', 'demon', 'siren', 'kraken', 'queen'] as const) {
    const tables = (['full', 'both'] as const).map((m) => findBattle(boss, MOMENTS[m]!, { name: 'You' }).table);
    for (const [width, height] of [[1366, 625], [844, 390], [667, 331]] as const) for (const table of tables) {
      const phone = height < 500;
      const page = await sit(browser, table, { viewport: { width, height }, hasTouch: phone, isMobile: phone });
      await settle(page);
      // (Small letters are for tables.spec.ts; a long name may end in dots; the boss speaks over whatever is there; the tab "YOUR TURN" may lie under a card's shadow.)
      const wrong = (await faults(page)).filter((f) => (f.kind === 'covered' || f.kind === 'cut' || f.kind === 'outside') && !/battle-say/.test(f.by) && !/turn-flag/.test(f.what)
        // Stacked decks: your second card lies half over your first, on purpose (D-190).
        && !(boss === 'siren' && /cardwrap|card-shadow/.test(f.by) && /pcard|figure/.test(f.what)));
      expect(wrong.map((f) => `${boss} ${width}: ${f.kind} ${f.what} < ${f.by} "${f.text}" ${f.much}`)).toEqual([]);
      await page.context().close();
    }
  }
});
