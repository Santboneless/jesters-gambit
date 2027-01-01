// Looks at the table of a battle of the story, against any boss, at any moment, in all windows and both themes (D-197).
//   npm run build:web && E2E_PORT=5700 node tools/look/fights.mts <folder> [bosses=king,demon] [moments=bid,play,full,round,both,rule,won,lost,scores] [windows=667x331] [themes=medieval] [level=medium] [shots=all|faults] [cache=<file>]
// Writes <folder>/faults.json (what is covered, cut or too small: e2e/lies.ts) and the pictures.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { BOSS_IDS } from '@wizard/game-engine';
import type { Difficulty, StoryBossId } from '@wizard/game-engine';
import { MOMENTS, findBattle, stored } from '../../e2e/fights.ts';
import { faults } from '../../e2e/lies.ts';
import { startServer } from '../../e2e/server.ts';
import { SKIP, installSpeed } from '../../e2e/speed.ts';
import { settle } from '../../e2e/tables.ts';

const [folder = 'look', ...rest] = process.argv.slice(2);
const asked = Object.fromEntries(rest.map((a) => a.split('=') as [string, string]));
const list = (key: string, all: readonly string[]) => asked[key]?.split(',') ?? all;
const level = (asked['level'] ?? 'medium') as Difficulty;
mkdirSync(folder, { recursive: true });
const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const all: object[] = [];
const saves = new Map<string, ReturnType<typeof stored> & { card: string | null }>();
/** Battles that were found before: only good as long as the rules and the bosses' lives stay what they are. */
const cache = asked['cache'];
const known: Record<string, ReturnType<typeof stored> & { card: string | null }> = cache && existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {};
for (const boss of list('bosses', BOSS_IDS) as StoryBossId[]) for (const m of list('moments', ['bid', 'play', 'full', 'round', 'both', 'won', 'lost', 'scores'])) {
  // The scoreboard: over the results of a round.
  const key = `${boss} ${m} ${level} ${asked['name'] ?? 'Ana'}`;
  if (known[key]) { saves.set(`${boss} ${m}`, known[key]); continue; }
  try {
    const { table, before } = findBattle(boss, MOMENTS[m === 'scores' ? 'bidlast' : m]!, { level, well: m !== 'lost', name: asked['name'] ?? 'Ana' });
    const end = m === 'won' || m === 'lost';
    saves.set(`${boss} ${m}`, { ...stored(end ? before!.table : table), card: end ? before!.card : null });
    known[key] = saves.get(`${boss} ${m}`)!;
  } catch (e) { console.log(String(e), m); }
}
if (cache) writeFileSync(cache, JSON.stringify(known));
for (const window of list('windows', ['1366x768', '1366x625', '844x390', '667x331'])) for (const theme of list('themes', ['medieval', 'clockwork'])) {
  const [width, height] = window.split('x').map(Number) as [number, number];
  for (const [what, { local, tab, card }] of saves) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: height < 500, isMobile: height < 500, reducedMotion: 'reduce' });
    await ctx.addInitScript(([local, tab]) => {
      for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
      for (const [k, v] of Object.entries(tab)) sessionStorage.setItem(k, v);
    }, [{ ...local, 'jg-story-tale': '{"told":["world:medieval","world:clockwork","begin"],"due":[]}', 'wizard.sound.v2': '{"muted":true}', 'jg-look': theme, 'jg-met-jester': '1' }, { ...tab, 'jg-entered': '1' }] as const);
    const page = await ctx.newPage();
    const where = `${window}_${theme}_${what.replace(' ', '_')}`;
    page.on('pageerror', (e) => { all.push({ kind: 'ERROR', where, text: e.message }); });
    await installSpeed(page, SKIP);
    await page.goto(`${server.url}/#story`);
    try {
      await settle(page);
      if (card) { await page.locator(`.hand [data-id="${card}"]`).click(); await page.locator('.battle-end').waitFor({ timeout: 10_000 }); await settle(page); }
      if (what.endsWith(' scores')) await page.getByRole('button', { name: 'Scoreboard' }).click();
      const wrong = what.endsWith(' scores') ? [] : (await faults(page)).filter((f) => !/battle-say|battle-voice/.test(f.by));
      all.push(...wrong.map((f) => ({ ...f, where })));
      if (asked['shots'] !== 'faults' || wrong.length) await page.screenshot({ path: `${folder}/${where}.png` });
    } catch (e) { all.push({ kind: 'SCRIPT', where, text: String(e).slice(0, 200) }); }
    await ctx.close();
  }
}
writeFileSync(`${folder}/faults.json`, JSON.stringify(all, null, 1));
for (const f of (all as { kind: string; what: string; by: string; text: string; much: number; where: string }[]).filter((f) => f.kind !== 'small')) console.log(`${f.where}: ${f.kind} ${f.what} < ${f.by} ${f.much} "${f.text.slice(0, 30)}"`);
await browser.close();
await server.stop();
