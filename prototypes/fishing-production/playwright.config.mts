import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  testDir: '.',
  testMatch: 'production.spec.ts',
  timeout: 25_000,
  workers: 1,
  outputDir: '../../test-results/m3gb',
  use: { baseURL: 'http://127.0.0.1:4401' },
  webServer: {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    command: 'npm exec -- vite --config prototypes/fishing-production/vite.config.mts',
    url: 'http://127.0.0.1:4401/prototypes/fishing-production/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1100, height: 820 } } },
    { name: 'mobile-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true } },
  ],
});
