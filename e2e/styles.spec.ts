// Every page brings its stylesheet when it is first opened (later.tsx), and it stays for as long as the game is open. A class name
// that two pages use then changes the other page too: on 26 December the marks of the four roads were called like those of the
// bids, and after a visit to the Road every table had stacked bids and higher plates. Here every page gets the stylesheets of all
// the others, and nothing on it may change. If something does: give the class in the newer stylesheet a name of its own.
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
import { skipTale } from './told.ts';

const SHEETS = readdirSync(resolve(import.meta.dirname, '../apps/web/dist/assets')).filter((f) => f.endsWith('.css'));

let server: TestServer;
let ctx: BrowserContext;
test.beforeEach(async ({}, info) => { server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex); });
test.afterEach(async () => { await ctx.close(); await server.stop(); });

async function profile(browser: Browser): Promise<void> {
  ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await skipTale(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    localStorage.setItem('jg-story', JSON.stringify({ goblin: { stars: 2, losses: 1 } })); // some achievements are on their way
  });
}
async function open(hash: string): Promise<Page> {
  const page = await ctx.newPage();
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/${hash}`);
  return page;
}

/** What the stylesheets of the other pages change here, whether they were loaded before this page or after it. */
async function changes(page: Page): Promise<string[]> {
  return page.evaluate(async (sheets) => {
    const links = () => [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
    const read = () => [...document.querySelectorAll('body, body [class]:not(svg *)')].map((e) => {
      const style = getComputedStyle(e);
      return { e, all: Object.fromEntries([...style].filter((k) => !k.startsWith('animation')).map((k) => [k, style.getPropertyValue(k)])) };
    });
    type Look = ReturnType<typeof read>;
    const name = (e: Element) => `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}`;
    const between = (a: Look, b: Look) => a.length !== b.length || a.some(({ e }, i) => e !== b[i]!.e) ? ['another page'] : a.flatMap(({ e, all }, i) => {
      const other = Object.keys(all).filter((k) => all[k] !== b[i]!.all[k]);
      return other.length ? [`${name(e.parentElement ?? e)} > ${name(e)}: ${other.slice(0, 5).map((k) => `${k} ${all[k]} -> ${b[i]!.all[k]}`).join('; ')}`] : [];
    });
    const here = links().map((l) => l.href.split('/').pop()!);
    const others = sheets.filter((f) => !here.includes(f));
    if (!others.length) return ['there is no other stylesheet: this tests nothing'];
    const own = links().find((l) => !l.href.includes('/index-')) ?? null;
    const found = new Set<string>();
    for (const place of [null, own]) {
      for (let tries = 1; ; tries++) {
        const before = read();
        const added = await Promise.all(others.map((f) => new Promise<HTMLLinkElement>((done, fail) => {
          const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `assets/${f}`, onerror: fail });
          l.onload = () => done(l);
          document.head.insertBefore(l, place);
        })));
        const now = read();
        for (const l of added) l.remove();
        // Without them it is as it was before? Then it was them. Else the page went on by itself meanwhile: once more.
        if (!between(before, read()).length) { for (const x of between(before, now)) found.add(x); break; }
        if (tries === 50) return ['this page never comes to rest'];
        await new Promise((done) => requestAnimationFrame(done));
      }
    }
    return [...found].slice(0, 20);
  }, SHEETS);
}

test('the stylesheets of all other pages change nothing at the table', { tag: '@quick' }, async ({ browser }) => {
  await profile(browser);
  const page = await open('#free');
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page.locator('.prompt button.bid:enabled').first()).toBeVisible();
  expect(await changes(page)).toEqual([]);
});

const guide = async (p: Page) => { await p.getByRole('button', { name: /How to play/ }).first().click(); await p.locator('.how').waitFor(); };
const settings = async (p: Page) => { await p.getByRole('button', { name: 'Settings', exact: true }).click(); await p.locator('.prefs').waitFor(); };
for (const [name, hash, there] of [
  ['the home page', ''], ['How to play', '', guide], ['Solo', '#solo'], ['the set-up page', '#free'], ['the story', '#story'],
  ['the statistics', '#stats'], ['the achievements', '#achievements'], ['Settings', '', settings], ['ranked play', '#ranked'], ['the Road', '#road'], ['Sealed Fate', '#extreme'],
] as [string, string, ((p: Page) => Promise<void>)?][]) {
  test(`nor on ${name}`, async ({ browser }) => {
    await profile(browser);
    const page = await open(hash);
    await expect(page.locator('h1').first()).toBeVisible();
    await there?.(page);
    expect(await changes(page)).toEqual([]);
  });
}
