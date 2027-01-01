// Card backs and tablecloths that players earn (D-133): earned in a game, put on in Settings, seen at the table. What earns
// which one, and what a choice that no longer counts gives, is tested in apps/web/test/covers.test.ts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { cardsPlayedThisRound, chooseBotMove, createRng, getPlayerView, sortHand } from '@wizard/game-engine';
import { YOU, botMove, newDaily, nextStep, withGame, yourMove } from '../apps/web/src/daily.ts';
import type { Daily } from '../apps/web/src/daily.ts';
import { begin, isOver, nextStep as nextTurn, write, yourMove as turn } from '../apps/web/src/savegame.ts';
import { BATTLE, battleOf } from '../apps/web/src/savekinds.ts';
import type { BattleFrom } from '../apps/web/src/savekinds.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, setSpeed } from './speed.ts';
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

/** A page past the title page, silent and without animations; `saves` is what the browser has kept from before. */
async function openPage(browser: Browser, saves: Record<string, string> = {}, opts: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 }, ...opts });
  await skipTale(ctx);
  open.push(ctx);
  await ctx.addInitScript((saves) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    if (localStorage.getItem('test-saved')) return;
    localStorage.setItem('test-saved', '1');
    for (const [k, v] of Object.entries(saves)) localStorage.setItem(k, v);
  }, saves);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 1, 21, 0));
  await installSpeed(page, SKIP);
  return page;
}
/** The daily deal of 1 December, won, up to the last card that is yours. */
function oneCardLeft(): string {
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
  return JSON.stringify(withGame({}, before));
}
/** A battle of the story against the witch, saved (D-191) just before the move with which a hard bot in your seat wins it, and the place of that card in the hand. */
function almostWon(): { save: string; hand: number } {
  for (let seed = 1; seed < 100; seed++) {
    const from: BattleFrom = { boss: 'witch', level: 'medium', name: 'You', dealer: 1, seed };
    let t = begin(BATTLE, from);
    let last = { save: '', hand: -1 };
    while (!isOver(BATTLE, t)) {
      const { game } = t.state;
      if (BATTLE.actor(t.state, t.from) !== YOU) { t = nextTurn(BATTLE, t)!; continue; }
      const move = game.phase === 'duel' ? BATTLE.quick(t.state, YOU, Math.random)! : botMove(game, YOU, `you ${seed}`, 'hard')!;
      last = { save: write(BATTLE, t), hand: 'cardId' in move ? sortHand(getPlayerView(game, YOU).hand).findIndex((c) => c.id === move.cardId) : -1 };
      const r = turn(BATTLE, t, move);
      if (!r.ok) throw new Error(r.error.message);
      t = r.table;
    }
    if (last.hand >= 0 && battleOf(t.state, t.from).winner === 'you') return last;
  }
  throw new Error('no battle is won');
}
const won = (...ids: string[]) => JSON.stringify({ have: Object.fromEntries(ids.map((id) => [id, 'before'])), modes: [] });
const beaten = (...ids: string[]) => JSON.stringify(Object.fromEntries(ids.map((id) => [id, { stars: { medium: 1 }, losses: 0 }])));
const cover = (page: Page, id: string, kind = 'back') => page.locator(`.${kind}s .cover[data-id="${id}"]`);
const saved = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const openLook = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Look' }).click();
  await expect(cover(page, 'own')).toBeVisible();
};
/** The table as painted, without what lies on it: its average colour in front of you, and how light its lightest places are. */
const cloth = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('.table-scene > canvas')!;
  const { data } = c.getContext('2d')!.getImageData(Math.floor(c.width * 0.35), Math.floor(c.height * 0.45), Math.floor(c.width * 0.3), Math.floor(c.height * 0.3));
  const sum = [0, 0, 0];
  const light: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i]!, data[i + 1]!, data[i + 2]!];
    rgb.forEach((v, k) => { sum[k]! += v; });
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    light.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }
  light.sort((a, b) => a - b);
  const [r, g, b] = sum.map((v) => Math.round(v / light.length)) as [number, number, number];
  return { r, g, b, light: light[Math.floor(light.length * 0.95)]! };
});

