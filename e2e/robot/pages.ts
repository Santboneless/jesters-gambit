// Takes a picture of every page of the Road at its fullest and at its emptiest, and measures it: README.md says how.
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, getPlayerView, lifeWith, roadOrder, roadView } from '@wizard/game-engine';
import type { BossId, KeepsakeId, RoadLevel } from '@wizard/game-engine';
import type { ClassicClientAction } from '@wizard/shared-types';
import { NOTHING, battleOf, nextStep, offerOf, openFight, startRun, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, RoadMove, Run, Saved } from '../../apps/web/src/road.ts';
import { startServer } from '../server.ts';
import { SKIP, installSpeed } from '../speed.ts';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k!, v.join('=') || 'yes']; }));
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const out = flags['out'] ?? 'pages';
mkdirSync(out, { recursive: true });

// ---- how to get there ---------------------------------------------------------------------------
function choice(f: Fight, well: boolean): ClassicClientAction {
  const v = roadView(getPlayerView(f.game, YOU_ID), f.game, f.run.kit, f.spied);
  if (v.phase === 'adjustBids') return { type: 'skipAdjust' };
  if (v.phase === 'duel') return { type: 'callCoin', side: 'crown' };
  if (well) { const m = chooseBotMove(v, 'hard', { rng: createRng(f.run.steps), seen: cardsPlayedThisRound(f.game) })!; return m.type === 'bid' ? { type: 'bid', bid: m.bid } : m; }
  if (v.phase !== 'bidding') return { type: 'play', cardId: v.legalCardIds[0]! };
  const all: ClassicClientAction = { type: 'bid', bid: v.handSize };
  return yourMove(f, all).ok ? all : { type: 'bid', bid: v.handSize - 1 };
}
/** From here on by itself until `stop`; null if the fight ends before it. */
export function walkTo(run: Run, stop: (f: Fight) => boolean, well = true): Fight | null {
  let f = openFight(run, 'You');
  for (let n = 0; n < 900; n++) {
    if (stop(f)) return f;
    if (battleOf(f).winner) return null;
    const next = nextStep(f);
    if (next) { f = next; continue; }
    const move: RoadMove = battleOf(f).lastChance ? { type: 'take' } : choice(f, well);
    const r = yourMove(f, move);
    if (!r.ok) return null;
    f = r.fight;
  }
  return null;
}
const ready = (seed: number, more: Partial<Run> = {}): Run => { const r = startRun(NOTHING, 1, seed, more.level ?? 'medium'); return { ...r, picked: (more.bosses ?? 0) + 1, ...more, life: Math.min(more.life ?? 1e9, lifeWith(more.kit ?? [])) }; };
/** The best of these seeds. */
export function most(more: Partial<Run>, stop: (f: Fight) => boolean, score: (f: Fight) => number, well = true, tries = 300): Run {
  let best: Fight | null = null;
  let high = -Infinity;
  for (let s = 1; s <= tries; s++) { const f = walkTo(ready(s, more), stop, well); const n = f ? score(f) : -Infinity; if (f && n > high) { best = f; high = n; } }
  if (!best) throw new Error('nothing like that found');
  return best.run;
}
const seedWhere = (is: (s: number) => boolean) => Array.from({ length: 4000 }, (_, i) => i + 1).find(is)!;
const meets = (id: BossId, level: RoadLevel, bosses: number) => seedWhere((s) => roadOrder(s, level)[bosses] === id);
const x = (id: KeepsakeId, n: number): KeepsakeId[] => Array(n).fill(id);

