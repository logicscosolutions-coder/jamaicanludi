import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/rendered',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60000,
  reporter: 'list',
  outputDir: '../../generated-artifacts/loodie-browser',
  use: {
    baseURL: process.env.LUDI_TEST_BASE_URL ?? 'http://localhost:80',
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : undefined,
  },
});