test('a won game earns a card back: chosen in Settings, it lies on the table, also after a reload', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await openPage(browser, { 'jg-daily-4': oneCardLeft() });
  await page.goto(server.url);
  await openLook(page);
  await expect(cover(page, 'own')).toBeChecked();
  await expect(cover(page, 'crown')).toHaveAttribute('aria-disabled', 'true');
  await expect(cover(page, 'crown')).toContainText('Win a game.');
  await expect(cover(page, 'moth')).toContainText('Beat boss 5 of story mode.'); // no name before you meet
  await cover(page, 'crown').click({ force: true });
  await expect(cover(page, 'own')).toBeChecked();
  expect(await saved(page, 'jg-back')).toBeNull();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.goto(`${server.url}/#daily`);
  await page.locator('.cardbtn.legal').click();
  await expect(page.getByRole('region', { name: /^New achievement/ })).toBeVisible({ timeout: 30_000 });

  await page.goto(server.url);
  await openLook(page);
  await expect(cover(page, 'crown')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(cover(page, 'crown')).toHaveText('The crown');
  await cover(page, 'crown').click();
  await expect(cover(page, 'crown')).toBeChecked();
  await expect(cover(page, 'own')).not.toBeChecked();

  // At the table: half-blind, where one of your cards lies face down.
  await page.goto(`${server.url}/#free`);
  await page.reload();
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  await page.getByText('Half-blind bidding').click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  const play = await page.evaluate(() => window.setInterval(() => {
    if (document.querySelector('.hand .facedown')) return;
    const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
    (pick('.next-round-btn') ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
  }, 100));
  const back = page.locator('.hand .facedown .pcard.back');
  await expect(back).toHaveClass(/own/, { timeout: 90_000 });
  await page.evaluate((t) => clearInterval(t), play);
  await expect(back).toHaveCount(1);
  const [card, picture] = [await back.boundingBox(), await back.locator('svg').boundingBox()];
  expect(picture!.width).toBeGreaterThan(card!.width * 0.9);
  // Changed in the middle of a game, and back again.
  await page.getByRole('button', { name: 'Menu' }).click();
  await openLook(page);
  await cover(page, 'own').click();
  await page.getByRole('button', { name: 'Resume game' }).click();
  await expect(back).not.toHaveClass(/own/);
  expect(await saved(page, 'jg-back')).toBeNull();
});

test('the first win against a boss of the story says which card back it brings, in sight; the next win says nothing', async ({ browser }) => {
  const { save, hand } = almostWon();
  for (const before of [beaten('goblin'), beaten('goblin', 'witch')]) {
    const page = await openPage(browser, { 'jg-story': before, 'jg-achievements': won('start', 'boss', 'win'), 'jg-story-battle': save }, { viewport: { width: 1366, height: 650 } });
    await page.goto(`${server.url}/#story`);
    await page.getByRole('button', { name: 'Go on fighting' }).click();
    await expect(page.locator('.hand .cardbtn.legal').first()).toBeVisible();
    await page.locator('.hand .cardbtn').nth(hand).click();
    await expect(page.locator('.overlay-panel h2.ribbon')).toContainText('Victory!', { timeout: 30_000 });
    await expect(page.locator('.battle-end .stars')).toBeInViewport({ ratio: 1 });
    if (before === beaten('goblin')) await expect(page.locator('.new-covers')).toContainText('card back “Night moth”');
    else await expect(page.getByText('Night moth')).toHaveCount(0);
  }
});

test('without a choice nothing more is loaded; a choice that was not earned gives the theme\'s own', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  const files: string[] = [];
  page.on('request', (r) => files.push(r.url()));
  await page.goto(`${server.url}/#daily`);
  await expect(page.locator('.table-scene > canvas')).toBeVisible();
  const green = await cloth(page);
  expect(green.g).toBeGreaterThan(green.b);
  expect(files.filter((f) => /covers|coverpicker/.test(f))).toEqual([]);
  await page.evaluate(() => { localStorage.setItem('jg-cloth', 'water'); localStorage.setItem('jg-back', 'nonsense'); });
  await page.reload();
  await expect(page.locator('.table-scene > canvas')).toBeVisible();
  expect(await cloth(page)).toEqual(green);
  await page.goto(server.url);
  await openLook(page);
  await expect(cover(page, 'own')).toBeChecked();
  await expect(cover(page, 'own', 'cloth')).toBeChecked();
  // The boss is beaten: the same choice counts.
  await page.evaluate((b) => localStorage.setItem('jg-story', b), beaten('hydra'));
  await page.goto(`${server.url}/#daily`);
  await page.reload();
  await expect(page.locator('.table-scene > canvas')).toBeVisible();
  const water = await cloth(page);
  expect(water.b).toBeGreaterThan(water.r + 15);
});

test('no cloth is lighter at the table than the old green one, in both themes', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openPage(browser, { 'jg-achievements': won('hard', 'week', 'nine', 'single', 'promise'), 'jg-story': beaten('hydra', 'sphinx', 'jester') });
  await page.goto(`${server.url}/#daily`);
  const canvas = page.locator('.table-scene > canvas');
  await expect(canvas).toBeVisible();
  const old = (await cloth(page)).light;
  for (const look of ['medieval', 'clockwork']) {
    const seen = new Set<string>();
    for (const id of ['', 'leather', 'night', 'water', 'royal', 'moss', 'slate', 'sand', 'cap']) {
      await page.evaluate(([l, c]) => { localStorage.setItem('jg-look', l!); localStorage.setItem('jg-cloth', c!); }, [look, id]);
      await page.reload();
      await expect(canvas).toBeVisible();
      const { r, g, b, light } = await cloth(page);
      expect(light, `${look}, ${id || 'its own'}`).toBeLessThanOrEqual(old * 1.02);
      seen.add([r, g, b].join());
    }
    expect(seen.size).toBe(9);
  }
});

