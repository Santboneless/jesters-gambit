// Browser tests (Q02). Each test starts its own game server (see server.ts), so a test can also
// stop and restart it. The web app must be built first: `npm run test:e2e` does both.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // Every test has its own server (port by worker), rooms file and browser profile, so they can run side by side.
  fullyParallel: true,
  workers: Number(process.env.E2E_WORKERS ?? 2),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  outputDir: '../test-results',
  // Tests run silently: the browser is muted (and the game's own sound setting is off, see game.spec.ts).
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure', launchOptions: { args: ['--mute-audio'] } },
});
