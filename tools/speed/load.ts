// How long does the first visit take on a phone (D-147)? The web app must be built. Two lines, a slow processor, an empty
// browser every time; the median of all visits. Don't run anything else meanwhile.
//   node tools/speed/load.ts [visits] [port]
import { chromium } from '@playwright/test';
import { startServer } from '../../e2e/server.ts';

const VISITS = Number(process.argv[2] ?? 5);
const PORT = Number(process.argv[3] ?? 5400);
const CPU = 4;
/** Megabits per second, and ms there and back. */
const LINES = { '4G (9 Mbit, 170 ms)': [9, 170], 'weak 4G (1.6 Mbit, 150 ms)': [1.6, 150] } as const;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

const server = await startServer(PORT);
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const [name, [mbit, latency]] of Object.entries(LINES)) {
    const rows: Record<string, number>[] = [];
    for (let i = 0; i < VISITS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: (mbit * 1e6) / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
      let bytes = 0;
      const files: string[] = [];
      const asked = new Map<string, string>();
      cdp.on('Network.requestWillBeSent', (e) => asked.set(e.requestId, e.request.url));
      cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; files.push(`${Math.round(e.encodedDataLength / 1000)} ${asked.get(e.requestId)?.split('/').pop()}`); });
      // The player is in a hurry: presses each button as soon as it is there.
      await page.addInitScript(() => {
        const seen: Record<string, number> = ((window as unknown as { seen: object }).seen = {}) as Record<string, number>;
        const mark = (what: string) => { if (!(what in seen)) { seen[what] = 0; requestAnimationFrame(() => setTimeout(() => { seen[what] = performance.now(); })); } };
        const button = (sel: string, text?: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled && (!text || b.textContent === text));
        const pressed = new Set<string>();
        const press = (b: HTMLButtonElement | undefined, name: string) => { if (b && !pressed.has(name)) { pressed.add(name); setTimeout(() => b.click(), 100); } };
        new MutationObserver(() => {
          if (document.querySelector('.intro-title')) mark('title');
          if (seen['title']) press(button('.intro-play'), 'play');
          press(button('.intro-meet button', 'Deal me in'), 'deal');
          if (document.querySelector('.table.game')) mark('table');
          if (button('.prompt button.bid')) mark('bid');
        }).observe(document, { childList: true, subtree: true, attributes: true });
      });
      await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'commit' });
      const at = async (what: string) => { await page.waitForFunction((w) => (window as unknown as { seen: Record<string, number> }).seen[w]! > 0, what, { polling: 50, timeout: 90_000 }); return bytes; };
      const kbTitle = await at('title');
      const kbTable = await at('table');
      await at('bid');
      const seen = await page.evaluate(() => (window as unknown as { seen: Record<string, number> }).seen);
      const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0);
      rows.push({ 'title (ms)': seen['title']!, 'first paint': paint, 'table (ms)': seen['table']!, 'first bid (ms)': seen['bid']!, 'kB title': kbTitle / 1000, 'kB table': kbTable / 1000 });
      if (i === 0 && process.env['FILES']) console.log(files.join('\n'));
      await ctx.close();
    }
    console.log(name, Object.fromEntries(Object.keys(rows[0]!).map((k) => [k, Math.round(median(rows.map((r) => r[k]!)))])), 'title:', rows.map((r) => Math.round(r['title (ms)']!)).join(' '));
  }
} finally {
  await browser.close();
  await server.stop();
}
