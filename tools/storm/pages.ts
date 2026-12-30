// Real browser pages in the middle of a storm: node tools/storm/pages.ts [seed=1] [minutes=12]   (first: npm run build:web)
// Four pages sit down at tables of the storm, at normal speed, and play by themselves, with the server stopped now and then:
//   two tabs with one seat; a page that sleeps (its timers stand still) and wakes up again; one that reloads in every round break
// What they show is compared with what the server last told them, and with what the storm knows of the same table.
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import type { ExtremeView, PlayerView } from '@wizard/game-engine';
import type { RoomView, ServerMessage } from '@wizard/shared-types';
import { socketWorld } from './sockets.ts';
import { Storm } from './storm.ts';

const arg = (name: string, or: number) => Number(process.argv.find((x) => x.startsWith(`${name}=`))?.split('=')[1] ?? or);
const [seed, minutes] = [arg('seed', 1), arg('minutes', 12)];
const port = Number(process.env.STORM_PORT ?? process.env.E2E_PORT ?? 7500);
process.env.WEB_DIST = resolve(import.meta.dirname, '../../apps/web/dist');
let storm: Storm;
const world = await socketWorld({ seed, port, speed: 1, fault: (k, d) => storm.fault(k, d, 'server') });
storm = new Storm(world, {
  seed, tables: [3, 4, 6], ms: minutes * 60_000, restartEvery: 150_000, wild: { every: 20_000, away: 40_000, sleep: 0.02 },
  onFault: (f) => console.log(`! ${(f.at / 1000).toFixed(1)} s, table ${f.table}: ${f.kind}: ${f.detail}`),
});
for (const t of storm.tables) t.guests = true;

const browser = await chromium.launch({ args: ['--mute-audio'] });
type Seen = { game: Extract<ServerMessage, { t: 'game' }> | null; room: RoomView | null; at: number; lines: number; chat: number };
const count = { reloads: 0, sleeps: 0, compared: 0, rounds: 0, joined: 0, moves: 0 };

async function computer(): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    // Plays by itself: gets ready, bids, plays, whatever is asked for.
    window.setInterval(() => {
      if ((window as unknown as { idle?: boolean }).idle) return;
      const all = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].filter((b) => !b.disabled);
      const said = (sel: string, ...words: string[]) => all(sel).find((b) => words.includes(b.textContent?.trim() ?? ''));
      const any = (sel: string) => { const xs = all(sel); return xs[Math.floor(Math.random() * xs.length)]; };
      (said('button', "I'm ready", "I'm back") ?? any('.coin-calls button') ?? said('.de-panel button', 'Decline') ?? any('.prompt button.bid') ?? any('.xpredict .primary') ?? any('.prompt .sb-btn, .xprompt .sb-btn') ?? any('.cardbtn.legal') ?? any('.suit-btn'))?.click();
    }, 700);
  });
  return ctx;
}
class Guest {
  page!: Page;
  seen: Seen = { game: null, room: null, at: 0, lines: 0, chat: 0 };
  away = false;
  apart = 0;
  readonly name: string;
  readonly ctx: BrowserContext;
  readonly table: Storm['tables'][number];
  constructor(name: string, ctx: BrowserContext, table: Storm['tables'][number]) { this.name = name; this.ctx = ctx; this.table = table; }
  fault(kind: string, detail: string) { storm.fault(kind, detail.slice(0, 600), `${this.table.nr} ${this.name}`); }
  async open() {
    this.page = await this.ctx.newPage();
    this.page.on('pageerror', (e) => this.fault('a page has an error', String(e.stack)));
    this.page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_|Failed to load/.test(m.text())) this.fault('a page complains', m.text()); });
    this.page.on('websocket', (ws) => {
      this.seen.lines++;
      ws.on('framesent', (f) => { if (String(f.payload).includes('"t":"action"')) count.moves++; });
      ws.on('framereceived', (f) => {
        const m = JSON.parse(String(f.payload)) as ServerMessage;
        this.seen.at = performance.now();
        if (m.t === 'game') { if (m.view?.phase === 'roundOver' && this.seen.game?.view?.phase !== 'roundOver') count.rounds++; this.seen.game = m; }
        if (m.t === 'room') this.seen.room = m.room;
        if (m.t === 'left') this.seen.room = this.seen.game = null;
        if (m.t === 'chatLog') this.seen.chat = m.entries.length;
        if (m.t === 'chat') this.seen.chat = Math.min(100, this.seen.chat + 1);
      });
    });
  }
  /** Goes in by the invitation when the table is in its lobby. */
  async sit(): Promise<boolean> {
    if (!this.table.code || this.seen.room) return !!this.seen.room;
    await this.page.goto(`http://127.0.0.1:${port}/?room=${this.table.code}`).catch(() => {});
    const name = this.page.getByPlaceholder('e.g. Sam');
    if (await name.isVisible().catch(() => false)) await name.fill(this.name);
    await this.page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 2000 }).catch(() => {});
    await this.page.waitForTimeout(700);
    if (this.seen.room) count.joined++;
    return !!this.seen.room;
  }
  /** What is on the page is what the server said last. */
  async compare() {
    if (this.away || !this.seen.room || performance.now() - this.seen.at < 2500) return;
    const before = this.seen.at;
    const shown = await this.page.evaluate(() => ({
      text: document.body.innerText.length,
      lost: document.body.innerText.includes('Connection lost'),
      round: Number(/Round (\d+)/.exec(document.querySelector('.topbar .round')?.textContent ?? '')?.[1] ?? 0),
      active: document.querySelector('.seat.active')?.getAttribute('data-seat') ?? null,
      seats: document.querySelectorAll('.seat[data-seat]').length,
      hand: document.querySelectorAll('[aria-label="Your hand"] button').length,
      players: Number(/Players \((\d+)\)/.exec(document.body.innerText)?.[1] ?? 0),
    })).catch(() => null);
    if (!shown || this.seen.at !== before || this.away || !this.seen.room) return;
    count.compared++;
    const v = this.seen.game?.view as PlayerView | ExtremeView | null | undefined;
    const wrong: string[] = [];
    if (shown.text < 20) wrong.push('an empty page');
    if (shown.lost && world.now() - storm.stoppedAt > 20_000) wrong.push('it says that the line is lost');
    if (v && v.phase !== 'gameOver' && v.phase !== 'roundOver' && v.phase !== 'duel') {
      if (shown.round !== v.round) wrong.push(`round ${shown.round} instead of ${v.round}`);
      if (shown.active !== v.currentPlayer) wrong.push(`the turn of ${shown.active} instead of ${v.currentPlayer}`);
      if (shown.hand !== v.hand.length) wrong.push(`${shown.hand} cards instead of ${v.hand.length}`);
    }
    if (v === null && shown.players !== this.seen.room.players.length) wrong.push(`${shown.players} players instead of ${this.seen.room.players.length}`);
    // Seen twice in a row: it stays that way.
    if (wrong.length && ++this.apart >= 2) { this.fault('a page shows something else than it was told', `${wrong.join('; ')} (${v?.phase})`); this.apart = 0; if (process.env.STORM_SHOTS) await this.page.screenshot({ path: `${process.env.STORM_SHOTS}/${this.name}-${Math.round(world.now() / 1000)}.png` }); }
    if (!wrong.length) this.apart = 0;
  }
}

