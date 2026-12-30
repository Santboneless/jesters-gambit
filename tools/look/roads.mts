// Looks at the pages of the Road and at a fight on it, against any boss, with a bag of any size (D-201).
//   npm run build:web && E2E_PORT=4100 node tools/look/roads.mts <folder> [bosses=demon,king,siren] [moments=choose,meet,bid,play,round] [windows=844x390] [themes=medieval] [kit=net,beads,…] [level=challenge] [round=5]
// Writes <folder>/faults.json (what is covered, cut or too small: e2e/lies.ts) and the pictures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, getPlayerView, lifeWith, roadOrder } from '@wizard/game-engine';
import type { BossId, KeepsakeId, RoadLevel } from '@wizard/game-engine';
import { NOTHING, battleOf, nextStep, openFight, startRun, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, Run } from '../../apps/web/src/road.ts';
import { faults } from '../../e2e/lies.ts';
import { startServer } from '../../e2e/server.ts';
import { SKIP, installSpeed } from '../../e2e/speed.ts';
import { settle } from '../../e2e/tables.ts';

const [folder = 'look', ...rest] = process.argv.slice(2);
const asked = Object.fromEntries(rest.map((a) => a.split('=') as [string, string]));
const list = (key: string, all: string) => (asked[key] ?? all).split(',');
const level = (asked['level'] ?? 'challenge') as RoadLevel;
const kit = list('kit', 'net,beads,coat,cat,heart,heart,sleeve,thoughts,spyglass,herbs,horn') as KeepsakeId[];
const round = Number(asked['round'] ?? 5);
mkdirSync(folder, { recursive: true });

/** What happens at this moment? */
const MOMENTS: Record<string, (f: Fight) => boolean> = {
  bid: (f) => f.game.phase === 'bidding' && f.game.players[f.game.turnIndex]?.id === YOU_ID,
  play: (f) => f.game.phase === 'playing' && f.game.players[f.game.turnIndex]?.id === YOU_ID && f.game.currentTrick.length > f.game.players.length - 3,
  round: (f) => f.game.phase === 'roundOver',
};
function runTo(boss: BossId, moment: string): Run {
  for (let seed = 1; seed < 400; seed++) {
    const bosses = roadOrder(seed, level).indexOf(boss);
    if (bosses < 0) continue;
    const run: Run = { ...startRun(NOTHING, 1, seed, level), kit, bosses, points: 2140, damage: 1412, picked: bosses + (moment === 'choose' ? 0 : 1), life: lifeWith(kit) - 40 };
    if (!MOMENTS[moment]) return run;
    let f = openFight(run, 'Ana');
    const rng = createRng(seed);
    for (let i = 0; i < 2000 && !battleOf(f).winner; i++) {
      if (f.game.round >= round && MOMENTS[moment]!(f)) return f.run;
      const next = nextStep(f);
      if (next) { f = next; continue; }
      const r = yourMove(f, battleOf(f).lastChance ? { type: 'take' } : chooseBotMove(getPlayerView(f.game, YOU_ID), 'medium', { rng, seen: cardsPlayedThisRound(f.game) })!);
      if (!r.ok) break;
      f = r.fight;
    }
  }
  throw new Error(`${boss} ${moment} never came`);
}
const saves = list('bosses', 'demon,king,siren').flatMap((boss) => list('moments', 'choose,meet,bid,play,round').map((m) => [`${boss}_${m}`, runTo(boss as BossId, m)] as const));
const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const all: object[] = [];
for (const window of list('windows', '1366x625,844x390')) for (const theme of list('themes', 'medieval,clockwork')) for (const [what, run] of saves) {
  const [width, height] = window.split('x').map(Number) as [number, number];
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: height < 500, isMobile: height < 500, reducedMotion: 'reduce' });
  await ctx.addInitScript(([run, theme]) => {
    for (const [k, v] of Object.entries({ 'jg-road': run!, 'wizard.sound.v2': '{"muted":true}', 'jg-look': theme!, 'jg-met-jester': '1', 'jg-name': 'Ana' })) localStorage.setItem(k, v);
    sessionStorage.setItem('jg-entered', '1');
  }, [JSON.stringify({ ...NOTHING, run, best: { [level]: { bosses: 5, points: 900, damage: 700 } } }), theme] as const);
  const page = await ctx.newPage();
  const where = `${window}_${theme}_${what}`;
  page.on('pageerror', (e) => { all.push({ kind: 'ERROR', where, text: e.message }); });
  await installSpeed(page, SKIP);
  try {
    await page.goto(`${server.url}/#road`);
    if (/bid|play|round/.test(what)) await settle(page); else { await page.locator('.way').waitFor(); await page.waitForTimeout(400); }
    const wrong = (await faults(page)).filter((f) => !/battle-say|battle-voice/.test(f.by));
    all.push(...wrong.map((f) => ({ ...f, where })));
    await page.screenshot({ path: `${folder}/${where}.png` });
  } catch (e) { all.push({ kind: 'SCRIPT', where, text: String(e).slice(0, 200) }); await page.screenshot({ path: `${folder}/${where}.png` }); }
  await ctx.close();
}
writeFileSync(`${folder}/faults.json`, JSON.stringify(all, null, 1));
for (const f of all as { kind: string; what?: string; by?: string; text: string; much?: number; where: string }[]) if (f.kind !== 'small') console.log(`${f.where}: ${f.kind} ${f.what ?? ''} < ${f.by ?? ''} ${f.much ?? ''} "${f.text}"`);
await browser.close();
await server.stop();
