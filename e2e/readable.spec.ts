// Can everybody play? (D-144) For players who can't tell colours apart, who read large, who don't see the screen at all, who
// need contrast, or who don't want things to move. Measured in Chromium, which can imitate other eyes and other settings.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { BOSSES } from '@wizard/game-engine';
import { unreachable } from './reach.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
import { skipTale } from './told.ts';

test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can imitate this');

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const LOOKS = ['medieval', 'clockwork'] as const;
async function openPage(browser: Browser, { look = 'medieval', width = 1366, height = 768, speed = SKIP }: { look?: string; width?: number; height?: number; speed?: number } = {}): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height } });
  await skipTale(ctx);
  open.push(ctx);
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  }, look);
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  return page;
}
const go = async (page: Page, hash: string) => {
  await page.goto('about:blank');
  await page.goto(`${server.url}/${hash}`);
  await expect(page.locator('h1').first()).toBeVisible();
};
async function freeGame(page: Page, { rounds = 0, modes = [] }: { rounds?: number; modes?: readonly string[] } = {}) {
  await go(page, '#free');
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  for (const m of modes) await page.getByText(m, { exact: true }).click();
  if (rounds) {
    await page.getByRole('textbox', { name: /^Rounds/ }).fill(String(rounds));
    await page.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
  }
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await expect(page.locator('.round')).toContainText('Round 1');
}
/** Plays any allowed move until all of these are on the page. */
const playUntil = (page: Page, ...all: string[]) => page.waitForFunction((all) => {
  if (document.querySelector('.herald, .trump-reveal')) return false;
  if (all.every((s) => document.querySelector(s))) return true;
  const on = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
  (on('.coin-calls button') ?? on('.next-round-btn') ?? on('.xpredict .primary') ?? on('.extreme .action-main > .row button') ?? [...document.querySelectorAll<HTMLButtonElement>('.de-panel button')].find((b) => b.textContent === 'Decline' && !b.disabled) ?? on('.prompt button.bid') ?? on('.hand .cardbtn.legal') ?? on('.prompt .suit-btn'))?.click();
  return false;
}, all, { polling: 30, timeout: 100_000 });

/** Inside the page: the pixels of a picture of the window, and how much two of its colours differ (WCAG). */
const TOOLS = `
  window.lightOf = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  window.ratioOf = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  window.pictureOf = async (png) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    return (x, y, w = 1, h = 1) => c.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))).data;
  };`;
declare global {
  interface Window {
    lightOf(rgb: readonly number[]): number;
    ratioOf(a: number, b: number): number;
    pictureOf(png: string): Promise<(x: number, y: number, w?: number, h?: number) => Uint8ClampedArray>;
    heard: string[];
    moved: Record<string, string>;
  }
}
const picture = async (page: Page) => {
  await page.evaluate(TOOLS);
  return (await page.screenshot()).toString('base64');
};

// ---- colours ---------------------------------------------------------------------------------------------

