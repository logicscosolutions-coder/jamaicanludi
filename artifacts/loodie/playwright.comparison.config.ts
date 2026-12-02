import { defineConfig } from '@playwright/test';

const web = process.env.LUDI_TEST_BASE_URL ?? (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : undefined);
const mobile = process.env.LUDI_MOBILE_TEST_BASE_URL ?? (process.env.REPLIT_EXPO_DEV_DOMAIN ? `https://${process.env.REPLIT_EXPO_DEV_DOMAIN}` : undefined);
if (!web || !mobile) throw new Error('Set LUDI_TEST_BASE_URL and LUDI_MOBILE_TEST_BASE_URL to running development apps.');

export default defineConfig({
  testDir: './tests/comparison',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: 'list',
  outputDir: '../../generated-artifacts/comparison-ui',
  // Auth tickets and bearer headers must not enter saved traces or videos.
  use: {
    trace: 'off', video: 'off', screenshot: 'only-on-failure',
    viewport: { width: 400, height: 720 },
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : undefined,
  },
  projects: [
    { name: 'comparison-web', use: { baseURL: web } },
    { name: 'comparison-mobile', use: { baseURL: mobile } },
  ],
});
