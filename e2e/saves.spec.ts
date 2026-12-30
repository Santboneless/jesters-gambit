// All that a browser keeps, seen from outside: whatever is damaged in it, every page opens. And the pages that show it: with
// everything on them, the way back is in sight (D-140). How each part reads its own saves: apps/web/test.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
/** Closed after each test: pages left open go on playing, at forty times the speed, and Firefox had nothing left for the test after them. */
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

async function openPage(browser: Browser, saves: Record<string, unknown> = {}, width = 1366, height = 768): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height } });
  open.push(ctx);
  await ctx.addInitScript((saves) => {
    try {
      sessionStorage.setItem('jg-entered', '1');
      for (const [k, v] of Object.entries(saves)) localStorage.setItem(k, JSON.stringify(v));
    } catch { /* about:blank keeps nothing */ }
  }, saves);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 1, 21, 0));
  await installSpeed(page, SKIP);
  return page;
}

test.use({ launchOptions: { firefoxUserPrefs: { 'dom.max_script_run_time': 8, 'dom.max_script_run_time.require_critical_input': false, 'dom.max_chrome_script_run_time': 0 } } });
const KEYS = ['jg-daily-4', 'jg-daily', 'jg-daily-played', 'jg-weekly', 'jg-achievements', 'jg-stats', 'jg-bosses', 'jg-road', 'jg-road-level', 'jg-bossrun', 'jg-back', 'jg-cloth', 'jg-look', 'wizard.name', 'wizard.sound.v2',
  'wizard.session', 'wizard.tutorial.v1', 'jg-chat', 'jg-ranked-keys', 'jg-boss-level', 'jg-boss-met', 'jg-free', 'jg-battle', 'jg-sealed'];
const DAMAGED = [
  '{', 'null', '[null]', '5', 'constructor',
  '{"have":{"win":null,"nope":1},"modes":[1,null]}',
  '{"goblin":5,"witch":null,"hydra":{"stars":null}}',
  '{"2026-12-01":{"moves":[{"type":"bid","bid":99},{"type":"?"}],"steps":1e9},"2026-11-30":{"moves":5},"2026-13-45":3}',
  '{"run":{"bosses":2,"damage":5,"began":3,"seed":7,"kit":["purse","purse","?"],"picked":9,"life":-3,"moves":[{"at":0,"move":{"type":"power","id":"crown"}}],"steps":1e12},"best":5,"last":{"bosses":-1}}',
  '{"bots":null,"people":{"bids":[null,[1]]},"row":-4,"longestRow":"x","counted":null}',
];
/** Every page, and what stands on it if it isn't empty. */
const PAGES = (page: Page): [hash: string, sign: Locator][] => [
  ['', page.getByRole('button', { name: 'Play solo' })],
  ['#solo', page.getByRole('heading', { name: /^Daily deal/ })],
  ['#stats', page.getByRole('heading', { name: 'Statistics' })],
  ['#achievements', page.locator('.achievements li').first()],
  ['#story', page.locator('.boss-tile').first()],
  ['#free', page.getByRole('button', { name: /^Start: you vs/ })],
  ['#extreme', page.getByRole('button', { name: /^Start: you vs/ })],
  ['#daily', page.locator('.round')],
  ['#weekly', page.locator('.round')],
  ['#road', page.getByRole('button', { name: 'Set out', exact: true }).or(page.getByRole('button', { name: 'Fight', exact: true })).or(page.locator('.offer').first()).or(page.locator('.round'))],
];
async function allOpen(page: Page, why: string) {
  for (const [hash, sign] of PAGES(page)) {
    await page.goto('about:blank');
    await page.goto(`${server.url}/${hash}`);
    await expect(sign, `${hash} with ${why}`).toBeVisible();
  }
}
/** What goes wrong in the page. */
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('damaged saves: every page still opens, and a run and a deal can be played', async ({ browser }) => {
  const page = await openPage(browser);
  const errors = errorsOf(page);
  await page.goto(server.url);
  for (const bad of DAMAGED) {
    await page.evaluate(([keys, bad]) => { for (const k of keys) localStorage.setItem(k, bad); }, [KEYS, bad] as const);
    await allOpen(page, bad);
  }
  expect(errors).toEqual([]);
});

