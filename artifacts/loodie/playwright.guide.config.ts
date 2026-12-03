import { defineConfig } from '@playwright/test';
import rendered from './playwright.config';

export default defineConfig(rendered, {
  testDir: './tests/guide',
  outputDir: '../../generated-artifacts/loodie-guide',
  timeout: 60000,
  use: { hasTouch: true },
  projects: [
    { name: 'small-phone', use: { viewport: { width: 320, height: 568 }, isMobile: true } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false } },
  ],
});
