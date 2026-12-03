import { expect } from '@playwright/test';
import {
  test, press, savedPractice, startGuide, rollGuide, move, next, title,
  reach, selectPiece, resumeRandomPractice, type Intermediate,
} from './guide-fixture';

test('all six lessons use actual pieces and gold destinations, then return to random practice', async ({ page }) => {
  await startGuide(page);
  const saved = await savedPractice(page);
  expect(saved).not.toBeNull();
  await expect(page.getByTestId('text-guide-progress')).toHaveText('Learn to play · 1 / 6');
  const opponentBase = await page.getByTestId('token-1-0').evaluate(el => getComputedStyle(el).transform);
  await rollGuide(page);
  await move(page, 1, 'Use the other die');
  await expect(page.getByTestId('die-0')).toHaveAttribute('data-used', 'true');
  await expect(page.getByTestId('die-1')).toHaveAttribute('data-used', 'false');
  await expect(page.getByTestId('text-guide-progress')).toContainText('2 / 6');
  await move(page, 4, 'Both dice used');
  await expect(page.getByTestId('die-1')).toHaveAttribute('data-used', 'true');
  await expect(page.getByTestId('button-roll')).toHaveCount(0);
  await expect(page.getByTestId('text-turn-hint')).toHaveText('Use the guide buttons above to continue.');
  await next(page, 'Capture a single opponent');
  await expect(page.getByTestId('text-guide-progress')).toContainText('3 / 6');
  await expect(page.getByTestId('token-1-0')).not.toHaveCSS('transform', opponentBase);
  await move(page, 11, 'Captured!');
  await expect(page.getByTestId('token-1-0')).toHaveCSS('transform', opponentBase);
  await next(page, 'Two pieces make a block');
  await expect(page.getByTestId('text-guide-progress')).toContainText('4 / 6');
  await move(page, 11, 'Your block is protecting this square');
  await next(page, 'Follow your arrow toward Heaven');
  await expect(page.getByTestId('text-guide-progress')).toContainText('5 / 6');
  await move(page, 53, 'Straight through the arrow');
  await next(page, 'Bring a piece home');
  await expect(page.getByTestId('text-guide-progress')).toContainText('6 / 6');
  await move(page, 57, 'Ready to play');
  await expect(page.getByTestId('button-guide-next')).toHaveCount(0);
  expect(await savedPractice(page), 'no lesson may overwrite ordinary practice').toBe(saved);
  await press(page, page.getByTestId('button-skip-guide'));
  await resumeRandomPractice(page);
});

for (const stage of ['second', 'capture', 'home'] as Intermediate[]) {
  test(`restart and skip at ${stage} clear selection and retain the ordinary save`, async ({ page }) => {
    await startGuide(page);
    const saved = await savedPractice(page);
    await reach(page, stage);
    await selectPiece(page);
    await press(page, page.getByTestId('button-clear-piece'));
    await expect(page.locator('[data-testid^="destination-"]')).toHaveCount(0);
    await selectPiece(page);
    await press(page, page.getByTestId('button-restart-guide'));
    await title(page, 'Roll a six to leave base');
    await expect(page.getByTestId('die-0')).toHaveCount(0);
    await expect(page.getByTestId('button-clear-piece')).toHaveCount(0);
    await expect(page.locator('[data-testid^="destination-"]')).toHaveCount(0);
    expect(await savedPractice(page)).toBe(saved);
    await reach(page, stage);
    await selectPiece(page);
    await press(page, page.getByTestId('button-skip-guide'));
    expect(await savedPractice(page)).toBe(saved);
    await resumeRandomPractice(page);
  });
}

test('board sizes require confirmation, stay locked during lessons, and restore the original size', async ({ page }) => {
  const size = (n: number) => page.getByTestId(`button-demo-size-${n}`);
  page.once('dialog', dialog => dialog.dismiss());
  await press(page, size(6));
  await expect(size(4)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('token-5-0')).toHaveCount(0);
  page.on('dialog', dialog => dialog.accept());
  for (const count of [2, 3, 4, 5, 6]) {
    await press(page, size(count));
    await expect(size(count)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid^="token-"]')).toHaveCount(count * 4);
    await expect(page.getByTestId('text-board-label')).toContainText(
      count <= 4 ? 'Traditional board' : `Expanded ${count}-sector board`);
    const saved = JSON.parse((await savedPractice(page))!);
    expect(saved.state.players).toHaveLength(count);
    expect(saved.state.players.every((p: { pieces: number[] }) => p.pieces.every(n => n === -1))).toBe(true);
  }
  await startGuide(page);
  const saved = await savedPractice(page);
  await rollGuide(page);
  for (const count of [2, 3, 4, 5, 6]) await expect(size(count)).toBeDisabled();
  await expect(size(4)).toHaveAttribute('aria-pressed', 'true');
  await move(page, 1, 'Use the other die');
  await press(page, page.getByTestId('button-skip-guide'));
  await expect(size(6)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid^="token-"]')).toHaveCount(24);
  expect(await savedPractice(page)).toBe(saved);
  await resumeRandomPractice(page);
});

test('an existing save with unused dice survives lessons, restart, return, and reload', async ({ page }) => {
  await page.evaluate(() => { window.guideTestEntropy = { values: [5, 1], calls: 0 }; });
  await press(page, page.getByTestId('button-roll'));
  await expect(page.getByTestId('die-0')).toHaveAttribute('data-value', '6');
  await press(page, page.getByTestId('button-pause'));
  await startGuide(page);
  const saved = await savedPractice(page);
  await reach(page, 'home');
  await press(page, page.getByTestId('button-restart-guide'));
  await rollGuide(page);
  expect(await savedPractice(page)).toBe(saved);
  await press(page, page.getByTestId('button-skip-guide'));
  await expect(page.getByTestId('button-resume')).toBeVisible();
  await expect(page.getByTestId('die-0')).toHaveAttribute('data-value', '6');
  await expect(page.getByTestId('die-1')).toHaveAttribute('data-value', '2');
  await expect(page.getByTestId('die-0')).toHaveAttribute('data-used', 'false');
  expect(await savedPractice(page)).toBe(saved);
  await page.reload();
  await press(page, page.getByTestId('button-continue-practice'));
  await expect(page.getByTestId('panel-practice-guide')).toHaveCount(0);
  await expect(page.getByTestId('button-resume')).toBeVisible();
  await expect(page.getByTestId('die-1')).toHaveAttribute('data-value', '2');
  expect(await savedPractice(page)).toBe(saved);
});
