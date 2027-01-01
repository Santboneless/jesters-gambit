// A class name that two parts use with different meanings moves things in one of them, and only after the other one was open,
// because each part brings its own style sheet (on 26 December the marks of the four roads made everybody's plate at the
// table higher, #17). So every page and table is looked at twice: with its own sheets, and with those of all other pages before and after them.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startServer } from './server.ts';
import type { ServerMessage } from '@wizard/shared-types';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
import { ends, fateMoments, installPretended, moments, newGame, show } from './tables.ts';
import { skipTale } from './told.ts';

// When a test with the pretended server (tables.ts) fails, saving its trace never ends.
test.use({ trace: 'off' });

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
test.afterEach(() => server.stop());

const ASSETS = resolve(import.meta.dirname, '../apps/web/dist/assets');
/** What every page has anyway, and the other theme, which is meant to change everything. */
const COMMON = /^(index|clockwork)-/;

/** Everything that looks different once the sheets of all other pages are there, as "element: property: before > after (sheet)". */
async function moved(page: Page): Promise<string[]> {
  const sheets = readdirSync(ASSETS).filter((f) => f.endsWith('.css') && !COMMON.test(f)).map((name) => ({ name, css: readFileSync(resolve(ASSETS, name), 'utf8') }));
  expect(sheets.length).toBeGreaterThan(5);
  return page.evaluate((sheets) => {
    const quiet = document.head.appendChild(document.createElement('style'));
    quiet.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
    const all = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => !e.closest('svg, script'));
    const parts = [null, '::before', '::after'] as const;
    const look = () => all.map((e) => parts.map((p) => {
      const s = getComputedStyle(e, p);
      return p && s.content === 'none' ? null : Object.fromEntries([...s].filter((k) => !k.startsWith('--')).map((k) => [k, s.getPropertyValue(k)]));
    }));
    const own = look();
    const first = document.querySelector('link[rel=stylesheet], style')!;
    const found: string[] = [];
    const has = [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map((l) => l.href.split('/').at(-1));
    const others = sheets.filter((x) => !has.includes(x.name));
    /** Everything that is different with these sheets there. */
    const compare = (name: string, css: string, where: 'before' | 'after') => {
      const sheet = document.createElement('style');
      sheet.textContent = css;
      if (where === 'after') document.head.append(sheet);
      else first.after(sheet); // the page's own first sheet is always the common one
      const now = look();
      now.forEach((elements, i) => elements.forEach((style, k) => {
        const old = own[i]![k];
        const e = all[i]!;
        const who = `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}${parts[k] ?? ''}`;
        // Sizes and places follow from the others: the first that isn't one of them says why.
        const props = [...new Set([...Object.keys(old ?? {}), ...Object.keys(style ?? {})])].filter((p) => old?.[p] !== style?.[p]);
        const why = props.filter((p) => !/^(width|height|inline-size|block-size|perspective-origin|transform-origin|top|left|right|bottom|inset-.*)$/.test(p));
        if (why.length) found.push(`${who} (in ${e.parentElement!.className || e.parentElement!.tagName}): ${why.slice(0, 4).map((p) => `${p}: ${old?.[p]} > ${style?.[p]}`).join('; ')} (${name.replace(/-.*/, '')}, ${where})`);
      }));
      sheet.remove();
    };
    // All at once is quick; only if that changes something, one after the other, to say which one it was.
    for (const where of ['before', 'after'] as const) {
      const before = found.length;
      compare('all of them', others.map((x) => x.css).join('\n'), where);
      if (found.length > before) for (const { name, css } of others) compare(name, css, where);
    }
    quiet.remove();
    return [...new Set(found)];
  }, sheets);
}

const quietly = (look: string) => {
  localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
  localStorage.setItem('jg-look', look);
  localStorage.setItem('jg-met-jester', '1');
  sessionStorage.setItem('jg-entered', '1');
};

test('no page changes the look of the table: every phase, all modes at once, Sealed Fate and the coin', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await skipTale(ctx);
  await ctx.addInitScript(quietly, 'medieval');
  const page = await ctx.newPage();
  await installPretended(page);
  await installSpeed(page, SKIP);
  await page.goto(server.url);
  const all = { halfBlind: true, sideBets: true, doubleEdge: true, chaos: true, teams: true };
  const wrong: string[] = [];
  for (const { name, state } of [...moments(newGame(4, { modifiers: all }), 4), ...ends(newGame(4, { rounds: 3 })), ...fateMoments(4, 1)]) {
    if (/^[13]-cards/.test(name)) continue; // two cards show it as well
    await show(page, state);
    wrong.push(...(await moved(page)).map((w) => `${name}: ${w}`));
  }
  expect(wrong).toEqual([]);
  await ctx.close();
});

for (const [name, hash] of [['the home page', ''], ['the games of free play', '#solo'], ['a free game', '#free'], ['the Road', '#road'], ['story', '#story'], ['Sealed Fate', '#extreme'], ['statistics', '#stats'], ['the daily deal', '#daily'], ['the weekly challenge', '#weekly']] as const) {
  test(`no page changes the look of another one: ${name}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    await skipTale(ctx);
    await ctx.addInitScript(quietly, 'medieval');
    const page = await ctx.newPage();
    await installSpeed(page, SKIP);
    await page.goto(`${server.url}/${hash}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    expect(await moved(page)).toEqual([]);
    await ctx.close();
  });
}

test('no page changes the look of another one: every page of How to play', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await skipTale(ctx);
  await ctx.addInitScript(quietly, 'medieval');
  const page = await ctx.newPage();
  await installSpeed(page, SKIP);
  await page.goto(server.url);
  for (const part of ['base', 'options', 'tutorial', 'online', 'story', 'road', 'ranked', 'halfblind', 'teams', 'sidebets', 'sword', 'chaos', 'extreme']) {
    await page.evaluate((page) => history.replaceState({ rules: true, page }, ''), part);
    await page.reload();
    await expect(page.locator('.rules')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect((await moved(page)).map((w) => `${part}: ${w}`)).toEqual([]);
  }
  await ctx.close();
});

test('no page changes the look of another one: ranked play', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await skipTale(ctx);
  await ctx.addInitScript(quietly, 'medieval');
  const page = await ctx.newPage();
  await installPretended(page);
  await installSpeed(page, SKIP);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Ranked play' }).click();
  await expect(page.getByRole('button', { name: 'Find a match' })).toBeVisible();
  const row = (place: number) => ({ place, name: `Player ${place}`, rating: 1500 - place, games: 9, wins: 3, me: place === 2 });
  await page.evaluate((m) => (window as unknown as { __push: (m: unknown[]) => void }).__push([m]), {
    t: 'ranking', me: { rating: 1498, best: 1510, games: 9, wins: 3, place: 2, history: [] }, ladder: [1, 2, 3, 4, 5].map(row), players: 5, inMatch: false,
  } satisfies ServerMessage);
  await expect(page.locator('.rank-list tbody tr')).toHaveCount(5);
  expect(await moved(page)).toEqual([]);
  await ctx.close();
});
