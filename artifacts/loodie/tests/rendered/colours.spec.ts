import { expect, test } from '@playwright/test';
import { expectOwnerSurfaces, palette, rgb, roomFixture } from './room-fixture';

for (const count of [2, 4, 6, 10]) {
  test(`${count} players: picker and every board surface follow ownership through start and rematch`, async ({ page }) => {
    const fixture = await roomFixture(page, count);
    await fixture.open();
    const picker = page.getByTestId('panel-corner-color');
    await expect(picker).toBeVisible();
    await expect(picker.getByRole('button')).toHaveCount(count > 4 ? 10 : 4);
    for (const [color, label] of palette.slice(0, count > 4 ? 10 : 4)) {
      const button = picker.getByTestId(`button-color-${label.toLowerCase()}`);
      const owner = fixture.game.players.find(p => p.color === color);
      await expect(button.locator('[aria-hidden]')).toHaveCSS('background-color', rgb(color));
      await expect(button).toHaveAttribute('aria-pressed', String(owner?.id === fixture.game.hostId));
      if (owner) {
        await expect(button).toBeDisabled();
        await expect(button).toHaveAccessibleName(owner.id === fixture.game.hostId
          ? `${label}, selected` : `${label}, taken by ${owner.name}`);
        // Disabled controls must not accidentally send an action, even on forced clicks.
        await button.dispatchEvent('click');
      } else await expect(button).toBeEnabled();
    }
    expect(fixture.actions).toEqual([]);
    await expectOwnerSurfaces(page, fixture);

    fixture.holdNext();
    await page.getByTestId('button-start').click();
    await expect(picker).toHaveJSProperty('disabled', true);
    for (const button of await picker.getByRole('button').all()) await expect(button).toBeDisabled();
    fixture.release();
    await expect(picker).toHaveCount(0);
    // Game view has no lobby player rows; verify all SVG surfaces independently below.
    for (let seat = 0; seat < count; seat++) {
      const sector = count === 2 ? seat * 2 : seat;
      const fill = rgb(fixture.game.players[seat].color);
      await expect(page.getByTestId(`corner-surface-${sector}`)).toHaveCSS('fill', fill);
      await expect(page.getByTestId(`birth-surface-${sector}`)).toHaveCSS('fill', fill);
      await expect(page.getByTestId(`heaven-triangle-${sector}`)).toHaveCSS('fill', fill);
      for (let i = 0; i < 5; i++)
        await expect(page.getByTestId(`home-lane-${sector}-${i}`)).toHaveCSS('fill', fill);
      for (let i = 0; i < 4; i++)
        await expect(page.getByTestId(`token-${seat}-${i}`).locator('.jm-piece')).toHaveCSS('fill', fill);
    }
    const owners = fixture.game.players.map(p => ({ id: p.id, color: p.color }));
    fixture.finish();
    await page.getByTestId('button-rematch').click();
    await expect(picker).toBeVisible();
    await expect(picker.getByRole('button', { pressed: true })).toHaveAccessibleName('Gold, selected');
    expect(fixture.actions.map(a => a.type)).toEqual(['start', 'rematch']);
    expect(fixture.game.players.map(p => ({ id: p.id, color: p.color }))).toEqual(owners);
    expect(fixture.game.players.every(p => p.pieces.every(n => n === -1))).toBe(true);
    await expectOwnerSurfaces(page, fixture);
  });
}

