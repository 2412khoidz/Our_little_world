import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const url = 'http://127.0.0.1:4397';
const evidence = process.env.OLW_M3G_EVIDENCE;

export default defineConfig({
  testDir: '.',
  testMatch: 'preview.spec.ts',
  timeout: 35_000,
  workers: 1,
  reporter: 'list',
  outputDir: evidence || '../../test-results/m3g',
  use: { baseURL: url, video: evidence ? 'on' : 'off' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1100, height: 820 } } },
    { name: 'iphone-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true } },
  ],
  webServer: {
    command: 'npm exec -- vite --config prototypes/fishing/vite.config.mts --port 4397 --strictPort',
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: url + '/prototypes/fishing/',
    reuseExistingServer: !process.env.CI,
  },
});
