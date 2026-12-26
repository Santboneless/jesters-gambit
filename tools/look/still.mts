// Does anything move or change its size during a round (D-085)? Plays one round step by step at one table, in every mode and window,
// and says for each part where it was at first and what it did (TEST-31).
//   npm run build:web && E2E_PORT=5700 node tools/look/still.mts [windows=667x331] [players=4,6] [round=4]
import { chromium } from '@playwright/test';
import { startServer } from '../../e2e/server.ts';
import { SKIP, installSpeed } from '../../e2e/speed.ts';
import { installPretended, moments, newGame, show } from '../../e2e/tables.ts';
import type { Table } from '../../e2e/tables.ts';

const asked = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=') as [string, string]));
const MODES: Record<string, Table['modifiers']> = {
  plain: {}, halfBlind: { halfBlind: true }, sideBets: { sideBets: true }, sword: { doubleEdge: true }, chaos: { chaos: true }, teams: { teams: true },
  everything: { halfBlind: true, sideBets: true, doubleEdge: true, chaos: true, teams: true },
};
const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199));
const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const window of (asked['windows'] ?? '1366x625,1366x768,1536x730,1920x950,2560x1300,844x390,667x331').split(',')) {
  const [width, height] = window.split('x').map(Number) as [number, number];
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: height < 500, isMobile: height < 500, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { localStorage.setItem('jg-met-jester', '1'); sessionStorage.setItem('jg-entered', '1'); });
  const page = await ctx.newPage();
  await installPretended(page);
  await installSpeed(page, SKIP);
  await page.goto(server.url);
  for (const [mode, modifiers] of Object.entries(MODES)) for (const players of (asked['players'] ?? '3,4,6,8,12').split(',').map(Number)) {
    if (modifiers!.teams && players % 2) continue;
    const first = new Map<string, string>();
    const said = new Set<string>();
    let fresh = true;
    for (const m of moments(newGame(players, { modifiers }), Number(asked['round'] ?? 4))) {
      if (m.name === 'results') continue; // they lie over it
      await show(page, m.state, { fresh });
      fresh = false;
      const now = await page.evaluate(() => {
        const all: [string, string][] = [];
        const add = (key: string, e: Element | null) => { if (!e) return; const r = e.getBoundingClientRect(); all.push([key, [r.x, r.y, r.width, r.height].map(Math.round).join(' ')]); };
        add('the table', document.querySelector('.arena'));
        add('the bar below', document.querySelector('.actionbar'));
        add('the hand', document.querySelector('.hand'));
        add('a card of the hand (size)', null);
        for (const e of document.querySelectorAll('.seat')) add(`plate of ${e.querySelector('.seat-name-text')?.textContent}`, e);
        for (const e of document.querySelectorAll('.topbar > *')) add(`top bar: ${[...e.classList].filter((c) => !/^(tight|over|high|even|under|active)$/.test(c))[0] ?? e.tagName}`, e);
        const card = document.querySelector('.hand .cardbtn') as HTMLElement | null;
        if (card) all.push(['a card of the hand (size)', `${card.offsetWidth} ${card.offsetHeight}`]);
        return all;
      });
      for (const [key, at] of now) {
        const was = first.get(key);
        if (was === undefined) { first.set(key, at); continue; }
        const far = Math.max(...at.split(' ').map((v, i) => Math.abs(Number(v) - Number(was.split(' ')[i]))));
        if (far > 1 && !said.has(`${key} ${at}`)) { said.add(`${key} ${at}`); console.log(`${window} ${mode} ${players}p ${m.name}: ${key} ${was} > ${at}`); }
      }
    }
  }
  console.log(`${window} done`);
  await ctx.close();
}
await browser.close();
await server.stop();
