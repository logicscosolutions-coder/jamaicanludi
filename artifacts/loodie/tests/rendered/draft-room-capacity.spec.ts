import { expect, test } from '@playwright/test';

function lobby(meId: string | null, playerCount = 2) {
  const players = [
    { id: 'draft-dark', name: 'Host', side: 'dark' },
    ...(playerCount > 1 ? [{ id: 'draft-light', name: 'Guest', side: 'light' }] : []),
  ];
  return {
    code: 'FULL12',
    revision: 2,
    status: 'lobby',
    hostId: 'draft-dark',
    huffRule: true,
    squareLayout: 'traditional',
    board: Array.from({ length: 8 }, () => Array(8).fill(null)),
    turn: 'dark',
    mustContinueAt: null,
    pendingHuff: null,
    winner: null,
    winReason: null,
    drawReason: null,
    drawOfferBy: null,
    positionCounts: {},
    kingOnlyMoves: 0,
    kingChase: null,
    players,
    meId,
    legalMoves: [],
    canHuff: false,
    events: [],
    captures: { dark: 0, light: 0 },
    lastMove: null,
    updatedAt: Date.now(),
    recordingStatus: 'signed_out',
  };
}

test('a full invite link explains the seat limit instead of offering another join', async ({ page }) => {
  await page.route('**/api/draft-rooms/FULL12', route => route.fulfill({ json: lobby(null) }));
  await page.goto('/draft/FULL12');

  await expect(page.getByRole('heading', { name: 'This Draughts table is full' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pull up a chair' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start Jamaican Draughts' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to Draughts' })).toHaveAttribute('href', '/draft');
});

test('the seated host can start as soon as both invite seats are filled', async ({ page }) => {
  await page.route('**/api/draft-rooms/FULL12', route => route.fulfill({ json: lobby('draft-dark') }));
  await page.goto('/draft/FULL12');

  const start = page.getByRole('button', { name: 'Start Jamaican Draughts' });
  await expect(start).toBeEnabled();
});

test('a host sees the second player arrive without recreating the room', async ({ page }) => {
  let currentRoom = lobby('draft-dark', 1);
  await page.route('**/api/draft-rooms/FULL12', route => route.fulfill({ json: currentRoom }));
  await page.goto('/draft/FULL12');

  const start = page.getByRole('button', { name: 'Share invite link for player 2…' });
  await expect(start).toBeDisabled();

  currentRoom = lobby('draft-dark', 2);
  await expect(page.getByRole('button', { name: 'Start Jamaican Draughts' })).toBeEnabled({ timeout: 4000 });
  await expect(page.getByRole('heading', { name: 'Waiting for players (2/2)' })).toBeVisible();
});