for (const look of LOOKS) test(`without colours (${look}): every suit has a sign that stands out and looks like no other, on small cards too`, async ({ browser }) => {
  const page = await openPage(browser, { look, width: 844, height: 390 });
  await go(page, '#extreme');
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  // Fifteen cards of five suits, and nothing is dim yet.
  await expect(page.locator('.xpredict')).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  for (const type of ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'] as const) {
    await cdp.send('Emulation.setEmulatedVisionDeficiency', { type });
    const png = await picture(page);
    const signs = await page.evaluate(async (png) => {
      const at = await window.pictureOf(png);
      const seen = new Map<string, { range: number; rim: number; shape: number[] }>();
      for (const b of document.querySelectorAll<HTMLElement>('.hand .cardbtn')) {
        const suit = b.getAttribute('aria-label')!.split(' ')[0]!;
        const svg = b.querySelector('.pc-corner svg')!.getBoundingClientRect();
        if (seen.has(suit)) continue;
        const [w, h] = [Math.round(svg.width) + 2, Math.round(svg.height) + 2];
        const px = at(svg.left - 1, svg.top - 1, w, h);
        const light = Array.from({ length: w * h }, (_, i) => window.lightOf([px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!]));
        const sorted = [...light].sort((a, b) => a - b);
        const [dark, bright] = [sorted[Math.floor(sorted.length * 0.05)]!, sorted[Math.floor(sorted.length * 0.95)]!];
        // Six by six fields, from dark (0) to bright (1): what is left of a shape for somebody who sees no colour.
        const shape = Array.from({ length: 36 }, (_, k) => {
          const field = light.filter((_, i) => Math.floor(((i % w) / w) * 6) === k % 6 && Math.floor((Math.floor(i / w) / h) * 6) === Math.floor(k / 6));
          return (field.reduce((a, b) => a + b, 0) / field.length - dark) / (bright - dark);
        });
        seen.set(suit, { range: window.ratioOf(bright, dark), rim: bright, shape });
      }
      return [...seen].map(([suit, s]) => ({ suit, ...s }));
    }, png);
    expect(signs.length, 'suits in the hand').toBeGreaterThanOrEqual(4);
    for (const s of signs) expect(s.range, `${type}, ${s.suit}: the sign against what is around it`).toBeGreaterThan(4.5);
    for (const a of signs) for (const b of signs) {
      if (a.suit >= b.suit) continue;
      const apart = a.shape.reduce((sum, v, i) => sum + Math.abs(v - b.shape[i]!), 0) / 36;
      expect(apart, `${type}: ${a.suit} and ${b.suit} look alike`).toBeGreaterThan(0.1);
    }
  }
});

