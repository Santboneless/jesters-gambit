// 45 weeks from January 2027 on: every kind of week (D-137) in three windows, every phase of every round, pressed with a real
// mouse or finger, and some with a reload in the middle. Five minutes, so only when asked for, after work on the table:
//   WEEKS=all npx playwright test -c e2e --project=chromium weeks.spec.ts
// SHOTS=<folder> keeps a picture of every phase, and log.jsonl with what can only be reached by scrolling or is cut off.
import { appendFileSync, mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { daysBefore } from '../apps/web/src/daily.ts';
import { MIXES, mixOf, handsOf } from '../apps/web/src/weekly.ts';
import { unreachable } from './reach.ts';
import type { Ask } from './reach.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';

test.skip(!process.env['WEEKS'], 'only with WEEKS=all');

let server: TestServer;
test.beforeEach(async ({}, info) => { server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex); });
const open: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(open.splice(0).map((c) => c.close())); await server.stop(); });
const SHOTS = process.env['SHOTS'];

const WIN = [[1366, 625, false], [844, 390, true], [667, 331, true]] as const;
WIN.forEach(([width, height, touch], wi) => {
  for (let i = 0; i < MIXES.length; i++) {
    // Every window gets weeks of its own, so that other orders of cards turn up.
    const monday = daysBefore('2027-01-04', -7 * (i + 15 * wi));
    const look = (i + wi) % 2 ? 'clockwork' : 'medieval';
    const name = `${mixOf(monday).name} ${width}x${height} ${look}`;
    test(name, async ({ browser }) => {
      test.setTimeout(240_000);
      const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
      open.push(ctx);
      await ctx.addInitScript((look) => {
        localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
        localStorage.setItem('jg-look', look);
        sessionStorage.setItem('jg-entered', '1');
        localStorage.setItem('jg-met-jester', '1');
      }, look);
      const page = await ctx.newPage();
      await installSpeed(page, SKIP);
      const wrong = new Set<string>();
      const notes = new Set<string>();
      page.on('pageerror', (e) => wrong.add(`error: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error') wrong.add(`console: ${m.text()}`); });
      const [y, m, d] = monday.split('-').map(Number) as [number, number, number];
      await page.clock.setFixedTime(new Date(y, m - 1, d + 2, 21, 0));
      const press = async (l: Locator, what: string) => {
        try { await (touch ? l.tap({ timeout: 4000 }) : l.click({ timeout: 4000 })); } catch (e) {
          wrong.add(`can't be pressed: ${what}: ${String(e).split('\n').slice(0, 2).join(' ')}`);
          await l.evaluate((b) => (b as HTMLElement).click(), undefined, { timeout: 2000 }).catch(() => {});
        }
      };
      let shot = 0; const seen = new Set<string>();
      const pic = async (what: string, always = false) => {
        if (!SHOTS || (seen.has(what) && !always)) return; seen.add(what);
        mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: `${SHOTS}/${wi}-${String(i).padStart(2, '0')}-${String(shot++).padStart(2, '0')}-${what.replace(/\W+/g, '-')}.png` });
      };
      const settle = () => page.evaluate(async () => {
        const where = () => [...document.querySelectorAll('.arena, .seat, .trick figure, .action-main, .overlay-panel, .prompt button, .hand .cardbtn')].map((e) => Object.values(e.getBoundingClientRect().toJSON()).join()).join('|');
        for (let same = 0, last = '', i = 0; same < 4 && i < 60; i++) { await new Promise(requestAnimationFrame); const now = where(); same = now === last ? same + 1 : 0; last = now; }
      });
      const ask = async (at: string, asks: Ask[]) => {
        await settle();
        for (const w of await unreachable(page, asks)) wrong.add(`${at}: ${w}`);
        for (const w of await unreachable(page, asks.filter((a) => a.how === 'scrolls').map((a) => ({ ...a, how: 'now' })))) notes.add(`${at}: only by scrolling: ${w}`);
        const side = await page.evaluate(() => {
          const out: string[] = [];
          if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page scrolls sideways');
          if (document.documentElement.scrollHeight > innerHeight + 1) out.push(`page scrolls down ${document.documentElement.scrollHeight - innerHeight}`);
          for (const e of document.querySelectorAll<HTMLElement>('.prompt h2, .prompt p, .topbar *, .badge, .chip, .overlay-panel h2, .overlay-panel h3, button'))
            if (!e.matches('.menu-label') && e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && e.clientWidth) out.push(`cut: .${e.className} "${e.textContent!.slice(0, 40)}"`);
          return out;
        });
        for (const s of side) notes.add(`${at}: ${s}`);
      };
      const MENU: Ask = { what: '.topbar button.menu-btn', how: 'now' };
      const Q: Ask = { what: '.prompt h2', how: 'now' };
      await page.goto(`${server.url}/#weekly`);
      const go = page.getByRole('button', { name: "Let's play" });
      await expect(go).toBeInViewport({ ratio: 1 });
      await pic('rules');
      await press(go, "Let's play");
      const reload = i % 5 === 2 ? 3 : 0; let reloaded = false;
      for (let n = 0; n < 400; n++) {
        const h = await page.waitForFunction(() => {
          const on = (s: string) => [...document.querySelectorAll<HTMLButtonElement>(s)].some((b) => !b.disabled);
          if (document.querySelector('.herald, .trump-reveal')) return false;
          const round = Number(document.querySelector('.round')?.textContent?.match(/Round (\d+)/)?.[1] ?? 0);
          const s = on('.next-round-btn') ? 'results' : document.querySelector('.overlay-foot button') ? 'over' : on('.coin-calls button') ? 'coin' : on('.de-panel button') ? 'sword' : on('.prompt button.bid') ? 'bid' : on('.hand .cardbtn.legal') ? 'play' : '';
          return s ? { s, round, trick: document.querySelectorAll('.trick figure').length, key: `${round} ${s} ${document.querySelectorAll('.hand .cardbtn').length}` } : false;
        }, undefined, { timeout: 60_000, polling: 30 });
        const { s, round, trick } = (await h.jsonValue()) as { s: string; round: number; trick: number };
        const at = `round ${round} (${handsOf(monday)[round - 1]} cards) ${s}`;
        if (s === 'bid') {
          const bets = await page.locator('.side-bet').count() > 0;
          await ask(at, [MENU, Q, { what: '.prompt button.bid', how: 'scrolls' }, ...(bets ? [{ what: '.side-bet button', how: 'scrolls' } as Ask] : [])]);
          await pic(`bid${bets ? ' bets' : ''}${round === 5 ? ' last' : ''}`);
          if (bets) {
            await press(page.locator('.side-bet button').last(), 'side bet: whom');
            await ask(`${at} with side bet`, [Q, { what: '.prompt button.bid', how: 'scrolls' }, { what: '.side-bet button', how: 'scrolls' }]);
            await pic(`bid bets open${round === 5 ? ' last' : ''}`);
            await press(page.locator('.side-bet button.num').first(), 'side bet: number');
          }
          const bids = page.locator('.prompt button.bid:enabled');
          await press(round % 2 ? bids.nth(1) : bids.last(), 'bid');
        } else if (s === 'sword') {
          const free = page.locator('.de-panel .sb-btn:enabled').filter({ hasNotText: 'Decline' });
          await ask(at, [Q, { what: '.de-panel button', how: 'scrolls' }]);
          await pic('sword');
          if (await free.count()) {
            await press(free.last(), 'sword: whom');
            await ask(`${at}, chosen`, [Q, { what: '.de-panel button', how: 'scrolls' }]);
            await pic('sword chosen');
            const num = page.locator('.de-panel button.num:enabled');
            if (round % 2 && await num.count()) await press(num.first(), 'sword: number');
            else await press(page.locator('.de-panel button', { hasText: 'Decline' }), 'decline');
          } else await press(page.locator('.de-panel button', { hasText: 'Decline' }), 'decline');
        } else if (s === 'play') {
          if (reload === round && !reloaded && trick) {
            reloaded = true;
            const where = () => page.evaluate(() => [document.querySelector('.round')?.textContent, ...[...document.querySelectorAll('.hand .cardbtn, .trick figure')].map((e) => e.getAttribute('aria-label') ?? e.textContent)].join('|'));
            const was = await where();
            await page.reload();
            await expect.poll(where).toBe(was);
          }
          const all: Ask[] = [MENU, Q, ...(trick ? [{ what: '.trick figure', how: 'peeks' } as Ask] : [])];
          await ask(at, all);
          if (trick > 1) await pic(`play${round === 5 ? ' last' : ''}`);
          await press(page.locator('.hand .cardbtn.legal').first(), 'card');
        } else if (s === 'coin') {
          await ask(at, [{ what: '.coin-calls button', how: 'now' }]); await pic('coin');
          await press(page.locator('.coin-calls button').first(), 'coin');
        } else {
          await ask(at, [MENU, { what: '.overlay-foot button, .next-round-btn', how: 'now' }, { what: '.summary thead th', how: 'scrolls' }, { what: '.summary tr > :is(:first-child, :last-child)', how: 'scrolls' }]);
          await pic(s === 'over' ? 'over' : round >= 3 ? 'results later' : 'results');
          if (s === 'over') { await ask(at, [{ what: '.daily-text', how: 'scrolls' }]); break; }
          await press(page.locator('.next-round-btn'), 'next round');
        }
        await page.waitForTimeout(60); // the press has been drawn
      }
      const res = await page.evaluate((k) => JSON.parse(localStorage.getItem('jg-weekly') ?? '{}')[k], monday);
      if (!res?.result) wrong.add('no result saved');
      if (SHOTS) appendFileSync(`${SHOTS}/log.jsonl`, JSON.stringify({ name, monday, wrong: [...wrong], notes: [...notes], result: res?.result }) + '\n');
      expect([...wrong]).toEqual([]);
    });
  }
});
