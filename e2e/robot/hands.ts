// The eyes and hands of the robot that walks the Road (README.md): it reads the page, compares it with what the head
// (brain.ts) expects, and presses with a real mouse what a player would press. A button that lies under something else can't
// be pressed, so that is found too.
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { KEEPSAKES, sortHand, YOU_ID, deckSuits, getPlayerView } from '@wizard/game-engine';
import { Walk, expected } from './brain.ts';
import type { Aside, Looks, Step } from './brain.ts';
import { bossOf, choose } from '../../apps/web/src/road.ts';
import type { RoadMove, Saved } from '../../apps/web/src/road.ts';
import { SKIP, installSpeed, setSpeed } from '../speed.ts';

export type Fault = { seed: number; level: string; step: number; what: string; more: string; look: string; window: string; did: string; picture?: string };
export type Options = {
  url: string;
  window?: { width: number; height: number };
  touch?: boolean;
  look?: 'medieval' | 'clockwork';
  /** Stops before this step, with the page open. */
  until?: number;
  /** Where pictures of faults go. */
  out?: string;
  say?: (line: string) => void;
  speed?: number;
  /** With all animations, entrances too. */
  motion?: boolean;
};
/** So long (real time) the page may take to look as it should: at this speed that is more than five minutes of the game's time. */
const PATIENCE = 10_000;