test('without colours: cards you may play stand higher, teams have letters, tricks won are full squares, also with Windows\' high contrast', { tag: '@quick' }, async ({ browser }) => {
  const page = await openPage(browser);
  await freeGame(page, { modes: ['Teams'] });
  await playUntil(page, '.hand .legal', '.hand .illegal', '.pip.won', '.pip.need');
  const tops = (sel: string) => page.locator(sel).evaluateAll((all) => all.map((e) => e.getBoundingClientRect().top));
  // Once they have risen: the turn has only just come, and on a busy machine they were measured on their way up.
  await expect(async () => expect(Math.max(...await tops('.hand .legal'))).toBeLessThan(Math.min(...await tops('.hand .illegal')) - 5)).toPass({ timeout: 3_000 });
  for (const label of await page.locator('.hand .illegal').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')))) expect(label).toMatch(/\(cannot be played now\)$/);
  expect(await page.locator('.seat .team-badge').allTextContents()).toEqual(expect.arrayContaining(['Team A', 'Team B']));
  // A bid that is still open, one that is met, and the broken ones, whose plate is darker.
  const seat = page.locator('.seat:has(.pip.won)').first();
  for (const forcedColors of ['none', 'active'] as const) for (const stake of ['open', 'exact', 'short', 'over'] as const) {
    await page.emulateMedia({ forcedColors, reducedMotion: 'reduce' });
    await seat.evaluate((e, stake) => { for (const c of [...e.classList]) if (c.startsWith('stake-')) e.classList.remove(c); e.classList.add(`stake-${stake}`); }, stake);
    const png = await picture(page);
    const [won, need] = await page.evaluate(async (png) => {
      const at = await window.pictureOf(png);
      // The light in the middle of a patch: a crack that runs through it changes nothing.
      const light = (x: number, y: number, w: number, h: number) => {
        const px = at(x, y, w, h);
        return Array.from({ length: px.length / 4 }, (_, i) => window.lightOf([px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!])).sort((a, b) => a - b)[px.length >> 3]!;
      };
      return ['.pip.won', '.pip.need'].map((s) => {
        const e = document.querySelector(s)!;
        const r = e.getBoundingClientRect();
        const plate = e.closest('.seat')!.getBoundingClientRect();
        // The square inside its frame, against the plate it stands on.
        return window.ratioOf(light(r.left + 3, r.top + 3, r.width - 6, r.height - 6), light(plate.right - 60, plate.bottom - 24, 48, 14));
      });
    }, png) as [number, number];
    expect(won, `high contrast ${forcedColors}, bid ${stake}: a trick that is won`).toBeGreaterThan(1.35);
    expect(need, `high contrast ${forcedColors}, bid ${stake}: one that is still to come`).toBeLessThan(1.2);
  }
});

// ---- a screen reader --------------------------------------------------------------------------------------

test('a whole game by ear: every card, bid and trick once, your turn with what you may play, and the results', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await openPage(browser, { speed: 8 });
  // Everything that a live region adds or changes, as a screen reader hears of it.
  await page.addInitScript(() => {
    window.heard = [];
    const live = '[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log]';
    const listen = () => new MutationObserver((all) => {
      for (const m of all) {
        const el = m.target instanceof Element ? m.target : m.target.parentElement;
        if (!el?.closest(live) || el.closest('[aria-hidden=true]')) continue;
        const added = m.type === 'characterData' ? [m.target] : [...m.addedNodes];
        for (const n of added) if (n.textContent?.trim() && !(n instanceof Element && n.matches('[aria-hidden=true]'))) window.heard.push(n.textContent.trim());
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    if (document.body) listen(); else addEventListener('DOMContentLoaded', listen);
  });
  await freeGame(page, { rounds: 3 });

  let turns = 0;
  const seen = new Set<string>();
  for (let over = false; !over;) {
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLButtonElement>('.prompt button.bid, .prompt .suit-btn, .hand .legal, .overlay-foot button, .coin-calls button')].some((b) => !b.disabled));
    await page.waitForTimeout(120); // the words come right after the focus
    const heard = (await page.evaluate(() => window.heard.splice(0))).join('\n');
    if (await page.locator('.coin-calls').isVisible()) {
      await page.locator('.coin-calls button:enabled').first().click();
      continue;
    }
    if (await page.locator('.overlay-foot button').count()) {
      over = !(await page.locator('.next-round-btn').count());
      expect(heard).toMatch(over ? /Game over\. .+ wins?\./ : /Round \d is over\. You bid \d and won (\d|none): (plus|minus) \d+ points\./);
      expect(heard.match(/Totals: /g)).toHaveLength(1);
      if (!over) await page.locator('.next-round-btn').click();
      continue;
    }
    turns++;
    expect(heard.match(/Your turn: /g), heard).toHaveLength(1);
    if (await page.locator('.hand .legal').count()) {
      // What lies on the table was said, and has a name with its suit.
      const cards = await page.locator('.trick figure').evaluateAll((all) => all.map((f) => [f.querySelector('figcaption')!.textContent!, f.querySelector('[role=img]')!.getAttribute('aria-label')!.split(',')[0]!] as const));
      const played = [...heard.matchAll(/([\w ]+): ((?:Crimson|Azure|Verdant|Gold) \d+|Sorcerer|Jester)\./g)].map((m) => `${m[1]!.trim()}: ${m[2]}`);
      const once = played.filter((p) => /\d$/.test(p)); // a Sorcerer and another Sorcerer sound the same
      expect(new Set(once).size, `said twice:\n${heard}`).toBe(once.length);
      for (const [who, card] of cards) expect(played).toContain(`${who}: ${card}`);
      played.forEach((p) => seen.add(p));
      if (await page.locator('.hand .illegal').count()) expect(heard).toMatch(/You may play: /);
      await page.locator('.hand .legal').first().click();
    } else await page.locator('.prompt button.bid:enabled, .prompt .suit-btn').first().click();
    // Not a flood: four players bid or play a card each, and a trick or a round may end between two turns of yours.
    expect(heard.split('\n').length, heard).toBeLessThanOrEqual(12);
  }
  expect(turns).toBeGreaterThanOrEqual(3 + 1 + 2 + 3);
  expect(seen.size).toBeGreaterThan(5);
});

test('the trick that decided the game, by ear: its cards and who won it, once each, and nobody is waited for', async ({ browser }) => {
  const page = await openPage(browser);
  await page.clock.setFixedTime(new Date(2026, 11, 28, 21, 0)); // a deal in which a Jester breaks a bid (replay.spec.ts)
  await page.goto(`${server.url}/#daily`);
  await page.evaluate(() => window.setInterval(() => {
    const pick = (s: string) => document.querySelector<HTMLButtonElement>(s);
    if (!document.querySelector('.replay')) (pick('.next-round-btn') ?? pick('.coin-calls button:enabled') ?? pick('.prompt button.bid:enabled') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
  }, 200));
  await expect(page.locator('.deciding')).toBeVisible({ timeout: 60_000 });
  await page.locator('.deciding').getByRole('button', { name: 'Watch' }).click();
  const log = page.locator('.replay [role=log]');
  await expect(log).toContainText(/wins? the trick/);
  await page.waitForTimeout(500);
  const heard = (await log.locator('p').allTextContents()).join('\n');
  const names = await page.locator('.replay .trick figure [role=img]').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')!.split(',')[0]!));
  expect(names.length).toBeGreaterThan(2);
  expect(heard.match(/: (?:(?:Crimson|Azure|Verdant|Gold) \d+|Sorcerer|Jester)\./g), heard).toHaveLength(names.length);
  for (const name of names) expect(heard).toContain(`: ${name}.`);
  expect(heard.match(/wins? the trick/g)).toHaveLength(1);
  expect(heard).not.toMatch(/Waiting for|Your turn/);
});

test('the Jester\'s words are read once and whole, not letter by letter', async ({ browser }) => {
  const page = await openPage(browser, { speed: 4 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(server.url);
  await page.getByRole('button', { name: 'How to play' }).first().click();
  await page.getByRole('button', { name: 'Play the first lesson' }).click();
  const say = page.locator('.coach-say');
  await expect(say.locator('.spoken')).toHaveAttribute('aria-hidden', 'true');
  const whole = await say.locator('.sr-only').textContent();
  expect(whole!.length).toBeGreaterThan(20);
  await expect(say.locator('.said').first()).not.toBeEmpty();
  expect(await say.locator('.sr-only').textContent()).toBe(whole);
  expect(await say.locator('.spoken').textContent()).toBe(whole);
});

// ---- contrast --------------------------------------------------------------------------------------------

/** Words with less than 4.5 : 1 against what is really behind them: a picture is taken without the words. Not what can't be pressed now. */
async function tooFaintHere(page: Page): Promise<string[]> {
  type Word = { text: string; colour: string; opacity: number; x: number; y: number; w: number; h: number };
  const words = await page.evaluate(() => {
    const out: Word[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode as Text;
      const e = n.parentElement!;
      if (!n.data.trim() || e.closest('.sr-only, script, style, .pcard, .placed figcaption, :disabled')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      if (b.width < 3 || b.height < 3) continue;
      let opacity = 1;
      for (let x: Element | null = e; x; x = x.parentElement) opacity *= Number(getComputedStyle(x).opacity);
      if (opacity < 0.05 || getComputedStyle(e).visibility === 'hidden') continue;
      const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit && !e.contains(hit) && !hit.contains(e)) continue; // something lies over it
      out.push({ text: n.data.trim().slice(0, 40), colour: getComputedStyle(e).color, opacity, x: b.left, y: b.top, w: b.width, h: b.height });
    }
    return out;
  });
  expect(words.length).toBeGreaterThan(5);
  const style = await page.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; transition: none !important; }' });
  const png = await picture(page);
  await style.evaluate((e) => e.parentNode!.removeChild(e));
  return page.evaluate(async ([words, png]) => {
    const at = await window.pictureOf(png);
    return words.flatMap((t) => {
      const px = at(t.x, t.y, t.w, t.h);
      const ground = [0, 1, 2].map((k) => { let sum = 0; for (let i = k; i < px.length; i += 4) sum += px[i]!; return sum / (px.length / 4); });
      const c = t.colour.match(/[\d.]+/g)!.map(Number);
      const a = (c[3] ?? 1) * t.opacity;
      const ratio = window.ratioOf(window.lightOf(ground.map((g, k) => c[k]! * a + g * (1 - a))), window.lightOf(ground));
      return ratio < 4.5 ? [`"${t.text}" ${ratio.toFixed(1)}`] : [];
    });
  }, [words, png] as const);
}

/** Until nothing in the window has changed its place for a moment: the "Winning" tag, for one, comes after its card. */
const still = (page: Page) => page.evaluate(async () => {
  const places = () => [...document.querySelectorAll('body *')].map((e) => { const r = e.getBoundingClientRect(); return `${r.left},${r.top},${r.width}`; }).join(' ');
  for (let last = '', same = 0; same < 4;) {
    await new Promise((go) => setTimeout(go, 60));
    const now = places();
    same = now === last ? same + 1 : 0;
    last = now;
  }
});
/** The whole page, a window at a time: a picture of all of it at once would change the window, and with it the size of everything. */
async function tooFaint(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (let y = 0; ; y += 500) {
    const more = await page.evaluate((y) => { scrollTo(0, y); return y + innerHeight < document.documentElement.scrollHeight; }, y);
    out.push(...await tooFaintHere(page));
    if (!more) return out;
  }
}

const PLAYED = JSON.stringify({ bots: { games: 3, wins: 1, bids: [[4, 6], [2, 6]], bestRound: 30, bestGame: 90 }, people: {}, bosses: {}, row: 4, longestRow: 6, counted: [] });
/** Half of the way behind you: at its beginning nearly every stop is locked, and says nothing. */
const HALFWAY = JSON.stringify(Object.fromEntries(BOSSES.slice(0, 10).map((b) => [b.id, { stars: { medium: 2 }, losses: 1 }])));
for (const look of LOOKS) test(`contrast (${look}): all words on the main pages and at the table have at least 4.5 : 1`, async ({ browser }) => {
  test.setTimeout(150_000);
  const page = await openPage(browser, { look });
  const faint: string[] = [];
  const read = async (where: string) => {
    await still(page);
    faint.push(...(await tooFaint(page)).map((w) => `${where}: ${w}`));
  };
  for (const hash of ['', '#solo', '#free', '#story', '#road', '#stats', '#achievements']) {
    await go(page, hash);
    if (!hash) await page.evaluate(([s, b]) => { localStorage.setItem('jg-stats', s!); localStorage.setItem('jg-story', b!); }, [PLAYED, HALFWAY]); // without a game the statistics are four words
    await read(hash || 'home');
  }
  await freeGame(page, { modes: ['Teams'] });
  // With gold and without it: its dark tone alone was too light for a word.
  await playUntil(page, '.prompt button.bid:not(:disabled)');
  await read('bids');
  // Your turn, and still your turn when all has come to rest: right after your own card the hand looks as before for an instant.
  for (let mine = false; !mine;) {
    await playUntil(page, '.hand .legal', '.trick figure');
    await still(page);
    mine = await page.locator('.hand .legal').count() > 0 && await page.locator('.trick figure').count() > 0;
  }
  for (const suit of ['Gold', 'Verdant', 'Azure', 'Crimson'] as const) {
    const dark = await page.evaluate((s) => [...document.querySelectorAll<HTMLElement>('.pcard')].find((c) => c.closest('.cardbtn')?.getAttribute('aria-label')?.startsWith(s))?.style.getPropertyValue('--sw'), suit);
    if (dark) await page.locator('.trump-chip').evaluate((e, c) => e.style.setProperty('--sw', c), dark);
    await read(`trick, ${suit}`);
  }
  await playUntil(page, '.next-round-btn');
  await read('results');
  expect([...new Set(faint)]).toEqual([]);
});

for (const look of LOOKS) test(`the focus frame (${look}) can be seen on parchment, in front of the room and on the cloth`, async ({ browser }) => {
  const page = await openPage(browser, { look });
  /** Along the frame: how well its better colour stands out against what is outside of it, at the worst place of most. */
  const frame = async (name: string) => {
    await page.keyboard.press('Shift'); // the keyboard is in use
    const png = await picture(page);
    const ratio = await page.evaluate(async (png) => {
      const at = await window.pictureOf(png);
      const e = document.activeElement!;
      const r = e.getBoundingClientRect();
      const css = getComputedStyle(e);
      const line = parseFloat(css.outlineOffset) + parseFloat(css.outlineWidth) / 2;
      const ring = parseFloat(css.outlineOffset) + parseFloat(css.outlineWidth) + 1;
      const all: number[] = [];
      for (let i = 1; i < 12; i++) {
        const y = r.top + (r.height * i) / 12;
        const [frame, halo, outside] = [line, ring, ring + 5].map((d) => window.lightOf([...at(r.left - d, y)].slice(0, 3))) as [number, number, number];
        all.push(Math.max(window.ratioOf(frame, outside), window.ratioOf(halo, outside)));
      }
      return all.sort((a, b) => a - b)[2]!;
    }, png);
    expect(ratio, name).toBeGreaterThanOrEqual(3);
  };
  await go(page, '');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^Story mode/ }).focus();
  await frame('Story mode, on parchment');
  await freeGame(page);
  await playUntil(page, '.hand .legal');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Scoreboard' }).or(page.getByRole('button', { name: /Sound and music/ })).first().focus();
  await frame('a button in the top bar, in front of the room');
  await page.locator('.hand .legal').first().focus();
  await frame('a card, on the cloth');
});

// ---- large ------------------------------------------------------------------------------------------------

/** What sticks out at the side. That the page itself could be pushed sideways is no excuse, and a phone's window grows with what is in it: the screen counts. */
const tooWide = (page: Page) => page.evaluate(() => {
  const root = document.documentElement;
  const all = [...document.querySelectorAll<HTMLElement>('main button, main input, main select, main h1, main h2, main p, main .cardwrap')].filter((e) => e.getBoundingClientRect().width && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr-only'));
  if (all.length < 5) return ['nothing to measure'];
  return all.flatMap((e) => {
    const r = e.getBoundingClientRect();
    for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth) return [];
    return r.left < -1 || r.right > root.clientWidth + 1 ? [`${e.className || e.tagName} "${e.textContent!.trim().slice(0, 24)}" ${Math.round(r.left)} to ${Math.round(r.right)}`] : [];
  }).concat(root.scrollWidth > root.clientWidth + 1 ? [`the page is ${root.scrollWidth} wide`] : []);
});

for (const height of [384, 325]) test(`the browser's zoom at 200 % on a laptop (683 x ${height}): everything is in reach, from the home page to the results`, async ({ browser }) => {
  const page = await openPage(browser, { width: 683, height });
  const wrong: string[] = [];
  for (const [hash, asks] of [['', ['Story mode', 'Daily deal', 'Create room', 'Achievements', 'Statistics', 'Settings']], ['#solo', ['Back']], ['#free', ['Back']], ['#story', ['Back']], ['#stats', ['Back']], ['#achievements', ['Back']]] as const) {
    await go(page, hash);
    wrong.push(...(await tooWide(page)).map((w) => `${hash || 'home'}: ${w}`));
    for (const name of asks) {
      const button = page.getByRole('button', { name }).last();
      await button.scrollIntoViewIfNeeded();
      await expect(button, `${hash || 'home'}: ${name}`).toBeInViewport({ ratio: 1 });
    }
  }
  await freeGame(page);
  const top = [{ what: '.topbar .menu-btn', how: 'now' }, { what: '.trump-chip', how: 'now' }, { what: '.prompt h2', how: 'now' }] as const;
  await playUntil(page, '.prompt button.bid:not(:disabled)');
  wrong.push(...await unreachable(page, [...top, { what: '.prompt button.bid', how: 'now' }]));
  await playUntil(page, '.hand .legal', '.trick figure');
  wrong.push(...await unreachable(page, [...top, { what: '.hand .legal', how: 'now' }, { what: '.trick figure', how: 'peeks' }]));
  await playUntil(page, '.next-round-btn');
  wrong.push(...await unreachable(page, [{ what: '.next-round-btn', how: 'now' }, { what: '.summary td', how: 'scrolls' }]));
  expect(wrong).toEqual([]);
});

test('larger text set in the browser: the menus grow, and nothing leaves its place; without it they stay as they are', async ({ browser }) => {
  const page = await openPage(browser);
  const cdp = await page.context().newCDPSession(page);
  const size = () => page.locator('h1').first().evaluate((e) => e.getBoundingClientRect().height);
  await go(page, '#story');
  const before = await size();
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 24 } });
  for (const hash of ['#story', '', '#free', '#stats', '#achievements']) {
    await go(page, hash);
    expect(await tooWide(page), hash).toEqual([]);
    if (hash !== '#story') continue;
    expect(await size()).toBeGreaterThan(before * 1.25);
    // The windows on the way stay in their column.
    expect(await page.locator('.boss-tile').evaluateAll((all) => all.filter((t) => t.querySelector('.stop-pic')!.getBoundingClientRect().right > t.getBoundingClientRect().right))).toHaveLength(0);
  }
});

