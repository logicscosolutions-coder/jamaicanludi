import { expect, test } from '@playwright/test';
import { palette, roomFixture } from './room-fixture';

test('labels on the men can be numbers, letters or none', async ({ page }) => {
  const fixture = await roomFixture(page, 2);
  await fixture.open();
  await page.getByTestId('button-start').click();
  const label = page.getByTestId('token-0-1').locator('.jm-piece-label');
  await expect(label).toHaveText('2');
  await page.getByTestId('radio-piece-labels-letters').check({ force: true });
  await expect(label).toHaveText('B');
  await page.reload();
  await expect(label).toHaveText('B');
  await page.getByTestId('radio-piece-labels-none').check({ force: true });
  await expect(label).toHaveText('');
  await expect(page.locator('[data-player-symbol]')).toHaveCount(0);
});

for (const count of [5, 6, 10]) {
  test(`older ${count}-player rooms are blocked without deleting their stored data`, async ({ page }) => {
    const fixture = await roomFixture(page, 4);
    while (fixture.game.players.length < count) {
      const seat = fixture.game.players.length;
      fixture.game.players.push({
        ...fixture.game.players[1], id: `legacy-${seat}`, name: `Legacy ${seat}`,
        cornerName: `Legacy corner ${seat}`, color: palette[seat][0], pieces: [-1, -1, -1, -1],
      });
      fixture.game.members[`legacy-${seat}`] = `legacy-guest-${seat}`;
    }
    fixture.game.capacity = count;
    fixture.game.trackLength = count * 13;
    const before = structuredClone(fixture.game);
    await fixture.open();
    await expect(page.getByTestId('state-room-over-limit')).toContainText('no longer playable');
    await expect(page.getByTestId('state-room-over-limit')).toContainText('have not been deleted');
    await expect(page.getByTestId('board-svg')).toHaveCount(0);
    expect(fixture.game).toEqual(before);
    expect(fixture.actions).toEqual([]);
  });
}

test('Save & return explains account records without blocking guest return', async ({ page }) => {
  const fixture = await roomFixture(page, 2);
  fixture.setRecordingStatus('signed_out');
  await fixture.open();
  await page.getByTestId('button-save-room').click();
  const note = page.getByTestId('text-save-return-recording-note');
  await expect(note).toContainText('Sign-in is only needed for account records');
  await expect(note).toContainText('guest return stays available on this browser');
  await page.getByTestId('button-return-keep-seat').click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  expect(fixture.actions).toEqual([]);
});
