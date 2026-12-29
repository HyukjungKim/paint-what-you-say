import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 300_000,
  expect: { timeout: 10_000 },
  workers: 4,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:8787', viewport: { width: 390, height: 780 }, hasTouch: true, locale: 'ko-KR' },
  webServer: { command: 'npx wrangler dev --port 8787', url: 'http://localhost:8787', reuseExistingServer: true, timeout: 60_000 },
});