// ---- the pages ----------------------------------------------------------------------------------
const PASSIVE: KeepsakeId[] = ['stone', 'purse', 'horn', 'beads', 'paper', 'magpie', 'word', 'folk', 'salt', 'cat', 'hedgehog', 'coat', 'soup', 'herbs', 'shell'];
const POWERS: KeepsakeId[] = ['spyglass', 'sleeve', 'thoughts', 'sand', 'fingers', 'vane'];
const FULL: KeepsakeId[] = [...POWERS, 'coin', 'hourglass', 'candle', 'beads', 'chair', 'hourglass', 'keyhole', 'crown', 'thumb'];
const HEARTS: KeepsakeId[] = [...x('heart', 6), 'stone', 'soup', 'herbs', 'basket', 'chair', 'coin', 'steady', 'bridge', 'hedgehog'];
/** Bags for rounds to be added up by hand. */
const SUMS: KeepsakeId[][] = [
  ['stone', 'stone', 'horn', 'beads', 'magpie', 'cat', 'salt', 'soup', 'coat', 'hedgehog', 'shell'],
  ['purse', 'bird', 'word', 'folk', 'rattle', 'hat', 'plates', 'herbs', 'herbs', 'bridge', 'slippers', 'snowball', 'bear'],
  ['paper', 'mirror', 'stone', 'horn', 'horn', 'steady', 'lid', 'crown', 'magpie', 'magpie', 'soup', 'cat', 'rat'],
];
const last = { began: 0, level: 'easy' as RoadLevel, bosses: 3, points: 300, damage: 200 };
const run = (r: Run, more: Partial<Saved> = {}): Saved => ({ ...NOTHING, last, ...more, run: { ...r, began: 5 } });
const bidding = (round: number) => (f: Fight) => f.game.round === round && f.game.phase === 'bidding' && currentPlayerId(f.game) === YOU_ID;
const playing = (round: number) => (f: Fight) => f.game.round === round && f.game.phase === 'playing' && currentPlayerId(f.game) === YOU_ID;
const over = (f: Fight) => f.game.phase === 'roundOver' && !battleOf(f).winner && !battleOf(f).draw;
const deeds = (f: Fight) => battleOf(f).blows.at(-1)!.deeds.length;
const BESTS = { easy: { bosses: 6, points: 1620, damage: 1204 }, medium: { bosses: 9, points: 3410, damage: 2987 }, hard: { bosses: 11, points: 6900, damage: 7421 }, challenge: { bosses: 15, points: 14210, damage: 21874 } };