test('a phone with everything enlarged (260 px wide): the home page fits', async ({ browser }) => {
  const page = await openPage(browser, { width: 260, height: 563 });
  await go(page, '');
  expect(await tooWide(page)).toEqual([]);
});

// ---- less motion -------------------------------------------------------------------------------------------

for (const look of LOOKS) test(`less motion (${look}): nothing moves in Settings, on the Road, in a trick and a won achievement`, async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await openPage(browser, { look, speed: 6 });
  await page.addInitScript(() => {
    window.moved = {};
    const watch = () => {
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect;
        const props = new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)));
        const steps = effect.getKeyframes().every((k) => /steps/.test(k.easing)) || /steps/.test(getComputedStyle(effect.target!).animationTimingFunction);
        if (Number(effect.getComputedTiming().duration) <= 1 || steps) continue; // shown and gone again, without a way between
        if (['transform', 'translate', 'rotate', 'scale', 'left', 'top', 'width'].some((p) => props.has(p))) window.moved[`${(a as CSSAnimation).animationName ?? 'transition'} on .${effect.target!.className}`] = [...props].join();
      }
      requestAnimationFrame(watch);
    };
    watch();
  });
  const moved: Record<string, string> = {};
  const keep = async () => Object.assign(moved, await page.evaluate(() => window.moved));
  await go(page, '');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  for (const name of ['Sound', 'Keys', 'Look']) await page.getByRole('tab', { name }).click();
  await expect(page.locator('.covers, .cover').first()).toBeVisible();
  await keep();
  await go(page, '#road');
  await page.getByRole('button', { name: 'Set out' }).click();
  await page.locator('.offer').first().click();
  await page.getByRole('button', { name: 'Fight' }).click();
  await playUntil(page, '.road-result'); // (the first boss of a road can fall in the first round)
  await keep();
  // A boss beaten on the Road was the first game already: then a lost one brings nothing new, and the notice never came.
  await page.evaluate(() => { for (const k of ['jg-achievements', 'jg-stats', 'jg-story', 'jg-road']) localStorage.removeItem(k); });
  await freeGame(page, { rounds: 1 });
  await playUntil(page, '.overlay-foot button:not(.next-round-btn)', '.new-achievements');
  await keep();
  expect(moved).toEqual({});
});