for (const way of ['keyboard', 'touch', 'controller'] as const) {
  test(`choosing a cloth with ${way} on a screen of 320 px`, async ({ browser }) => {
    const page = await openPage(browser, { 'jg-achievements': won('win', 'week') }, { viewport: { width: 320, height: 640 }, ...(way === 'touch' ? { hasTouch: true } : {}) });
    if (way === 'controller') await page.addInitScript(() => {
      const pad = { index: 0, id: 'made up', connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
      navigator.getGamepads = () => [pad as unknown as Gamepad];
      document.hasFocus = () => true;
      Object.assign(window, { __press: (i: number, on: boolean) => Object.assign(pad.buttons[i]!, { pressed: on, value: on ? 1 : 0 }) });
    });
    await page.goto(server.url);
    await openLook(page);
    await setSpeed(page, 1); // in fast time a short press is a long one, and goes on and on
    if (way === 'controller') await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: navigator.getGamepads()[0] })));
    const looked = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
    const press = async (key: string, button: number) => {
      if (way === 'keyboard') return page.keyboard.press(key);
      for (const on of [true, false]) { await page.evaluate(([i, on]) => (window as unknown as { __press(i: number, on: boolean): void }).__press(i as number, on as boolean), [button, on] as const); await looked(); }
    };
    /** Whole, and not under the buttons that stay at the lower edge. */
    const inSight = (id: string, kind: string) => cover(page, id, kind).evaluate((e) => {
      const [r, bar] = [e.getBoundingClientRect(), document.querySelector('.prefs > .modal-actions')!.getBoundingClientRect()];
      return r.top >= 0 && r.bottom <= bar.top + 1 && r.left >= 0 && r.right <= innerWidth;
    });
    const down = async (id: string, kind: string) => {
      for (let i = 0; i < 40 && !(await cover(page, id, kind).evaluate((e) => e === document.activeElement)); i++) await press('ArrowDown', 13);
      await expect(cover(page, id, kind)).toBeFocused();
      expect(await inSight(id, kind)).toBe(true);
    };
    if (way === 'touch') {
      await cover(page, 'leather', 'cloth').tap({ force: true });
      await expect(cover(page, 'own', 'cloth')).toBeChecked();
      await cover(page, 'night', 'cloth').tap();
    } else {
      if (way === 'controller') await press('', 0); // the first press only wakes it up
      await down('leather', 'cloth'); // not yours: you get there, read what it takes, and nothing happens
      await press('Enter', 0);
      await expect(cover(page, 'own', 'cloth')).toBeChecked();
      await down('night', 'cloth');
      await press('Enter', 0);
    }
    await expect(cover(page, 'night', 'cloth')).toBeChecked();
    expect(await saved(page, 'jg-cloth')).toBe('night');
    expect(await page.locator('.prefs-page').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('the coin, the frame of your plate and your title: chosen in Settings, seen in a fight (D-200)', async ({ browser }) => {
  const { save } = almostWon();
  const page = await openPage(browser, { 'jg-achievements': won('win', 'dice', 'five', 'fire'), 'jg-story': beaten('goblin'), 'jg-story-battle': save, 'wizard.name': 'Ana' });
  await page.goto(server.url);
  await openLook(page);
  await expect(cover(page, 'title-walk', 'title')).toHaveAttribute('aria-disabled', 'true');
  for (const [kind, id] of [['coin', 'coin-silver'], ['frame', 'frame-copper'], ['title', 'title-dragon']] as const) {
    await expect(cover(page, 'own', kind)).toBeChecked();
    await cover(page, id, kind).click();
    await expect(cover(page, id, kind)).toBeChecked();
    expect(await saved(page, `jg-${kind}`)).toBe(id);
  }
  // Also after a reload; and it changes no size.
  await page.goto(`${server.url}/#story`);
  await page.reload();
  await page.getByRole('button', { name: 'Go on fighting' }).click();
  const me = page.locator('.arena .seat.me');
  await expect(me).toHaveCSS('border-top-color', 'rgb(239, 177, 132)');
  await expect(page.locator('.life.you .life-title')).toHaveText(', Bane of Dragons');
  const size = await me.boundingBox();
  await page.evaluate(() => delete document.documentElement.dataset['frame']);
  expect(await me.boundingBox()).toEqual(size);
});
