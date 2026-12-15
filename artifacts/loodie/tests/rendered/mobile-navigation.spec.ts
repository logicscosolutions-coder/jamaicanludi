import { expect, test } from '@playwright/test';

test('phone navigation opens without horizontal overflow and closes after navigation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/draft');

  const toggle = page.getByTestId('button-mobile-navigation');
  await expect(toggle).toBeVisible();
  await toggle.click();

  const menu = page.locator('#jm-mobile-menu');
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('mobile-link-nav-draft')).toContainText('Switch to Ludi');
  await expect(page.getByTestId('mobile-link-leaderboard')).toContainText('Draughts leaderboard');
  await expect(menu.getByTestId('mobile-link-sign-in')).toBeVisible();

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      header: document.querySelector('header')?.getBoundingClientRect().right ?? 0,
      menu: document.querySelector('#jm-mobile-menu')?.getBoundingClientRect().width ?? 0,
    }));
    expect(widths.page, `page width at ${width}px`).toBeLessThanOrEqual(widths.viewport);
    expect(widths.header, `header right edge at ${width}px`).toBeLessThanOrEqual(widths.viewport);
    expect(widths.menu, `menu width at ${width}px`).toBeLessThanOrEqual(widths.viewport);
  }

  await page.getByTestId('mobile-link-rules').click();
  await expect(page).toHaveURL(/\/rules$/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
