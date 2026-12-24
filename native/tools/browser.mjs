// The web app in a browser, for the scripts that take something over from it (bake.mjs, sounds.mjs): they open its own
// modules and let them paint and play. Needs Chromium: npx playwright install chromium
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT ?? '@playwright/test').then((m) => m.default ?? m);

/** `fn` runs in a page of the web app; its dice are fixed, so that the same art gives the same file. */
export async function inWebApp(fn, arg, port = Number(process.env.PORT ?? 5198)) {
  const web = fileURLToPath(new URL('../../apps/web/', import.meta.url));
  // Vite itself and no npx or shell around it: that works on Windows too, and there is only one process to stop.
  const vite = fileURLToPath(new URL('../../node_modules/vite/bin/vite.js', import.meta.url));
  const server = spawn(process.execPath, [vite, '--port', String(port), '--host', '127.0.0.1', '--strictPort'], { cwd: web, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  try {
    for (let i = 0; ; i++) {
      if (await fetch(url).then((r) => r.ok, () => false)) break;
      if (i > 60 || server.exitCode !== null) throw new Error(`the web app did not start; is port ${port} taken? Another one: PORT=5199`);
      await new Promise((r) => setTimeout(r, 500));
    }
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      page.on('pageerror', (e) => { throw e; });
      await page.goto(url);
      await page.evaluate(() => {
        let a = 20261224;
        Math.random = () => {
          a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      });
      return await page.evaluate(fn, arg);
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }
}