test('local colour mutation disables pending controls, commits all surfaces, and recovers from a conflict', async ({ page }) => {
  const fixture = await roomFixture(page, 2, 4);
  await fixture.open();
  const picker = page.getByTestId('panel-corner-color');
  const red = picker.getByTestId('button-color-red');
  await expect(red).toHaveAccessibleName('Red, available');
  fixture.holdNext();
  await red.click();
  await expect.poll(() => fixture.actions.length).toBe(1);
  await expect(picker).toHaveJSProperty('disabled', true);
  for (const button of await picker.getByRole('button').all()) await expect(button).toBeDisabled();
  await expectOwnerSurfaces(page, fixture); // No speculative re-colouring while pending.
  fixture.release();
  await expect(red).toHaveAttribute('aria-pressed', 'true');
  await expect(picker).toHaveJSProperty('disabled', false);
  expect(fixture.actions[0]).toEqual({ type: 'color', color: '#e2493d' });
  await expectOwnerSurfaces(page, fixture);

  fixture.rejectNext('That colour was just taken. Choose another.');
  await picker.getByRole('button', { name: 'Green, available', exact: true }).click();
  await expect(page.getByTestId('text-lobby-error')).toContainText('That colour was just taken');
  await expect(picker).toHaveJSProperty('disabled', false);
  await expect(red).toHaveAttribute('aria-pressed', 'true');
  await expectOwnerSurfaces(page, fixture);
  await picker.getByRole('button', { name: 'Green, available', exact: true }).click();
  await expect(picker.getByRole('button', { name: 'Green, selected', exact: true })).toBeDisabled();
  await expectOwnerSurfaces(page, fixture);
});

test('remote polling releases the old colour and reserves the new colour without a local mutation or reload', async ({ page }) => {
  const fixture = await roomFixture(page, 6, 10);
  await fixture.open();
  await expectOwnerSurfaces(page, fixture);
  const polls = fixture.polls;
  const previous = fixture.game.players[1].color;
  fixture.remoteColor(1, '#7958c6');
  await expect(page.getByRole('button', { name: 'Violet, taken by Friend 1', exact: true })).toBeDisabled();
  const oldLabel = palette.find(([hex]) => hex === previous)![1];
  await expect(page.getByRole('button', { name: `${oldLabel}, available`, exact: true })).toBeEnabled();
  expect(fixture.polls).toBeGreaterThan(polls);
  expect(fixture.actions).toEqual([]);
  await expectOwnerSurfaces(page, fixture);
});

for (const count of [2, 4, 6, 10]) {
  test(`${count} players: phone labels fit, remain named, and use contrasting ink`, async ({ page }) => {
    const fixture = await roomFixture(page, count);
    await fixture.open();
    await expect(page.getByTestId('panel-corner-color')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow, 'phone page must not scroll horizontally').toBe(false);
    for (const button of await page.getByTestId('panel-corner-color').getByRole('button').all()) {
      const metrics = await button.evaluate(el => {
        const box = el.getBoundingClientRect(), style = getComputedStyle(el);
        return { width: box.width, height: box.height, font: parseFloat(style.fontSize),
          fits: el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight };
      });
      expect(metrics.fits).toBe(true);
      expect(metrics.width).toBeGreaterThanOrEqual(100);
      expect(metrics.height).toBeGreaterThanOrEqual(44);
      expect(metrics.font).toBeGreaterThanOrEqual(12);
      await expect(button).toHaveAccessibleName(/(selected|taken by|available)/);
    }
    const board = page.getByTestId('board-svg');
    await board.scrollIntoViewIfNeeded();
    for (let seat = 0; seat < count; seat++) {
      const label = page.getByTestId(`label-corner-${seat}`);
      await expect(label.locator('title')).toHaveText(`Kingston corner ${seat + 1} (${fixture.game.players[seat].name})`);
      const metrics = await label.evaluate(el => {
        const text = el.querySelector('text')!, pill = el.querySelector('rect')!;
        const t = text.getBoundingClientRect(), p = pill.getBoundingClientRect();
        return { fits: t.left >= p.left && t.right <= p.right && t.top >= p.top && t.bottom <= p.bottom,
          ink: getComputedStyle(text).fill, paper: getComputedStyle(pill).fill };
      });
      expect(metrics.fits, `corner ${seat} text fits its background`).toBe(true);
      expect(metrics.ink).toBe('rgb(22, 59, 48)');
      expect(metrics.paper).toBe('rgb(255, 250, 234)');
      await expect(label).toBeInViewport();
    }
  });
}