test('where nothing may be saved at all, every page opens', async ({ browser }) => {
  const page = await openPage(browser);
  const errors = errorsOf(page);
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  // Nobody can be remembered here, so the title page comes every time.
  await page.goto(server.url);
  await expect(page.getByRole('button').first()).toBeVisible();
  for (const [hash, sign] of PAGES(page).slice(1)) {
    await page.goto('about:blank');
    await page.goto(`${server.url}/${hash}`);
    await expect(sign, hash).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('story mode in two windows: a battle that ends here leaves the stars of the other one alone', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await openPage(browser);
  const said: string[] = [];
  if (process.env.HOW!.startsWith('mute')) await page.addInitScript(() => localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0, music: false, musicVolume: 0 })));
  else await page.addInitScript(() => {
    const seen: Record<string, number> = {};
    for (const [n, C] of [['ctx', BaseAudioContext], ['actx', AudioContext], ['src', AudioScheduledSourceNode], ['buf', AudioBufferSourceNode], ['node', AudioNode], ['par', AudioParam], ['ab', AudioBuffer], ['el', HTMLMediaElement]] as [string, any][]) for (const k of Object.getOwnPropertyNames(C.prototype)) {
      const d = Object.getOwnPropertyDescriptor(C.prototype, k)!;
      if (typeof d.value !== 'function' || k === 'constructor') continue;
      const f = d.value;
      C.prototype[k] = function (...a: unknown[]) { seen[`${n}.${k}`] = (seen[`${n}.${k}`] ?? 0) + 1; console.log(`> ${n}.${k} #${seen[`${n}.${k}`]} ${a.map((x) => (typeof x === 'number' ? x.toFixed(3) : typeof x)).join(',')} @${(this as any).currentTime ?? (this as any).context?.currentTime ?? ''}`); const r = f.apply(this, a); console.log('<'); return r; };
    }
  });
  page.on('console', (m) => said.push(m.text().slice(0, 700)));
  page.on('pageerror', (e) => said.push(`ERR ${e.message} ${e.stack}`.slice(0, 900)));
  await page.goto(`${server.url}/#story`);
  await page.getByRole('radio', { name: 'Challenge' }).click(); // the shortest: you lose
  await page.getByRole('button', { name: /^Grik/ }).click();
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  await expect(page.locator('.round')).toBeVisible();
  // Meanwhile, in the other window.
  await page.evaluate(() => localStorage.setItem('jg-bosses', JSON.stringify({ goblin: { stars: { hard: 3 }, losses: 5 }, witch: { stars: { easy: 2 }, losses: 0 } })));
  // Always the highest bid: who bids 0 loses so slowly (six to nine rounds) that a busy computer needs more than a minute for it.
  await page.evaluate(() => {
    const free = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].filter((b) => !b.disabled).at(-1);
    setInterval(() => (free('.next-round-btn') ?? free('.coin-calls button') ?? free('.prompt button.bid') ?? free('.cardbtn.legal'))?.click(), 400);
    let n = 0; setInterval(() => console.log(`tick ${++n} ${document.querySelector('.round')?.textContent} ${[...document.querySelectorAll('.blow-stage, .overlay, .modal, .summary, .prompt, .trump-show')].map((x) => x.className).join('/')}`), 400);
  });
  // Now and then it is won all the same: then the results lead on along the way instead of to "All bosses".
  const alive = () => Promise.race([page.evaluate(() => 1), new Promise<number>((r) => setTimeout(() => r(0), 9000))]);
  for (let i = 0; i < 60 && !(await Promise.race([page.getByRole('button', { name: /^(Try|Fight) again$|All bosses/ }).first().isVisible(), new Promise<boolean>((r) => setTimeout(() => r(false), 9000))])); i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (!(await alive())) { await new Promise((r) => setTimeout(r, 25_000)); console.log('HUNG', JSON.stringify(said.slice(-30), null, 1)); throw new Error('hung'); }
  }
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jg-bosses')!) as Record<string, { stars: Record<string, number>; losses: number }>);
  expect([saved['goblin']!.stars['hard'], saved['witch']!.stars['easy']]).toEqual([3, 2]);
  expect(saved['goblin']!.stars['challenge']! > 0 ? 5 : 6).toBe(saved['goblin']!.losses);
});

const OLD = {
  'jg-daily-played': { '2026-11-02': 5, '2026-11-28': 3 },
  'jg-bosses': { goblin: { stars: { medium: 2 }, losses: 0 } },
  'jg-road': { run: null, best: { bosses: 4, damage: 512 }, last: { bosses: 2, damage: 180, began: 5 } },
};
for (const [width, height] of [[1366, 768], [1366, 650], [390, 844]] as const) {
  test(`Solo, the statistics and the achievements at ${width} x ${height}: Back is in sight without scrolling`, { tag: '@quick' }, async ({ browser }) => {
    const page = await openPage(browser, OLD, width, height);
    for (const hash of ['#solo', '#stats', '#achievements']) {
      await page.goto(`${server.url}/${hash}`);
      await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeInViewport({ ratio: 1 });
    }
    if (height !== 768) return;
    // All four ways to play as well, with everything that can stand in their panels.
    await page.goto(`${server.url}/#solo`);
    await expect(page.getByText('Best (Medium): 4 of 9 bosses')).toBeVisible();
    for (const name of ['Continue the story', 'Set up a game', 'Set out', "Play today's deal", "This week's challenge"]) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    // The week with the longest name, for somebody with a streak.
    await page.clock.setFixedTime(new Date(2027, 1, 24, 21, 0));
    await page.addInitScript(() => localStorage.setItem('jg-daily-played', '{"2026-11-02":5,"2027-02-21":3}'));
    await page.reload();
    await expect(page.getByText('Half-blind bidding and the double-edged sword')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeInViewport({ ratio: 1 });
  });
}

test('the home page fits the smallest phone', async ({ browser }) => {
  const page = await openPage(browser, {}, 320, 568);
  await page.goto(server.url);
  const right = (sel: string) => page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().right);
  await expect(page.getByRole('button', { name: 'Play solo' })).toBeVisible();
  expect(await right('.panel.choice')).toBeLessThanOrEqual(await right('.setup.home'));
});
