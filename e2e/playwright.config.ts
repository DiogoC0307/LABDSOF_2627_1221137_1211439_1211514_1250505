import { defineConfig, devices } from '@playwright/test';

/**
 * The end-to-end test of the principal journey (SCRUM-100), in a browser against the Docker Compose stack: `web` on
 * port 8000 in front of `escala-api`, with `elegibilidade-worker` evaluating for real. Synthetic data only.
 *
 * - Lisbon time, whatever the machine's zone: "Next week", Saturday and a night shift that crosses midnight must not
 *   change with the zone of the CI runner (UTC).
 * - An English locale, as the app follows the language of the browser (SCRUM-199).
 * - The service worker is blocked, so the PWA's cache never serves the app of an earlier stack.
 * - No retries: a test that passes only on the second try is a problem to fix, not to hide. The trace and a screenshot
 *   are kept when a test fails, in the report that CI uploads as an artifact.
 */
export default defineConfig({
  testDir: './tests',
  // Two files at a time, the tests of a file in their order (SCRUM-224): what a file may write is in the README
  fullyParallel: false,
  workers: 2,
  retries: 0,
  forbidOnly: !!process.env['CI'],
  // Stops a run that hangs. The target is still under 5 minutes; it takes 3 and a half to 4 and a half (SCRUM-100)
  globalTimeout: 8 * 60_000,
  timeout: 2 * 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8000',
    timezoneId: 'Europe/Lisbon',
    locale: 'en-GB',
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
});