type Moment = { saved: () => Saved | null; first?: boolean; go?: (p: Page) => Promise<void> };
const fight = async (p: Page) => { await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.locator('.prompt button.bid:enabled').first().waitFor(); };
const PAGES: Record<string, Moment> = {
  'start-new': { saved: () => null },
  'start-bests': { saved: () => ({ ...NOTHING, last: { ...last, level: 'challenge' }, best: BESTS }) },
  'choose-first': { saved: () => ({ ...NOTHING, run: { ...startRun(NOTHING, 5, 3, 'easy') } }) },
  'choose-again-first': { saved: () => { const kit: KeepsakeId[] = ['horn', 'net']; const s = seedWhere((n) => offerOf({ ...ready(n, { kit, bosses: 2, level: 'easy' }), picked: 2 }).includes('horn')); return { ...NOTHING, run: { ...ready(s, { kit, bosses: 2, level: 'easy', life: 71 }), picked: 2, began: 5 } }; } },
  'choose-stack': { saved: () => { const kit: KeepsakeId[] = [...x('heart', 5), ...x('stone', 4), ...x('net', 2)]; const s = seedWhere((n) => { const o = offerOf({ ...ready(n, { kit, bosses: 11, level: 'challenge' }), picked: 11 }); return o.includes('heart') && o.includes('stone') && o.includes('net'); }); return run({ ...ready(s, { kit, bosses: 11, level: 'challenge', life: 1 }), picked: 11 }); } },
  'choose-powers': { saved: () => { const kit: KeepsakeId[] = [...x('sleeve', 2), ...x('keyhole', 2), ...PASSIVE.slice(0, 9)]; const s = seedWhere((n) => { const o = offerOf({ ...ready(n, { kit, bosses: 14, level: 'challenge' }), picked: 14 }); return o.includes('sleeve') && o.includes('keyhole'); }); return run({ ...ready(s, { kit, bosses: 14, level: 'challenge', life: 40 }), picked: 14 }); } },
  'choose-treasure': { saved: () => { const kit: KeepsakeId[] = [...PASSIVE.slice(0, 10), 'candle', 'vane']; const s = seedWhere((n) => { const o = offerOf({ ...ready(n, { kit, bosses: 12, level: 'challenge' }), picked: 12 }); return o.includes('candle') && o.includes('vane'); }); return run({ ...ready(s, { kit, bosses: 12, level: 'challenge', life: 90, burnt: 1 }), picked: 12 }); } },
  'choose-last-easy': { saved: () => run({ ...ready(4, { kit: ['purse', 'soup', 'net', 'beads', 'candle'], bosses: 5, level: 'easy', life: 150, beads: 3 }), picked: 5 }) },
  ...Object.fromEntries((['queen', 'golem', 'kraken', 'giant', 'siren', 'witch', 'hydra', 'dragon', 'lich', 'sphinx', 'jester', 'crusader', 'basilisk', 'goblin', 'demon', 'king'] as BossId[]).map((id, i) => [`meet-${id}`, { saved: () => {
    const at = seedPlace(id); return run(ready(at.seed, { kit: i % 2 ? HEARTS : FULL, bosses: at.bosses, level: 'challenge', life: i % 2 ? 390 : 1, beads: 4 }));
  } }])),
  'meet-first': { saved: () => run(ready(4, { kit: ['spyglass'], bosses: 0, level: 'easy' })) },
  'meet-wizard': { saved: () => run(ready(2, { kit: PASSIVE, bosses: 14, level: 'challenge', life: 1, beads: 12 })) },
  'table-bid-powers': { saved: () => run(most({ kit: FULL, bosses: 13, level: 'challenge', life: 150 }, bidding(5), () => 1)) },
  'table-bid-passive': { saved: () => run(most({ kit: PASSIVE, bosses: 13, level: 'challenge', life: 150 }, bidding(5), () => 1)) },
  'table-play-life1': { saved: () => run(most({ kit: HEARTS, bosses: 9, level: 'challenge', life: 60 }, playing(3), (f) => -battleOf(f).you, false)) },
  'table-round1': { saved: () => run(ready(2, { kit: ['purse'], bosses: 0, level: 'easy' })), go: fight },
  'result-long': { saved: () => run(most({ kit: PASSIVE, bosses: 8, level: 'challenge', life: 150 }, (f) => over(f) && deeds(f) >= 8, deeds)) },
  'result-long-miss': { saved: () => run(most({ kit: [...FULL.slice(6, 12), 'plates', 'paper', 'magpie', 'net', 'cat', 'salt', 'coat', 'hedgehog', 'shell'], bosses: 8, level: 'challenge', life: 150 }, (f) => over(f) && battleOf(f).blows.at(-1)!.toYou > 0 && battleOf(f).can.length === 2, deeds, false)) },
  'result-last-chance': { saved: () => run(most({ kit: ['coin', 'hourglass', 'magpie', 'herbs', 'paper'], bosses: 9, level: 'challenge', life: 60 }, (f) => battleOf(f).lastChance, (f) => battleOf(f).blows.at(-1)!.toYou, false)) },
  'result-candle': { saved: () => run(most({ kit: ['coin', 'candle', 'magpie', 'herbs', 'paper'], bosses: 9, level: 'challenge', life: 60 }, (f) => battleOf(f).lastChance, (f) => battleOf(f).blows.at(-1)!.toYou, false)) },
  'result-boss-rule': { saved: () => run(most({ kit: PASSIVE, bosses: seedPlace('giant').bosses, level: 'challenge', life: 150 }, (f) => over(f) && !!battleOf(f).blows.at(-1)!.stomped, deeds, true, 200)) },
  ...Object.fromEntries((['golem', 'witch', 'giant', 'dragon', 'hydra', 'siren', 'lich', 'queen', 'jester', 'wizard', 'demon'] as BossId[]).map((id, i) => [`sum-${id}`, { saved: () => {
    const level: RoadLevel = i % 3 === 2 ? 'medium' : 'challenge';
    const kit = SUMS[i % SUMS.length]!;
    // Different rounds, and not only good ones.
    for (let s = 1; s < 3000; s++) {
      const bosses = roadOrder(s, level).indexOf(id);
      if (bosses < 0) continue;
      const f = walkTo(ready(s, { kit, bosses, level, beads: i, life: 140 + 10 * i }), (g) => over(g) && deeds(g) >= 4 && g.game.round >= (id === 'dragon' ? 3 : id === 'giant' ? 1 : 1 + (i % 3)) && (id !== 'wizard' || battleOf(g).blows.slice(0, -1).some((b) => b.rose)) && (id !== 'siren' || !!battleOf(g).blows.at(-1)!.asleep), i % 4 !== 3);
      if (f) return run(f.run);
    }
    throw new Error('no such round');
  } }])),
  ...Object.fromEntries(['spyglass', 'sleeve', 'fingers', 'vane'].map((id) => [`ask-${id}`, { saved: () => powersAt5(), go: async (p: Page) => { await p.locator(`.power[data-id="${id}"]`).click(); await p.locator('.modal.ask').waitFor(); } }])),
  'ask-thoughts': { saved: () => run(most({ kit: FULL, bosses: 10, level: 'challenge', life: 150 }, (f) => f.game.round >= 4 && f.game.phase === 'playing' && f.game.hands[YOU_ID]!.length === 5 + (f.game.round > 3 ? f.game.round - 3 : 0) && currentPlayerId(f.game) === YOU_ID, () => 1)), go: async (p) => { await p.locator('.power[data-id="thoughts"]').click(); await p.locator('.modal.ask').waitFor(); } },
  'tip-keep': { saved: () => run(most({ kit: PASSIVE, bosses: 13, level: 'challenge', life: 150 }, bidding(4), () => 1)), go: async (p) => { await p.locator('.keep').nth(4).click(); } },
  'tip-rules': { saved: () => powersAt5(), go: async (p) => { await p.getByRole('button', { name: /Rules/ }).first().click(); } },
  'over-dialog': { saved: () => run(ready(2, { kit: PASSIVE, bosses: 14, level: 'challenge', life: 1, beads: 12, damage: 21874 })), go: async (p) => { await p.getByRole('button', { name: /^Start over/ }).click(); } },
  'coin-bet': { saved: () => PAGES['result-long-miss']!.saved(), go: async (p) => { await p.getByRole('button', { name: /^Double or nothing/ }).click(); await p.getByRole('button', { name: 'Toss the coin' }).waitFor(); } },
  'end-won': { saved: () => beforeEnd('you', { kit: PASSIVE, bosses: 4, level: 'challenge', life: 190 }) , go: lastCard },
  'end-lost': { saved: () => beforeEnd('boss', { kit: PASSIVE, bosses: 11, level: 'challenge', life: 40 }, { best: BESTS }), go: lastCard },
  'end-lost-best': { saved: () => beforeEnd('boss', { kit: ['purse'], bosses: 3, level: 'easy', life: 40 }), go: lastCard },
  'end-whole': { saved: () => beforeEnd('you', { kit: [...x('heart', 5), 'stone', 'stone', 'horn', 'horn', 'shell', 'soup', 'steady', 'bridge', 'coat', 'coat'], bosses: 5, level: 'easy', life: 390 }), go: lastCard },
};
const powersAt5 = () => run(most({ kit: FULL, bosses: 13, level: 'challenge', life: 150 }, bidding(5), () => 1));
function seedPlace(id: BossId): { seed: number; bosses: number } {
  for (let s = 1; s < 500; s++) { const i = roadOrder(s, 'challenge').indexOf(id); if (i >= 0) return { seed: s, bosses: i }; }
  throw new Error(id);
}
/** On your turn to play the card that decides the fight. */
function beforeEnd(winner: 'you' | 'boss', more: Partial<Run>, saved: Partial<Saved> = {}): Saved {
  for (let s = 1; s < 400; s++) {
    let before: Fight | null = null;
    const well = winner === 'you';
    const end = walkTo(ready(s, more), (f) => { if (f.game.phase === 'playing' && currentPlayerId(f.game) === YOU_ID && f.game.hands[YOU_ID]!.length === 1) before = f; return !!battleOf(f).winner; }, well);
    if (end && !end.drawn && battleOf(end).winner === winner && before) return run((before as Fight).run, saved);
  }
  throw new Error('no such end');
}
async function lastCard(p: Page) { await p.locator('.hand .cardbtn.legal').first().click(); await p.locator('.run-result').waitFor(); }

