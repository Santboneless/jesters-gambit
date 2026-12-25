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
  use: { trace: 'retain-on-failure' },
  // The engines of Chrome and Edge, of Firefox and of Safari (D-113). `npm run test:e2e` takes only the first; on
  // GitHub all three run after a merge into `main`, and on the way there only the tests with the tag @quick, in the first (D-155).
  // Tests run silently: the browser is muted where it can be (WebKit has no such switch), and the game's own sound
  // setting is off, see game.spec.ts.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--mute-audio'] } } },
    // Without a screen Firefox says that there is no mouse at all; 6 is one that points exactly and can hover, as on a laptop.
    { name: 'firefox', use: { ...devices['Desktop Firefox'], launchOptions: { firefoxUserPrefs: {
      'media.volume_scale': '0.0', 'ui.primaryPointerCapabilities': 6, 'ui.allPointerCapabilities': 6 } } } },
    // Not the two pixels per point of a Mac: without a graphics card that is 20 pictures a second instead of 55, and too
    // slow for tests that click while the game moves on.
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 } },
  ],
});
