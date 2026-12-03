import { defineConfig } from '@playwright/test';

const web = process.env.LUDI_TEST_BASE_URL ?? (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : undefined);
const mobile = process.env.LUDI_MOBILE_TEST_BASE_URL ?? (process.env.REPLIT_EXPO_DEV_DOMAIN ? `https://${process.env.REPLIT_EXPO_DEV_DOMAIN}` : undefined);
if (!web || !mobile) throw new Error('Milestone UI tests need running web and Expo URLs.');

export default defineConfig({
  testDir: './tests/milestones',
  workers: 1, fullyParallel: false, retries: 0,
  timeout: 240000, expect: { timeout: 20000 },
  reporter: 'list',
  outputDir: '../../generated-artifacts/milestone-ui',
  use: {
    actionTimeout: 20000, navigationTimeout: 30000,
    // Never persist Clerk tickets, bearer tokens or session cookies in traces.
    trace: 'off', video: 'off', screenshot: 'only-on-failure',
    viewport: { width: 400, height: 800 },
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : undefined,
  },
  projects: [
    { name: 'web-to-mobile', use: { baseURL: web }, metadata: { web, mobile, writerMobile: false } },
    { name: 'mobile-to-web', use: { baseURL: mobile }, metadata: { web, mobile, writerMobile: true } },
  ],
});
