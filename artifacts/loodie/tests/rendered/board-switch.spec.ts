import { expect, test } from '@playwright/test';

test('header switch flips from Draughts back to Ludi on every Draughts page', async ({ page }) => {
  const switcher = page.getByTestId('link-nav-draft');

  await page.goto('/');
  await expect(switcher).toHaveAttribute('href', '/draft');
  await expect(switcher).toHaveAccessibleName('Flip board to Jamaican Draughts');
  await expect(switcher).toHaveText('Draughts');
  await switcher.click();
  await expect(page).toHaveURL(/\/draft$/);
  await expect(page.getByTestId('draft-hub-board-preview')).toBeVisible();
  await expect(page.getByTestId('draft-board-preview')).toBeVisible();
  await expect(page.getByTestId('link-leaderboard')).toHaveAttribute('href', '/draft/leaderboard');
  await expect(page.getByTestId('link-draft-leaderboard')).toHaveCount(0);
  await expect(page.getByTestId('link-draft-accomplishments')).toHaveCount(0);

  await expect(switcher).toHaveAttribute('href', '/');
  await expect(switcher).toHaveAccessibleName('Flip board back to Jamaican Ludi');
  await expect(switcher).toHaveText('Ludi');
  await switcher.click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/draft/solo');
  await expect(switcher).toHaveAttribute('href', '/');
  await expect(switcher).toHaveAccessibleName('Flip board back to Jamaican Ludi');
  await switcher.click();
  await expect(page).toHaveURL(/\/$/);
});
