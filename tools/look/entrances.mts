// How the bosses of the story enter: pictures of the entrance, of you against them, and of the Sorcerer who comes out of all their cards.
//   npm run build:web && E2E_PORT=4100 node tools/look/entrances.mts <folder> [bosses=demon,king,sorcerer] [windows=1366x768] [looks=medieval,clockwork]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { BOSS_IDS } from '@wizard/game-engine';
import { startServer } from '../../e2e/server.ts';
import { installSpeed, setSpeed } from '../../e2e/speed.ts';

const [folder = 'pictures', ...rest] = process.argv.slice(2);
const asked = Object.fromEntries(rest.map((a) => a.split('=') as [string, string]));
const bosses = (asked['bosses'] ?? 'demon,king,sorcerer').split(',');
mkdirSync(folder, { recursive: true });
/** By the clock of the page (ms), which runs slowly here, so that a busy computer has time for every picture. */
const ENTERS = [700, 1000, 1350, 2100];
const VERSUS = [500, 1100, 1750];
const SUMMON = [900, 1600, 2300, 2750, 3150, 3700, 5400];
const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199));
const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const window of (asked['windows'] ?? '1366x768').split(',')) for (const look of (asked['looks'] ?? 'medieval,clockwork').split(',')) for (const id of bosses) {
  const [width, height] = window.split('x').map(Number) as [number, number];
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: height < 500, isMobile: height < 500 });
  await ctx.addInitScript(([look, ids, seen]) => {
    if (seen) localStorage.setItem('jg-story-last', '1');
    localStorage.setItem('jg-story-tale', JSON.stringify({ told: ['world:medieval', 'world:clockwork', 'begin', ...ids!.split(',')], due: [] }));
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-look', look!);
    localStorage.setItem('jg-story', JSON.stringify(Object.fromEntries(ids!.split(',').map((id) => [id, { stars: { medium: 1 }, losses: 0 }]))));
  }, [look, BOSS_IDS.filter((x) => x !== 'wizard').join(), id === 'sorcerer' ? '' : 'seen']);
  const page = await ctx.newPage();
  await installSpeed(page, 1);
  page.on('pageerror', (e) => console.log(`${window} ${look}: ${e.message}`));
  const clock = () => page.evaluate(() => performance.now());
  const pictures = async (name: string, times: readonly number[], from: number) => {
    for (const t of times) {
      await page.waitForFunction((until) => performance.now() >= until, from + t, { polling: 'raf', timeout: 120_000 });
      await page.screenshot({ path: `${folder}/${window}-${look}-${name}-${String(t).padStart(4, '0')}.png` });
    }
  };
  await page.goto(`${server.url}/#story`);
  if (id === 'sorcerer') {
    await page.locator('.summon').waitFor();
    await setSpeed(page, 0.12);
    await pictures('sorcerer', SUMMON, await clock() - 150);
  } else {
    const tile = page.locator('.boss-tile').nth(BOSS_IDS.indexOf(id as (typeof BOSS_IDS)[number]));
    await tile.scrollIntoViewIfNeeded();
    await setSpeed(page, 0.12);
    let from = await clock();
    await tile.click();
    await pictures(id, ENTERS, from);
    await setSpeed(page, 2);
    await page.locator('.be').waitFor({ state: 'detached', timeout: 60_000 });
    await setSpeed(page, 0.12);
    from = await clock();
    await page.getByRole('button', { name: 'Fight', exact: true }).click();
    await pictures(`${id}-versus`, VERSUS, from);
  }
  await ctx.close();
}
await browser.close();
await server.stop();
