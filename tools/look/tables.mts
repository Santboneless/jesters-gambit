// Looks at every table: all modes, 3 to 12 players, every moment of a round, in all windows and both themes (TEST-31).
//   npm run build:web && E2E_PORT=5700 node tools/look/tables.mts <folder> [modes=plain,chaos] [players=3,12] [windows=667x331] [themes=medieval] [moments=bid] [shots=all|faults|none]
// Writes <folder>/faults.json (every fault once, with where it was seen) and the pictures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { faults } from '../../e2e/lies.ts';
import type { Fault } from '../../e2e/lies.ts';
import { startServer } from '../../e2e/server.ts';
import { SKIP, installSpeed } from '../../e2e/speed.ts';
import { ends, fateMoments, installPretended, moments, newGame, settle, show } from '../../e2e/tables.ts';
import type { Moment, Table } from '../../e2e/tables.ts';

const [folder = 'look', ...rest] = process.argv.slice(2);
const asked = Object.fromEntries(rest.map((a) => a.split('=') as [string, string]));
const list = (key: string, all: readonly string[]) => asked[key]?.split(',') ?? all;

const MODES: Record<string, Table> = {
  plain: { trumpRule: 'standard', forbidBidSumEqualsHandSize: true },
  colours: { trumpRule: 'standard', extraSuits: ['white', 'black'] },
  wheel: { modifiers: { wild: true } },
  blind: { modifiers: { halfBlind: true } },
  bets: { modifiers: { sideBets: true } },
  blindbets: { modifiers: { halfBlind: true, sideBets: true } },
  sword: { modifiers: { doubleEdge: true } },
  chaos: { modifiers: { chaos: true } },
  teams: { modifiers: { teams: true } },
  everything: { forbidBidSumEqualsHandSize: true, modifiers: { halfBlind: true, sideBets: true, doubleEdge: true, chaos: true, teams: true } },
  stacked: { modifiers: { stacked: true } },
  fate: {},
};
const WINDOWS = ['1366x625', '1366x768', '1536x730', '1920x950', '2560x1300', '844x390', '667x331'];
const shots = asked['shots'] ?? 'faults';
const only = asked['moments']?.split(',');

/** Round 1 has one card, round 4 is the usual one, and the last one the fullest. */
function* tables(): Generator<{ name: string; make: () => Moment[] }> {
  for (const mode of list('modes', Object.keys(MODES))) for (const n of list('players', ['3', '4', '5', '6', '7', '8', '9', '10', '11', '12']).map(Number)) {
    if (mode === 'fate') { if (n <= 5) for (const round of [1, 3]) yield { name: `fate-${n}p-r${round}`, make: () => fateMoments(n, round) }; continue; }
    const options = MODES[mode]!;
    const modifiers = { ...options.modifiers, ...(n % 2 ? { teams: false } : {}) };
    if (mode === 'teams' && n % 2) continue;
    const last = newGame(n, { ...options, modifiers }).config.rounds;
    for (const round of list('rounds', ['1', '4', 'last']).map((r) => (r === 'last' ? last : Number(r)))) {
      yield { name: `${mode}-${n}p-r${round}`, make: () => { const g = newGame(n, { ...options, modifiers }); return moments(g, round); } };
    }
    if (!asked['rounds']) yield { name: `${mode}-${n}p-end`, make: () => ends(newGame(n, { ...options, modifiers, rounds: 3 })) };
    // Trump is chosen only when a Sorcerer is turned up: look for such a deal, and with Ana as the dealer.
    if (mode === 'plain' || mode === 'colours') for (let seed = 1; seed < 400; seed++) {
      const g = newGame(n, { ...options, modifiers, seed, firstDealer: 0 });
      if (g.phase === 'chooseTrump') { yield { name: `${mode}-${n}p-trump`, make: () => [{ name: 'trump', state: g }] }; break; }
    }
  }
}

const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199));
const browser = await chromium.launch({ args: ['--mute-audio'] });
mkdirSync(folder, { recursive: true });
async function open(window: string, theme: string): Promise<Page> {
  const [width, height] = window.split('x').map(Number) as [number, number];
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: height < 500, isMobile: height < 500, reducedMotion: 'reduce' });
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-look', look);
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
  }, theme);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note(`${window} ${theme}`, { kind: 'cut', what: 'ERROR', by: '', text: e.message, much: 1, at: '' }));
  await installPretended(page);
  await installSpeed(page, SKIP);
  await page.goto(server.url);
  return page;
}
type Seen = Fault & { times: number; where: string[]; windows: Record<string, number> };
const seen = new Map<string, Seen>();
function note(where: string, f: Fault) {
  const key = `${f.kind}|${f.what}|${f.by}`;
  const old = seen.get(key);
  if (!old) { seen.set(key, { ...f, times: 1, where: [where], windows: { [where.split(' ')[0]!]: 1 } }); return; }
  old.times++;
  const w = where.split(' ')[0]!;
  old.windows[w] = (old.windows[w] ?? 0) + 1;
  if (f.kind === 'small' ? f.much < old.much : f.much > old.much) Object.assign(old, f);
  if (old.where.length < 400) old.where.push(where);
}

const jobs = [...tables()];
const looks = list('windows', WINDOWS).flatMap((w) => list('themes', ['medieval', 'clockwork']).map((t) => [w, t] as const));
let done = 0;
const began = Date.now();
await Promise.all([0, 1].map(async (half) => {
  for (const [i, [window, theme]] of looks.entries()) {
    if (i % 2 !== half) continue;
    const page = await open(window, theme);
    for (const job of jobs) for (const m of job.make()) {
      if (only && !only.includes(m.name)) continue;
      const cards = Number(m.name.match(/^(\d+)-cards/)?.[1] ?? 1);
      if (!only && cards > 1 && cards < m.state.players.length - 1) continue; // one card, and as many as there can be
      const where = `${window} ${theme} ${job.name} ${m.name}`;
      const look = async (where: string) => {
        const wrong = await faults(page);
        for (const f of wrong) note(where, f);
        if (shots === 'all' || (shots === 'faults' && wrong.length)) await page.screenshot({ path: `${folder}/${where.replaceAll(' ', '_')}.jpg`, type: 'jpeg', quality: 70 });
      };
      try {
        await show(page, m.state);
        await look(where);
        // A side bet, and a push with the sword, are two questions one after the other.
        const second = m.name === 'bid' ? page.locator('.side-bet .sb-btn').nth(1) : m.name === 'sword' ? page.locator('.de-panel .sb-btn:enabled').first() : null;
        if (second && await second.count()) { await second.click(); await settle(page); await look(`${where}2`); }
      } catch (e) { note(where, { kind: 'cut', what: 'SCRIPT', by: '', text: String(e).slice(0, 200), much: 1, at: '' }); }
      done++;
    }
    console.log(`${window} ${theme} done, ${done} tables, ${Math.round((Date.now() - began) / 1000)} s`);
    await page.context().close();
  }
}));
const all = [...seen.values()].sort((a, b) => a.kind.localeCompare(b.kind) || b.times - a.times);
writeFileSync(`${folder}/faults.json`, JSON.stringify(all, null, 1));
for (const f of all) console.log(`${f.kind} ${f.what} < ${f.by} | ${f.times}x, worst ${f.much} "${f.text.slice(0, 40)}" ${f.at} | ${Object.entries(f.windows).map(([w, k]) => `${w}:${k}`).join(' ')} | ${f.where[0]}`);
await browser.close();
await server.stop();
