import { expect, type Page } from '@playwright/test';
import { applyAction, createGame, join, publicGame } from '@workspace/ludi-engine';
import type { ActionInput, Room } from '@workspace/api-client-react';

// Independent display expectations: do not derive these from colorOf/seatSector.
export const palette = [
  ['#e2493d', 'Red'], ['#22965d', 'Green'], ['#e8b936', 'Gold'],
  ['#242622', 'Black'], ['#a16bd5', 'Purple'], ['#ef843e', 'Orange'],
  ['#d359a1', 'Pink'], ['#34a8ab', 'Teal'], ['#8d9b36', 'Lime'],
  ['#7958c6', 'Violet'],
] as const;

export async function roomFixture(page: Page, count: number, capacity = count) {
  let game = createGame('PAINT1', 'Host', capacity, 'host');
  for (let i = 1; i < count; i++) join(game, `Friend ${i}`, `guest-${i}`);
  const colors = palette.slice(0, capacity > 4 ? 10 : 4);
  // Non-default ownership catches implementations which colour by seat index.
  game.players.forEach((p, i) => {
    p.color = colors[(i + 2) % colors.length][0];
    p.cornerName = `Kingston corner ${i + 1}`;
  });
  let revision = 1;
  let recordingStatus: Room['recordingStatus'];
  let polls = 0;
  let release: (() => void) | undefined;
  let hold: Promise<void> | undefined;
  let rejection: string | undefined;
  const actions: ActionInput[] = [];
  const snapshot = () => ({ ...publicGame(game, 'host'), recordingStatus, revision, serverNow: Date.now() });
  await page.route('**/api/rooms/PAINT1{,/action}', async route => {
    if (route.request().method() === 'GET') {
      polls++;
      await route.fulfill({ json: snapshot() });
      return;
    }
    const action = route.request().postDataJSON() as ActionInput;
    actions.push(action);
    if (hold) await hold;
    if (rejection) {
      const error = rejection;
      rejection = undefined;
      await route.fulfill({ status: 409, json: { error } });
      return;
    }
    game = applyAction(game, 'host', action);
    revision++;
    await route.fulfill({ json: snapshot() });
  });
  return {
    get game() { return game; },
    get polls() { return polls; },
    actions,
    setRecordingStatus(status: Room['recordingStatus']) { recordingStatus = status; },
    open: () => page.goto('/room/PAINT1'),
    holdNext() { hold = new Promise<void>(resolve => { release = resolve; }); },
    release() { hold = undefined; release?.(); },
    rejectNext(message: string) { rejection = message; },
    remoteColor(seat: number, color: string) {
      game = applyAction(game, `guest-${seat}`, { type: 'color', color });
      revision++;
    },
    finish() {
      game.status = 'finished';
      game.winnerId = game.players[0].id;
      game.finishOrder = game.players.map(p => p.id);
      game.players.forEach(p => { p.pieces = Array(4).fill(game.trackLength + 5); });
      revision++;
    },
  };
}

export type Fixture = Awaited<ReturnType<typeof roomFixture>>;
export const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
};

export async function expectOwnerSurfaces(page: Page, fixture: Fixture) {
  const count = fixture.game.players.length;
  await expect(page.getByTestId('board-svg')).toHaveAccessibleName(`${count}-player Jamaican Ludi board`);
  for (const [seat, owner] of fixture.game.players.entries()) {
    const sector = count === 2 ? seat * 2 : count === 3 ? [0, 1, 3][seat] : seat;
    const fill = rgb(owner.color === '#3480ce' ? '#242622' : owner.color);
    await expect(page.getByTestId(`corner-surface-${sector}`)).toHaveCSS('fill', fill);
    await expect(page.getByTestId(`birth-surface-${sector}`)).toHaveCSS('fill', fill);
    await expect(page.getByTestId(`heaven-triangle-${sector}`)).toHaveCSS('fill', fill);
    for (let lane = 0; lane < 5; lane++)
      await expect(page.getByTestId(`home-lane-${sector}-${lane}`)).toHaveCSS('fill', fill);
    for (let piece = 0; piece < 4; piece++)
      await expect(page.getByTestId(`token-${seat}-${piece}`).locator('.jm-piece')).toHaveCSS('fill', fill);
    await expect(page.getByTestId(`row-player-${owner.id}`)).toContainText(
      palette.find(([hex]) => hex === owner.color)?.[1] ?? 'Black');
  }
}