// ---- measured in the page -----------------------------------------------------------------------
function measure() {
  const wrong: string[] = [];
  const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}"`;
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('.sr-only,[inert],.leaving'); };
  const at = (r: DOMRect) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  const top = document.querySelector('.overlay-panel, .modal, .setup, .table.game');
  const root = document.querySelector('.modal') ?? document.querySelector('.table-overlay:not(.leaving) .overlay-panel') ?? top ?? document.body;
  const inside = [...root.querySelectorAll('*')].filter(seen);
  const paper = document.querySelector('.setup')?.getBoundingClientRect();
  const sizes = new Map<string, string>();
  for (const e of inside) {
    const r = e.getBoundingClientRect();
    if (paper && !document.querySelector('.modal') && (r.left < paper.left - 1 || r.right > paper.right + 1) && !e.closest('.cardbtn') && !e.matches('.setup-actions')) wrong.push(`beside the paper: ${name(e)} ${at(r)}`);
    if ((r.left < -1 || r.right > innerWidth + 1) && !e.closest('.cardbtn, .table-scene, .hall, .turnwheel, [class^=tw-], [class*=" tw-"]')) wrong.push(`outside the window: ${name(e)} ${at(r)}`);
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (own && !e.closest('svg, .pcard, .cardwrap')) {
      let z = 1;
      for (let p: Element | null = e; p; p = p.parentElement) z *= Number(getComputedStyle(p).zoom) || 1;
      const px = parseFloat(getComputedStyle(e).fontSize) * z; // as large as it is on the screen
      if (px < 11.85) sizes.set(name(e), `${px.toFixed(1)} px`);
      const s = getComputedStyle(e);
      if (s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline') wrong.push(`words cut off: ${name(e)}`);
      if (s.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2 && s.display !== 'inline') wrong.push(`words cut off below: ${name(e)}`);
      const range = document.createRange(); range.selectNodeContents(e);
      const t = range.getBoundingClientRect(); const box = e.closest('button, .offer, .tile, li');
      if (box && box !== e && !e.closest('.keep-mark, .keep-many')) { const b = box.getBoundingClientRect(); if (t.right > b.right + 2 || t.left < b.left - 2) wrong.push(`words stick out of ${name(box)}: ${name(e)}`); }
    }
  }
  for (const [k, v] of sizes) wrong.push(`small words: ${k} ${v}`);
  /** In a bar that stays in sight while the page moves under it. */
  const sticks = (e: Element) => { const bar = e.closest('.setup-actions'); return !!bar && getComputedStyle(bar).position === 'sticky'; };
  const press = inside.filter((e) => e.matches('button, a, [role=radio], input, select') && !(e as HTMLButtonElement).disabled);
  for (const e of press) { const r = e.getBoundingClientRect(); if (r.width < 24 || r.height < 24) wrong.push(`small target: ${name(e)} ${at(r)}`); }
  for (let i = 0; i < press.length; i++) for (let j = i + 1; j < press.length; j++) {
    const [a, b] = [press[i]!, press[j]!];
    if (a.contains(b) || b.contains(a) || (a.closest('.hand') && b.closest('.hand')) || sticks(a) !== sticks(b)) continue;
    const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) wrong.push(`one on the other: ${name(a)} and ${name(b)}`);
  }
  // Labels in the picture of an offer, one over the other.
  for (const room of inside.filter((e) => e.matches('.offer .thing-room'))) {
    const labels = [...room.children].filter((e) => e.textContent!.trim());
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      const [p, q] = [labels[i]!.getBoundingClientRect(), labels[j]!.getBoundingClientRect()];
      if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) wrong.push(`one word on the other: ${name(labels[i]!)} and ${name(labels[j]!)}`);
    }
  }
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth) wrong.push(`the page can be moved sideways by ${doc.scrollWidth - doc.clientWidth}`);
  // The button that leads on; where a card is chosen, the row below the cards.
  const primary = (root.querySelector('button.primary') ?? root.querySelector('.road-choose .setup-actions'))?.getBoundingClientRect();
  const under = primary ? Math.round(primary.bottom - innerHeight) : 0;
  return { wrong: [...new Set(wrong)], scrolls: doc.scrollHeight - doc.clientHeight, under };
}

