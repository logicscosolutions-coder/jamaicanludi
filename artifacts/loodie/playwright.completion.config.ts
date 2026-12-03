import { defineConfig } from '@playwright/test';

// A test-only Vite server loads the real modules without React, accounts,
// gameplay timers, production analytics, or any database/API connection.
export default defineConfig({
  testDir: './tests/completion',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 30000,
  reporter: 'list',
  outputDir: '../../generated-artifacts/completion-browser',
  webServer: {
    command: 'pnpm exec vite --config tests/completion/vite.config.ts',
    url: 'http://127.0.0.1:5199/tests/completion/harness.html',
    reuseExistingServer: false,
    timeout: 30000,
  },
  use: {
    baseURL: 'http://127.0.0.1:5199',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : undefined,
  },
});
