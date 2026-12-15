import { expect, test, type Page } from '@playwright/test';
import { palette, rgb, roomFixture, type Fixture } from './room-fixture';

// Independent expectations; do not import the implementation's symbol mapping.
const names = ['Star', 'Circle', 'Triangle', 'Diamond', 'Cross', 'Square', 'Heart', 'Moon', 'Bars', 'Hexagon'];

async function expectIdentifiers(page: Page, fixture: Fixture) {
  const count = fixture.game.players.length;
  for (const [seat, player] of fixture.game.players.entries()) {
    const name = names[palette.findIndex(([color]) => color === player.color)];
    const sector = count === 2 ? seat * 2 : count === 3 ? [0, 1, 2][seat] : seat;
    for (const surface of ['corner', 'birth', 'Heaven', ...Array.from({ length: 5 }, (_, i) => `lane-${i}`), ...Array.from({ length: 4 }, (_, i) => `piece-${i}`)]) {
      const marker = page.getByTestId(`symbol-${surface}-${seat}`);
      const surfaceName = surface === 'birth' ? 'birth square'
        : surface.startsWith('lane-') ? `home lane square ${Number(surface.slice(5)) + 1}`
        : surface.startsWith('piece-') ? `piece ${Number(surface.slice(6)) + 1}` : surface;
      await expect(marker).toHaveAttribute('data-player-symbol', name);
      await expect(marker).toHaveAttribute('data-owner-id', player.id);
      await expect(marker).toHaveAccessibleName(`${player.name}'s ${surfaceName}, ${name} symbol`);
    }
    // The owner colours and piece numbers remain intact with overlays enabled.
    for (const surface of [`corner-surface-${sector}`, `birth-surface-${sector}`, `heaven-triangle-${sector}`, ...Array.from({ length: 5 }, (_, i) => `home-lane-${sector}-${i}`)])
      await expect(page.getByTestId(surface)).toHaveCSS('fill', rgb(player.color));
    for (let piece = 0; piece < 4; piece++) {
      const token = page.getByTestId(`token-${seat}-${piece}`);
      await expect(token.locator('.jm-piece')).toHaveCSS('fill', rgb(player.color));
      await expect(token.locator('.jm-piece-label')).toHaveText(String(piece + 1));
      await expect(token).toHaveAttribute('aria-label', new RegExp(`${name} symbol, piece ${piece + 1}`));
    }
  }
}

for (const count of [2, 3, 4]) {
  test(`${count} players: optional symbols match every owner surface on a phone`, async ({ page }, testInfo) => {
    const fixture = await roomFixture(page, count);
    await fixture.open();
    const control = page.getByTestId('toggle-player-symbols');
    await expect(control).not.toBeChecked();
    await expect(page.locator('[data-player-symbol]')).toHaveCount(0);
    const geometry = () => page.getByTestId('board-svg').evaluate(svg =>
      Array.from(svg.querySelectorAll('.jm-base,.jm-track-cell,.jm-lane,[data-testid^="heaven-triangle"]'))
        .map(el => ['x', 'y', 'cx', 'cy', 'width', 'height', 'r', 'points', 'transform'].map(key => el.getAttribute(key))));
    const before = await geometry();
    await control.focus();
    await page.keyboard.press('Space');
    await expectIdentifiers(page, fixture);
    expect(await geometry()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    for (const [index, [, label]] of palette.slice(0, count > 4 ? 10 : 4).entries()) {
      const button = page.getByTestId(`button-color-${label.toLowerCase()}`);
      await expect(button).toHaveAccessibleName(new RegExp(`${label}, ${names[index]} symbol,`));
      await expect(button.locator('[data-player-symbol]')).toHaveAttribute('data-player-symbol', names[index]);
      const metrics = await button.evaluate(el => ({ fits: el.scrollWidth <= el.clientWidth, h: el.getBoundingClientRect().height }));
      expect(metrics.fits).toBe(true);
      expect(metrics.h).toBeGreaterThanOrEqual(44);
    }
    for (const player of fixture.game.players) {
      await expect(page.getByTestId(`row-player-${player.id}`).locator('[data-player-symbol]'))
        .toHaveAttribute('data-player-symbol', names[palette.findIndex(([c]) => c === player.color)]);
    }
    if (count === 4) {
      await page.getByTestId('board-svg').screenshot({ path: testInfo.outputPath('four-player-symbols.png') });
    }
    await page.reload();
    await expect(control).toBeChecked();
    await expectIdentifiers(page, fixture);
    await page.getByTestId('button-start').click();
    await expect(page.getByTestId('panel-corner-color')).toHaveCount(0);
    await expectIdentifiers(page, fixture);
    fixture.finish();
    await page.getByTestId('button-rematch').click();
    await expect(page.getByTestId('panel-corner-color')).toBeVisible();
    await expectIdentifiers(page, fixture);
    await control.uncheck();
    await expect(page.locator('[data-player-symbol]')).toHaveCount(0);
    expect(fixture.actions.map(a => a.type)).toEqual(['start', 'rematch']);
  });
}

test('local and remote colour changes carry their symbols, not their seat symbols', async ({ page }) => {
  const fixture = await roomFixture(page, 2, 4);
  await fixture.open();
  await page.getByTestId('toggle-player-symbols').check();
  for (const [color, label] of palette.filter(([color]) => color !== fixture.game.players[1].color)) {
    await page.getByTestId(`button-color-${label.toLowerCase()}`).click();
    await expect.poll(() => fixture.game.players[0].color).toBe(color);
    await expectIdentifiers(page, fixture);
  }
  fixture.remoteColor(1, '#34a8ab');
  await expect(page.getByTestId('symbol-corner-1')).toHaveAttribute('data-player-symbol', 'Moon');
  await expectIdentifiers(page, fixture);
});

test('symbols still work for this visit when storage refuses writes', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
  });
  const fixture = await roomFixture(page, 4);
  await fixture.open();
  await page.getByTestId('toggle-player-symbols').check();
  await expect(page.getByRole('status').filter({ hasText: 'could not save the setting' })).toBeVisible();
  await expectIdentifiers(page, fixture);
  await page.getByTestId('toggle-player-symbols').uncheck();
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

test('legacy blue and named gold aliases use the same symbols as their canonical colours', async ({ page }) => {
  const fixture = await roomFixture(page, 2);
  fixture.game.players[0].color = '#3480ce';
  fixture.game.players[1].color = 'yellow';
  await fixture.open();
  await page.getByTestId('toggle-player-symbols').check();
  await expect(page.getByTestId('symbol-corner-0')).toHaveAttribute('data-player-symbol', 'Diamond');
  await expect(page.getByTestId('symbol-birth-0')).toHaveAttribute('data-player-symbol', 'Diamond');
  await expect(page.getByTestId('symbol-piece-0-0')).toHaveAttribute('data-player-symbol', 'Diamond');
  await expect(page.getByTestId('symbol-corner-1')).toHaveAttribute('data-player-symbol', 'Triangle');
  await expect(page.getByTestId('button-color-black')).toHaveAccessibleName('Black, Diamond symbol, selected');
  await expect(page.getByTestId('corner-surface-0')).toHaveCSS('fill', rgb('#242622'));
});