const WINDOWS = (flags['windows'] ?? '1366x768,1366x625,844x390,667x331').split(',');
const LOOKS = (flags['looks'] ?? 'medieval,clockwork').split(',');
const names = Object.keys(PAGES).filter((n) => !only.length || only.some((o) => n.includes(o)));
const saves = new Map<string, Saved | null>();
for (const n of [...names]) try { saves.set(n, PAGES[n]!.saved()); } catch (e) { console.log(`${n}: ${String(e)}`); names.splice(names.indexOf(n), 1); }
const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const report: Record<string, unknown> = {};
const jobs = names.flatMap((n) => LOOKS.map((l) => [n, l] as const));
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [n, l] = j;
    for (const w of WINDOWS) {
      const [width, height] = w.split('x').map(Number) as [number, number];
      const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height }, hasTouch: height < 500 || width < 500 });
      await ctx.addInitScript(([s, look]) => {
        localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
        sessionStorage.setItem('jg-entered', '1'); localStorage.setItem('jg-met-jester', '1'); localStorage.setItem('jg-look', look!);
        if (s && !localStorage.getItem('jg-road')) localStorage.setItem('jg-road', s);
      }, [saves.get(n) ? JSON.stringify(saves.get(n)) : null, l] as const);
      const page = await ctx.newPage();
      try {
        await installSpeed(page, SKIP);
        await page.goto(`${server.url}/#road`);
        await page.locator('.setup, .table.game, .summon').first().waitFor();
        await PAGES[n]!.go?.(page);
        await page.waitForTimeout(500);
        if (flags['words']) console.log(`\n## ${n} ${l}\n${await page.evaluate(() => [...document.querySelectorAll('.life, .overlay-panel')].map((e) => { for (const i of e.querySelectorAll('.deeds li')) i.prepend(i.getAttribute('title') ?? ''); return (e as HTMLElement).innerText.replace(/\s*\n\s*/g, ' | '); }).join('\n'))}`);
        await page.screenshot({ path: `${out}/${n}.${w}.${l}.png` });
        report[`${n} ${w} ${l}`] = await page.evaluate(measure);
      } catch (e) { report[`${n} ${w} ${l}`] = { wrong: [`did not work: ${String(e).slice(0, 300)}`] }; }
      await ctx.close();
    }
  }
}));
await browser.close();
await server.stop();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
// The same fault in many pictures, once.
const found = new Map<string, string[]>();
for (const [k, v] of Object.entries(report)) for (const w of (v as { wrong: string[] }).wrong) {
  const [page, size] = k.split(' ') as [string, string];
  const what = `${size} ${w.replace(/ -?\d+,-?\d+ (\d+x\d+)$/, ' $1').replace(/(small target: button\.tip-chip\.keep).*(\d\dx\d\d)$/, '$1 $2')}`;
  found.set(what, [...new Set([...(found.get(what) ?? []), page])]);
}
for (const [what, pages] of [...found].sort()) console.log(`${what}: ${pages.length > 4 ? `${pages.length} pages, such as ` : ''}${pages.slice(0, 4).join(', ')}`);
for (const [k, v] of Object.entries(report)) { const { under } = v as { under: number }; if (under > 0) console.log(`${k}: the button to go on is ${under} px below the edge`); }