/** Everything on the page that has to be right. Runs in the page. */
function look(names: Record<string, string>): Looks & { junk: string | null; sums: string[]; adding: boolean; error: string | null } {
  const $ = (sel: string, from: ParentNode = document) => from.querySelector<HTMLElement>(sel);
  const all = (sel: string, from: ParentNode = document) => [...from.querySelectorAll<HTMLElement>(sel)];
  // 1,412 is one number.
  const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').trim();
  const label = (e: Element) => e.getAttribute('aria-label') ?? '';
  const words = document.body.innerText;
  const junk = /\bNaN\b|\bundefined\b|\[object|\bnull\b|\bInfinity\b/.exec(words);
  const more = { junk: junk && words.slice(Math.max(0, junk.index - 40), junk.index + 40).replace(/\s+/g, ' '), sums: all('.battle-damage > span').map(text), adding: !!$('.blow-stage'), error: text($('.error')) || null };
  // From a hundred thousand on: 149.3K (numbers.ts).
  const short = (n: number) => { for (const [least, unit, sign] of [[1e12, 1e12, 'T'], [1e9, 1e9, 'B'], [1e6, 1e6, 'M'], [1e5, 1e3, 'K']] as const) if (n >= least) return `${Math.floor((10 * n) / unit) / 10}${sign}`; return String(n); };
  const number = (s: string, at = 0) => Number(s.match(/\d+/g)?.[at] ?? NaN);
  const card = (e: Element) => {
    const l = label(e).replace(/, winning$/, '');
    const crown = /^The Crown, the highest trump \((\w+)\)/.exec(l);
    return crown ? `The Crown (${crown[1]})` : (/^\w+ \d+(?=,)/.exec(l)?.[0] ?? 'special');
  };
  const keeps = all('ul.keeps .keep').map((e) => {
    const [what, says] = label(e).split(', ');
    const [name, many] = what!.split(' ×');
    return `${names[name!] ?? name}${many ? ` ×${many}` : ''}${$('.keep-mark', e) ? ` ${text($('.keep-mark', e))}` : ''}${says ? ` (${says})` : ''}`;
  });
  const way = $('ol.way');
  const path = { beaten: all('.beaten', way ?? document).length, bosses: way?.children.length ?? 0 };
  if ($('.summon .primary')) return { place: 'summon', ...more };
  if ($('.road-start')) return { place: 'start', best: all('.road-pick').map((e) => /Your best: (.*)$/.exec(label(e))?.[1] ?? ''), ...more };
  if ($('.road-choose')) {
    const rest = all('.setup-actions button').map(text).find((t) => t.startsWith('Rest instead'));
    return { place: 'choose', offers: all('.offer').map((e) => e.dataset['id']), life: /\d+ of \d+ life/.exec(text($('.life-line')))?.[0], ...path, rest: rest ? number(rest) : null, keeps, ...more };
  }
  if ($('.boss-meet')) return { place: 'meet', life: /You ([\d.]+[KMBT]? of [\d.]+[KMBT]?), .*? (\d+(?:\.\d+)?[KMBT]?)\. /.exec(text($('.boss-about')))?.slice(1).join(', '), ...path, keeps, ...more };
  if (!$('.table.game')) return { place: `another page: ${words.slice(0, 80).replace(/\s+/g, ' ')}`, ...more };

  const life = (who: string) => { const e = $(`.life.${who} .life-bar`); return [Number(e?.getAttribute('aria-valuenow')), Number(e?.getAttribute('aria-valuemax'))]; };
  // The number beside the bar has to say the same.
  const said = (who: string) => { const t = text($(`.life.${who} .life-num`)); const [now, max] = life(who); const [n, m] = t.split('/').map((x) => x.trim()); return n === short(now!) && m === short(max!) ? [now, max] : [now, max, `beside it: ${t}`]; };
  const table = {
    round: number(text($('.round'))), you: said('you'), boss: said('boss'),
    seats: all('.seat').map((e) => {
      const pips = text($('.pips .sr-only', e));
      const cards = all('.seat-hidden .mcard', e).map(card);
      return `${e.dataset['seat']}: bid ${/bid (\d+)/.exec(pips)?.[1] ?? '-'}, won ${/won (\d+)/.exec(pips)?.[1]}${$('.seat-score', e) ? `, ${Number(text($('.seat-score', e)).replace('−', '-').replace(' points', ''))} points` : ''}${cards.length ? `, holds ${cards.join(' + ')}` : ''}`;
    }),
    keeps, powers: all('.power').map((e) => { const many = text($('.keep-many', e)); return `${e.dataset['id']}${many ? ` ${many}` : ''}${(e as HTMLButtonElement).disabled ? ' (off)' : ''}`; }),
  };
  const run = $('.run-result');
  const foot = all('.road-next button').map(text);
  if (run || foot.length) {
    const says = text($('.coin-says'));
    const result = { after: says.startsWith('This round never') ? 'undone' : says.startsWith('Nothing') ? 'nothing' : says.startsWith('Double') ? 'double' : null, bids: Object.fromEntries(all('.seat').filter((e) => $('.delta', e)).map((e) => [e.dataset['seat'], number(text($('.delta', e))) * (/^[-−]/.test(text($('.delta', e))) ? -1 : 1)])) };
    if (run) return { place: 'end', ...table, result, says: (run.firstChild ? [...run.childNodes].filter((n) => !(n instanceof HTMLElement && n.classList.contains('muted'))).map((n) => n.textContent).join('') : '').replace(/^(You have walked the whole Road) on \w+/, '$1').trim() + ($('.run-stars .stars') ? `, ${label($('.run-stars .stars')!)}` : ''), ...more };
    return { place: 'round', ...table, result, buttons: foot.map((t) => (t.startsWith('Double or nothing') ? 'coin' : t.startsWith('It never happened') ? 'hourglass' : /^(Give up|Let (a candle|the feather) burn)/.test(t) ? 'take' : t.startsWith('Next round') ? 'deal' : t)), ...more };
  }
  const bids = all('.prompt button.bid:enabled').map((e) => e.dataset['n']);
  const calls = all('.coin-calls button:enabled').length;
  const legal = all('.hand .cardbtn.legal').map((e) => e.dataset['id']);
  const phase = bids.length ? 'bidding' : legal.length ? 'playing' : calls ? 'duel' : $('.prompt .suit-btn') ? 'chooseTrump' : all('.de-panel button').some((e) => text(e) === 'Decline') ? 'adjustBids' : 'waiting';
  return {
    place: phase === 'waiting' ? 'waiting' : 'turn', ...table, phase, trump: ((t) => (t in { 'No trump': 1, 'Lead colour': 1 } ? 'none' : t))(/^Trump: ([^.]+)\./.exec(label($('.trump-chip')!))?.[1] ?? '?'),
    hand: all('.hand button.cardbtn').map((e) => e.dataset['id']), hidden: all('.hand .facedown').length, trick: all('.trick .cardwrap[role=img]').map(card),
    can: phase === 'playing' ? legal : phase === 'bidding' ? bids : [], ...more,
  };
}
const NAMES = Object.fromEntries(KEEPSAKES.map((k) => [k.name, k.id]));

/** The same words for the same things, in whatever order they were written down. */
const inOrder = (_: string, v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const plainly = (v: unknown): string => JSON.stringify(v, inOrder) ?? 'nothing';
/** What is different, in one line for each. */
export function differences(want: Looks, got: Record<string, unknown>): string[] {
  return Object.keys(want).filter((k) => plainly(want[k]) !== plainly(got[k])).map((k) => `${k}: expected ${plainly(want[k])}, seen ${plainly(got[k])}`);
}

export class Hands {
  readonly walk: Walk;
  readonly faults: Fault[] = [];
  readonly asides: Partial<Record<string, number>> = {};
  page!: Page;
  private ctx!: BrowserContext;
  private readonly o: Options;
  /** The life before this round, as the bars showed it. */
  private before: { you: number; boss: number } | null = null;
  private worn: string;
  private did = 'opened the page';
  private pictures = 0;

  constructor(walk: Walk, o: Options) { this.walk = walk; this.o = o; this.worn = o.look ?? 'medieval'; }
  private get speed() { return this.o.speed ?? SKIP; }

  async open(browser: Browser): Promise<void> {
    const { window = { width: 1366, height: 768 }, touch = false, url } = this.o;
    this.ctx = await browser.newContext({ reducedMotion: this.o.motion ? 'no-preference' : 'reduce', viewport: window, hasTouch: touch });
    await this.ctx.addInitScript(({ look, saved }) => {
      if (!localStorage.getItem('jg-road')) localStorage.setItem('jg-road', saved);
      if (!localStorage.getItem('jg-look')) localStorage.setItem('jg-look', look);
      localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
      sessionStorage.setItem('jg-entered', '1');
      localStorage.setItem('jg-met-jester', '1');
      // The next road is the one the robot says.
      const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (<T extends ArrayBufferView>(a: T) => {
        const seed = (window as { __robot?: number }).__robot;
        if (seed === undefined || !(a instanceof Uint32Array)) return real(a as never);
        a.fill(seed);
        return a;
      }) as typeof crypto.getRandomValues;
    }, { look: this.worn, saved: JSON.stringify(this.walk.begins) });
    const page = (this.page = await this.ctx.newPage());
    page.setDefaultTimeout(PATIENCE);
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') void this.fault(`console ${m.type()}`, `${m.text()} (${m.location().url.replace(url, '')})`); });
    page.on('pageerror', (e) => void this.fault('error in the page', e.stack ?? e.message));
    page.on('response', (r) => { if (r.status() >= 400) void this.fault('a file is missing', `${r.status()} ${r.url().replace(url, '')}`); });
    page.on('dialog', (d) => { void this.fault('a box of the browser', d.message()); void d.dismiss(); });
    await installSpeed(page, this.speed);
    await page.goto(`${url}/#road`);
  }
  close(): Promise<void> { return this.ctx.close(); }

  private async fault(what: string, more: string, picture = false): Promise<void> {
    const { seed, level, n } = this.walk;
    const { window: w = { width: 1366, height: 768 } } = this.o;
    const f: Fault = { seed, level, step: n, what, more, look: this.worn, window: `${w.width}x${w.height}`, did: this.did };
    this.faults.push(f);
    this.o.say?.(`! ${level} ${seed} step ${n}, ${this.worn}, ${f.window}: ${what}: ${more}\n    after: ${this.did}`);
    if (picture && this.o.out && this.pictures++ < 8) {
      const path = `${this.o.out}/${level}-${seed}-${n}-${this.pictures}.png`;
      await this.page.screenshot({ path }).then(() => { f.picture = path; }, () => {});
    }
  }
  private look() { return this.page.evaluate(look, NAMES); }
  private saved(): Promise<Saved> { return this.page.evaluate(() => JSON.parse(localStorage.getItem('jg-road') ?? '{"run":null,"best":{},"last":null,"top":[]}') as Saved); }

  /** Waits until everything is as it should be. If it never is, that is a fault, and the robot goes on from what the page says. */
  private async arrive(): Promise<boolean> {
    const want = expected(this.walk);
    const end = Date.now() + PATIENCE;
    let got = await this.look().catch(() => null);
    // A page that is just being loaded can't be asked.
    while (!got || got.adding || differences(want, got).length) {
      if (Date.now() > end) {
        const wrong = got ? differences(want, got) : ['the page does not answer'];
        await this.fault(got && got.place !== want.place ? 'stuck' : 'the page is not what the rules say', wrong.join('\n      '), true);
        return false;
      }
      await this.page.waitForTimeout(15);
      got = await this.look().catch(() => null);
    }
    if (got.junk) await this.fault('strange words', got.junk, true);
    if (got.error) await this.fault('an error in red', got.error, true);
    await this.sums(got);
    // It is written down a moment after it is shown.
    const plain = (s: Saved) => plainly([s.run && { ...s.run, began: 0 }, s.best, s.last && { ...s.last, began: 0 }, s.top.map((t) => ({ ...t, began: 0 }))]);
    const saved = plain(this.walk.saved);
    for (;;) {
      const there = plain(await this.saved());
      if (there === saved) break;
      if (Date.now() > end) { await this.fault('something else was saved', `expected ${saved}\n      saved ${there}`); break; }
      await this.page.waitForTimeout(15);
    }
    return true;
  }

  /** The results in words, added up by hand, have to lead to the new life in the bars. */
  private async sums(got: Awaited<ReturnType<Hands['look']>>): Promise<void> {
    const [you, max] = (got['you'] ?? []) as number[];
    const [boss, most] = (got['boss'] ?? []) as number[];
    if (you === undefined || boss === undefined) { this.before = null; return; }
    const { before } = this;
    if (got.place === 'turn') { if (!before) this.before = { you, boss }; return; }
    if (!before || (this.walk.fight?.drawn ?? false)) return;
    const n = (is: RegExp) => Number(is.exec(got.sums.find((s) => is.test(s)) ?? '')?.[1] ?? 0);
    // 149.3K is something between 149,300 and 149,400.
    const unit = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
    const amount = (s = ''): [number, number] => { const m = /(\d+(?:\.\d+)?)([KMBT]?)(?= )/.exec(s); const u = unit[m?.[2] as keyof typeof unit]; return [Number(m?.[1] ?? 0) * (u ?? 1), u ? u / 10 : 0]; };
    const [[hit, slack], [hurt]] = [amount(got.sums[0]), amount(got.sums[1])];
    const rose = got.sums.some((s) => s.includes('rises again'));
    const mended = n(/^\+(\d+) life/);
    let me = Math.max(0, Math.min(max!, before.you + mended - hurt));
    if (!me && you === Math.min(max!, 75) && this.walk.fight!.run.kit.includes('candle')) me = you;
    if (!me && you === Math.round(max! / 5) && this.walk.fight!.run.kit.includes('feather')) me = you;
    const it = rose ? Math.round(most! * 0.6) : Math.min(most!, Math.max(0, before.boss - hit) + n(/^\+(\d+) drained/));
    if (me !== you) await this.fault('the results do not add up to your life', `${before.you} before, results ${JSON.stringify(got.sums)} ${JSON.stringify(got['result'])}, bar ${you}`, true);
    if (Math.abs(it - boss) > slack) await this.fault('the results do not add up to the life of the boss', `${before.boss} before, results ${JSON.stringify(got.sums)} ${JSON.stringify(got['result'])}, bar ${boss}`, true);
  }

  // ---- the mouse ------------------------------------------------------------------------------
  private button(name: string | RegExp, within: Page | Locator = this.page): Locator { return within.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }); }
  private async press(at: Locator): Promise<void> { await at.click(); }

  private async menu(): Promise<Locator> {
    await this.press(this.page.locator('.menu-btn'));
    return this.page.getByRole('dialog', { name: 'Menu' });
  }
  private async power(move: Extract<RoadMove, { type: 'power' }>): Promise<void> {
    const { page } = this;
    await this.press(page.locator(`.power[data-id="${move.id}"]`));
    const ask = page.locator('.modal.ask');
    if (move.target) await this.press(ask.locator(`[data-player="${move.target}"]`));
    else if (move.suit) await this.press(ask.locator(`[data-suit="${move.suit}"]`));
    else if (move.delta) await this.press(this.button(move.delta < 0 ? /^One less/ : /^One more/, ask));
    else if (move.cardId) {
      const { game } = this.walk.fight!;
      const cards = sortHand(getPlayerView(game, YOU_ID).hand);
      const at = cards.findIndex((c) => c.id === move.cardId);
      if (at < 0) throw new Error(`the robot can't see ${move.cardId}`);
      await this.press(ask.locator('.ask-cards .cardbtn').nth(at));
    }
  }
  private async move(step: Extract<Step, { do: 'move' }>): Promise<void> {
    const { page } = this;
    const { move } = step;
    const { game } = this.walk.fight!;
    const others = game.players.filter((p) => p.id !== YOU_ID);
    switch (move.type) {
      case 'power': return this.power(move);
      case 'coin':
        await this.press(this.button(/^Double or nothing/));
        await this.press(this.button('Toss the coin'));
        if (step.reload) { this.count('reload in the toss'); await page.reload(); } else await page.locator('.coin-stage.bet').waitFor({ state: 'detached' }); // (after it the coin for a draw may come)
        return;
      case 'hourglass': return this.press(this.button('It never happened'));
      case 'take': return this.press(this.button(/^(Give up|Let (a candle|the feather) burn)$/));
      case 'bid':
        if (move.sideBet) {
          const box = page.locator('.side-bet');
          await this.press(box.locator('.sb-row').first().locator('button').nth(1 + others.findIndex((p) => p.id === move.sideBet!.target)));
          await this.press(box.locator('.sb-row').nth(1).locator('button').nth(move.sideBet.tricks));
        }
        return this.press(page.locator(`.prompt button.bid[data-n="${move.bid}"]`));
      case 'play': return this.press(page.locator(`.hand .cardbtn[data-id="${move.cardId}"]`));
      case 'chooseTrump': return this.press(page.locator('.prompt .suit-btn').nth(deckSuits(game.config.deck).indexOf(move.suit)));
      case 'skipAdjust': return this.press(this.button('Decline'));
      case 'adjustBid': {
        const panel = page.locator('.de-panel');
        await this.press(panel.locator('.sb-row').first().locator('button').nth(others.findIndex((p) => p.id === move.target)));
        return this.press(panel.locator('.sb-row').nth(1).locator('button').filter({ hasText: new RegExp(`^${move.delta > 0 ? '\\+' : ''}${move.delta} `) }));
      }
      case 'callCoin': return this.press(page.locator(`.coin-calls [data-side="${move.side}"]`));
    }
  }
  private count(what: string) { this.asides[what] = (this.asides[what] ?? 0) + 1; }

  private async act(step: Step): Promise<void> {
    const { page, walk } = this;
    switch (step.do) {
      case 'setOut':
        await this.next();
        await this.press(page.locator(`.road-pick[data-level="${step.level}"]`));
        return this.press(this.button('Set out'));
      case 'take': {
        await this.press(step.what === 'rest' ? this.button(/^Rest instead/) : page.locator(`.offer[data-id="${step.what}"]`));
        // The last one has an entrance of his own, with a button.
        if (bossOf(choose(walk.saved.run!, step.what))!.secret) await this.press(this.button(/^Face (him|her)$/));
        return;
      }
      case 'fight': this.before = null; return this.press(this.button('Fight'));
      case 'deal': this.before = null; return this.press(this.button('Next round'));
      case 'goOn': return this.press(page.locator('.overlay-panel button.primary, .table-overlay button.primary').or(this.button(/^(To the treasure|Choose a keepsake|New run)$/)).first());
      case 'startOver': {
        await this.next();
        if (walk.fight) {
          const menu = await this.menu();
          const ended = walk.place() === 'end' && !walk.saved.run;
          await this.press(this.button(ended ? /^New run/ : /^Start over/, menu));
          if (ended) return;
        } else await this.press(this.button(/^Start over/));
        return this.press(this.button(/^Start over/, page.getByRole('dialog', { name: 'Start the Road over?' })));
      }
      case 'move':
        // While the others think: time stands almost still until the Spyglass has been pressed.
        if (step.spy) await setSpeed(page, 0.05);
        await this.move(step);
        if (step.spy) {
          await this.press(page.locator('.power[data-id="spyglass"]'));
          await setSpeed(page, this.speed);
          await this.press(page.locator(`.modal.ask [data-player="${step.spy}"]`));
        }
    }
  }
  /** What the next road is made from. */
  private next(): Promise<void> { const seed = this.walk.roadSeed(); return this.page.evaluate((s) => { (window as { __robot?: number }).__robot = s; }, seed); }

  /** Something on the way that must change nothing. */
  private async besides(what: Aside): Promise<void> {
    const { page, walk } = this;
    const at = walk.place();
    this.count(`${what} (${at})`);
    if (what === 'reload') {
      const shot = async () => { const { sums, error, junk, ...rest } = await this.look(); const { powers, ...r } = rest as Record<string, unknown>; return plainly([r, powers]); };
      const was = await shot();
      await page.reload();
      walk.cameBack();
      if (!(await this.arrive())) return;
      if (at === walk.place() && walk.fight?.game.phase !== 'duel') { const now = await shot(); if (now !== was) await this.fault('another table after a reload', `${was}\n      ${now}`, true); }
    } else if (what === 'theme') {
      await this.press(this.button(/^Settings/, await this.menu()));
      const picker = page.getByRole('dialog', { name: 'Settings' });
      await this.press(picker.getByRole('tab', { name: 'Look' }));
      await this.press(picker.getByRole('radiogroup', { name: 'Theme' }).locator('[aria-checked="false"]').first());
      this.worn = this.worn === 'medieval' ? 'clockwork' : 'medieval';
      await page.waitForFunction((l) => document.documentElement.dataset['look'] === l, this.worn);
      await this.press(this.button('Resume game', picker));
    } else if (what === 'stop') {
      if (at === 'choose' || at === 'meet') await this.press(this.button('Stop for today'));
      else if (at === 'end') await this.press(this.button(walk.saved.run ? 'Stop for today' : 'Back to Solo'));
      else {
        await this.press(this.button(/^Main menu/, await this.menu()));
        await this.press(this.button(/^Leave/, page.getByRole('dialog', { name: 'Leave to the main menu?' })));
        await this.press(this.button('Play solo'));
      }
      walk.cameBack();
      const { run } = walk.saved;
      await this.press(this.button(run ? 'Walk on' : 'Set out', page.getByRole('region', { name: 'The Road' })));
    } else if (what === 'peek') {
      const asks = page.locator('.power:enabled:not([data-id="sand"])');
      if (at === 'round' && (await this.button(/^Double or nothing/).count())) {
        await this.press(this.button(/^Double or nothing/));
        await this.press(this.button(/^(Keep the|Not yet)/));
      } else if (await asks.count()) {
        await this.press(asks.first());
        await this.press(this.button('Not now'));
      } else {
        await this.press(page.locator('.tool').first());
        await this.press(this.button('Resume game'));
      }
    }
    await this.arrive();
  }

  /** The whole run. */
  async go(): Promise<void> {
    const { walk } = this;
    const { until = Infinity } = this.o;
    let bad = 0;
    let fine = await this.arrive();
    while (!walk.over && walk.n < until) {
      const at = walk.place();
      try {
        if (!fine) throw new Error('lost');
        const aside = walk.aside();
        if (aside) { this.did = `${aside} at step ${walk.n} (${at})`; await this.besides(aside); if (walk.over) break; }
        const step = walk.next();
        this.did = `${JSON.stringify(step)} (${at}${walk.fight ? `, ${bossOf(walk.fight.run)!.id}, round ${walk.fight.game.round}` : ''})`;
        await this.act(step);
        const began = step.do === 'setOut' || step.do === 'startOver' ? (await this.saved()).run?.began : undefined;
        walk.do(step, began);
        fine = await this.arrive();
      } catch (e) {
        if ((e as Error).message !== 'lost') await this.fault('a click does not work', (e as Error).message.split('\n').slice(0, 12).join('\n      '), true);
        if (++bad > 3) { await this.fault('given up', 'too many faults in this run'); return; }
        // From the start, as a player would try it.
        await this.page.reload();
        walk.takeOver(await this.saved());
        walk.n++;
        this.before = null;
        this.did = 'a reload after a fault';
        fine = await this.arrive();
      }
    }
    if (walk.over) { this.did = 'the end'; walk.fight = null; await this.arrive(); }
  }
}
