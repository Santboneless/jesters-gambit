// The whole program, once through: `npm test` in this folder, or `node test/smoke.mjs path/to/the/packed/program`.
// It starts it with an empty data folder, plays, closes it, starts it again, and opens a table that a browser page joins.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { startServer } from '../../apps/server/src/server.ts';

const packed = process.argv[2];
const here = fileURLToPath(new URL('..', import.meta.url));
const home = mkdtempSync(join(tmpdir(), 'jesters-gambit-'));
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const step = (m) => console.log(`- ${m}`);

/** Containers and build machines have no sandbox for programs; a player's computer has. */
const args = process.platform === 'linux' ? ['--no-sandbox'] : [];
/** Straight to the tables in this network, not through a proxy of the build machine. */
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k)));
async function start() {
  const app = await electron.launch({
    ...(packed ? { executablePath: packed, args } : { args: [...args, here] }),
    env: { ...env, JG_HOME: home },
  });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.setDefaultTimeout(20_000);
  return { app, page };
}
const problems = [];
const save = () => JSON.parse(readFileSync(join(home, 'save.json'), 'utf8')).entries;
const shot = (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });

let { app, page } = await start();
try {
  step('the title page, from the program\'s own files');
  await page.getByRole('heading', { name: /Jester's Gambit/i }).first().waitFor();
  assert.equal(await page.evaluate(() => location.origin), 'jg://game');
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.ok(await page.evaluate(() => document.fonts.load('16px "Pixelify Sans"').then((f) => f.length > 0)));
  await page.waitForTimeout(1500);
  await shot(page, '1-title');

  step('nothing from the internet');
  assert.equal(await page.evaluate(() => fetch('https://example.com').then(() => 'loaded', () => 'refused')), 'refused');
  problems.length = 0; // that refusal is reported as an error

  step('the program ends and starts again: the save is still there');
  await page.evaluate(() => window.jgDesktop.save('jg-met-jester', '1'));
  await page.evaluate(() => window.jgDesktop.save('wizard.name', 'Ana'));
  await app.close();
  assert.equal(save()['wizard.name'], 'Ana');
  ({ app, page } = await start());
  assert.equal(await page.evaluate(() => window.jgDesktop.saved['wizard.name']), 'Ana');

  step('a solo game');
  const enter = () => page.getByRole('button', { name: 'Play', exact: true }).click();
  await enter();
  await page.getByRole('button', { name: /^Free play/ }).waitFor();
  await page.waitForTimeout(600);
  await shot(page, '2-home');
  await page.getByRole('button', { name: /^Free play/ }).click();
  await page.getByRole('button', { name: 'Set up a game' }).click();
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await page.getByRole('region', { name: 'Your hand' }).waitFor();
  await page.waitForTimeout(2500);
  await shot(page, '3-table');

  step('full screen with F, where Esc opens the Menu; Q twice leaves');
  const full = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
  const until = async (what) => { for (let i = 0; i < 50 && (await full()) !== what; i++) await page.waitForTimeout(100); return full(); };
  await page.keyboard.press('f');
  assert.equal(await until(true), true);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave full screen' }).waitFor();
  await page.keyboard.press('f');
  assert.equal(await until(false), false);
  await page.keyboard.press('q');
  await page.keyboard.press('q');

  step('a table on this computer; a friend joins with the link');
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await shot(page, '4-multiplayer');
  await page.getByRole('button', { name: 'Open a table' }).click();
  await page.getByRole('button', { name: 'Copy invite link' }).waitFor(); // the page before has a field of the same name, still empty
  const link = await page.getByLabel('Invite link').inputValue();
  assert.match(link, /^http:\/\/[\d.]+:\d+\/\?room=[A-Z0-9]{4}$/);
  await shot(page, '5-lobby');
  const { origin, links } = await page.evaluate(() => window.jgDesktop.openTable());
  const code = link.slice(-4);
  await page.getByRole('button', { name: 'Copy invite link' }).click();
  await page.getByRole('button', { name: 'Copied!' }).waitFor();
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), link);
  const friend = new WebSocket(`${(links[0] ?? origin).replace('http', 'ws')}/ws`);
  await new Promise((ok, no) => { friend.onopen = ok; friend.onerror = () => no(new Error('the table did not answer')); });
  friend.send(JSON.stringify({ t: 'join', code, name: 'Ben' }));
  await page.getByText('Ben').first().waitFor();
  assert.ok((await (await fetch(`${links[0] ?? origin}/`)).text()).includes('<div id="root"'));
  await shot(page, '6-friend');

  step('the program ends in the middle of it; the table is still there next time');
  await app.close();
  ({ app, page } = await start());
  await enter();
  await page.getByRole('button', { name: 'Back to your table' }).click();
  await page.getByText('Ben').first().waitFor();
  assert.equal(JSON.parse(save()['wizard.session']).code, code);

  step('back out, and to a friend\'s table with the link he sent');
  await page.getByRole('button', { name: 'Leave' }).first().click();
  const his = await startServer({ port: 0, host: '0.0.0.0', webDist: join(here, 'web'), roomsFile: join(home, 'his', 'rooms.json'), metricsFile: null });
  const address = `${new URL(links[0] ?? origin).hostname}:${his.port}`;
  const cleo = new WebSocket(`ws://${address}/ws`);
  await new Promise((ok) => { cleo.onopen = ok; });
  const room = new Promise((ok) => { cleo.onmessage = (m) => { const d = JSON.parse(m.data); if (d.t === 'joined') ok(d.code); }; });
  cleo.send(JSON.stringify({ t: 'create', name: 'Cleo' }));
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByLabel('Invite link').fill(`http://${address}/?room=${await room}`);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByText('Cleo').first().waitFor();
  await shot(page, '7-his-table');
  cleo.close();
  await his.close();

  assert.deepEqual(problems, []);
  assert.ok(existsSync(join(home, 'window.json')));
  await app.close();
  console.log('All good.');
} catch (e) {
  await shot(page, 'failed')?.catch(() => {});
  console.error(problems.join('\n'));
  if (existsSync(join(home, 'game.log'))) console.error(readFileSync(join(home, 'game.log'), 'utf8'));
  await app.close().catch(() => {});
  throw e;
}
