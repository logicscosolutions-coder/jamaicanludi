import { expect, test, type Locator, type Page } from '@playwright/test';
import { roomFixture } from './room-fixture';

test.use({ hasTouch: true });

async function playingRoom(page: Page) {
  const fixture = await roomFixture(page, 2);
  const game = fixture.game;
  game.status = 'playing';
  game.turnIndex = 0;
  game.dice = [1, 2];
  game.remainingDice = [0, 1];
  // Only this intercepted, in-memory guest table is changed. Both dice orders
  // are legal, including exact entry into Heaven for piece 1.
  game.players[0].pieces = [game.trackLength + 2, 10, 20, 30];
  game.players[0].homeUnlocked = true;
  await fixture.open();
  await expect(page.getByTestId('board-svg')).toBeVisible();
  return fixture;
}

async function tapPoint(button: Locator) {
  return button.evaluate(el => {
    const r = el.getBoundingClientRect();
    const points = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + r.width / 2, r.top + 6],
      [r.left + r.width / 2, r.bottom - 6],
      [r.left + 6, r.top + r.height / 2],
      [r.right - 6, r.top + r.height / 2],
    ];
    // Unlike locator.click(), this cannot auto-scroll away from an overlap.
    for (const [x, y] of points) {
      if (!el.contains(document.elementFromPoint(x, y))) {
        throw new Error(`Move button obscured at ${x},${y}: ${document.elementFromPoint(x, y)?.outerHTML}`);
      }
    }
    return { x: points[0][0], y: points[0][1] };
  });
}

for (const width of [360, 390]) {
  test.describe(`${width}px phone move controls`, () => {
    test.use({ viewport: { width, height: 844 } });

    for (const selected of [false, true]) {
      for (const piece of selected ? [0] : [0, 1, 2, 3]) {
        for (const dice of [[0], [1], [0, 1], [1, 0]]) {
          test(`${selected ? 'Step 3' : 'all moves'} piece ${piece + 1}, dice ${dice.join('-')}`, async ({ page }) => {
            const fixture = await playingRoom(page);
            if (selected) {
              await page.getByTestId('token-0-0').tap();
              await expect(page.getByTestId('text-turn-hint')).toContainText('Step 3');
            }
            const controls = page.getByTestId('panel-dice');
            await controls.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 8));
            await expect.poll(() => controls.evaluate(el => el.getBoundingClientRect().top)).toBeCloseTo(8, 0);

            const list = page.getByTestId('panel-move-list');
            const button = page.getByTestId(`button-move-${piece}-${dice.join('-')}`);
            await expect(button).toBeHidden();
            await list.locator('summary').tap();
            await expect(list.locator('button[data-testid^="button-move-"]')).toHaveCount(selected ? 4 : 16);
            await list.locator('summary').tap();
            await expect(button).toBeHidden();
            await list.locator('summary').tap();
            await button.scrollIntoViewIfNeeded();
            // Exercise the nested list scroll as well as a page scroll. Keep the
            // target near the old reported collision with the sticky guidance.
            await button.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 85));
            await expect(button).toBeEnabled();
            const point = await tapPoint(button);
            const destination = fixture.game.players[0].pieces[piece] + dice.reduce((sum, i) => sum + fixture.game.dice[i], 0);
            if (destination === fixture.game.trackLength + 5) await expect(button).toContainText('heaven');
            fixture.holdNext();
            await page.touchscreen.tap(point.x, point.y);
            await expect.poll(() => fixture.actions.length).toBe(1);
            await expect(button).toBeDisabled();
            await page.touchscreen.tap(point.x, point.y);
            fixture.release();
            await expect.poll(() => fixture.game.players[0].pieces[piece]).toBe(destination);
            await expect(page.getByTestId('panel-dice').getByTestId('die-0')).toBeVisible();
            expect(fixture.actions).toEqual([{ type: 'move', piece, dice }]);
            await expect(page.getByRole('heading', { name: 'Players', exact: true })).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          });
        }
      }
    }

    test('direct gold Heaven destination still commits one move with list collapsed', async ({ page }) => {
      const fixture = await playingRoom(page);
      // A single remaining die avoids the intentional dice-order chooser.
      fixture.game.dice = [3, 2];
      fixture.game.remainingDice = [0];
      await page.reload();
      await page.getByTestId('token-0-0').tap();
      const target = page.getByRole('button', { name: /Move piece 1 to heaven/ });
      await target.tap();
      await expect.poll(() => fixture.game.players[0].pieces[0]).toBe(fixture.game.trackLength + 5);
      expect(fixture.actions).toEqual([{ type: 'move', piece: 0, dice: [0] }]);
    });

    test('last piece reaches Heaven once from the expanded list after scrolling', async ({ page }) => {
      const fixture = await playingRoom(page);
      const heaven = fixture.game.trackLength + 5;
      fixture.game.players[0].pieces = [heaven - 1, heaven, heaven, heaven];
      await page.reload();
      await page.getByTestId('token-0-0').tap();
      await expect(page.getByTestId('text-turn-hint')).toContainText('Step 3');
      await page.getByTestId('panel-move-list').locator('summary').tap();
      const button = page.getByTestId('button-move-0-0');
      await expect(button).toContainText('heaven');
      await button.scrollIntoViewIfNeeded();
      await button.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 85));
      const point = await tapPoint(button);
      fixture.holdNext();
      await page.touchscreen.tap(point.x, point.y);
      await expect(button).toBeDisabled();
      await page.touchscreen.tap(point.x, point.y);
      fixture.release();
      await expect(page.getByTestId('panel-table-results')).toBeVisible();
      expect(fixture.game.status).toBe('finished');
      expect(fixture.game.players[0].pieces).toEqual([heaven, heaven, heaven, heaven]);
      expect(fixture.game.finishOrder?.[0]).toBe(fixture.game.hostId);
      expect(fixture.actions).toEqual([{ type: 'move', piece: 0, dice: [0] }]);
    });
  });
}