const [a, b, c] = storm.tables as [Storm['tables'][number], Storm['tables'][number], Storm['tables'][number]];
const tabs = await computer();
const guests = [new Guest('Tabby', tabs, a), new Guest('Sleepy', await computer(), b), new Guest('Reloada', await computer(), c)];
const second = new Guest('Tabby', tabs, a);
for (const g of [...guests, second]) await g.open();
const [tabby, sleepy, reloada] = guests as [Guest, Guest, Guest];

let over = false;
const all = [...guests, second];
const loop = async (ms: number, f: () => Promise<void>) => { while (!over) { try { await f(); } catch (e) { if (!over) console.log(`(${(e as Error).message.split('\n')[0]})`); } await new Promise((r) => setTimeout(r, ms)); } };
const jobs = [
  loop(1500, async () => { for (const g of guests) if (!g.away && !g.seen.room) await g.sit(); }),
  loop(900, async () => { for (const g of all) await g.compare(); }),
  // The second tab is a copy of the first ("Duplicate tab" takes the seat along), and is closed and opened again.
  loop(4000, async () => {
    if (!tabby.seen.room || second.seen.room) return;
    const key = await tabby.page.evaluate(() => sessionStorage.getItem('wizard.session'));
    if (!key) return;
    await second.page.goto(`http://127.0.0.1:${port}/`);
    await second.page.evaluate((k) => sessionStorage.setItem('wizard.session', k), key);
    await second.page.goto(`http://127.0.0.1:${port}/?room=${tabby.seen.room?.code}`);
    await second.page.waitForTimeout(1500);
    if (!second.seen.room) console.log('(the second tab did not get the seat)'); else count.joined++;
  }),
  loop(50_000, async () => {
    const p = second.page;
    if (!second.seen.room) return;
    second.away = true;
    await p.close();
    second.seen = { game: null, room: null, at: 0, lines: 0, chat: 0 };
    await second.open();
    second.away = false;
  }),
  // Like a phone in a pocket: nothing runs, and the server hears nothing.
  loop(20_000, async () => {
    if (!sleepy.seen.room) return;
    const cdp = await sleepy.ctx.newCDPSession(sleepy.page);
    count.sleeps++;
    sleepy.away = true;
    await cdp.send('Emulation.setScriptExecutionDisabled', { value: false });
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await sleepy.ctx.setOffline(count.sleeps % 2 === 0);
    await new Promise((r) => setTimeout(r, count.sleeps % 3 === 0 ? 45_000 : 9_000));
    await sleepy.ctx.setOffline(false);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    await cdp.detach();
    await new Promise((r) => setTimeout(r, 6000));
    sleepy.away = false;
  }),
  loop(150, async () => {
    if (reloada.away || reloada.seen.game?.view?.phase !== 'roundOver') return;
    count.reloads++;
    const { round } = reloada.seen.game.view;
    await new Promise((r) => setTimeout(r, Math.random() * 5500));
    await reloada.page.reload();
    await reloada.page.waitForTimeout(1200);
    const now = reloada.seen.game?.view;
    if (now && now.round < round) reloada.fault('a reload in the round break leads back', `${round} → ${now.round}`);
  }),
];
await storm.run();
over = true;
await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 60_000))]);
await browser.close();
const left = await world.inside();
await world.end();
console.log(JSON.stringify({ guests: count, left, ...storm.report() }, null, 1));
process.exit(storm.kinds.size ? 1 : 0);
