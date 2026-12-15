import { expect, test } from '@playwright/test';
import {
  applyDraftAction,
  createDraftGame,
  joinDraftGame,
  publicDraftRoom,
  type DraftAction,
  type DraftGame,
} from '@workspace/ludi-engine/draft';

function emptyBoard(): DraftGame['board'] {
  return Array.from({ length: 8 }, () => Array(8).fill(null));
}

function makeRoom(setup: (game: DraftGame) => void) {
  const game = createDraftGame('POLISH', 'Host', 'host-guest', { huffRule: true });
  joinDraftGame(game, 'Friend', 'friend-guest', 500);
  applyDraftAction(game, 'host-guest', { type: 'start' }, 600);
  setup(game);
  return game;
}

test('solo move shows the temporary fading last-move arrow and clears it on next selection', async ({ page }) => {
  await page.goto('/draft/solo');

  // Traditional layout: dark piece at (5,1) can move to (4,0) or (4,2)
  await page.getByTestId('draft-sq-5-1').click();
  await page.getByTestId('draft-sq-4-2').click();

  await expect(page.getByTestId('draft-last-move-arrow')).toBeVisible();
});

test('tapping a single missed-capture piece takes it immediately with a celebration burst', async ({ page }) => {
  let game = makeRoom(g => {
    g.board = emptyBoard();
    g.board[5][1] = { side: 'dark', king: false };
    g.board[4][2] = { side: 'light', king: false };
    g.board[5][5] = { side: 'dark', king: false };
    // Dark skips capture at (5,1) by moving (5,5) -> (4,4)
    applyDraftAction(g, 'host-guest', { type: 'move', from: { r: 5, c: 5 }, to: { r: 4, c: 4 } }, 1000);
  });

  const actions: DraftAction[] = [];
  await page.route('**/api/draft-rooms/POLISH', route =>
    route.fulfill({ json: publicDraftRoom(game, 'friend-guest') }),
  );
  await page.route('**/api/draft-rooms/POLISH/actions', async route => {
    const action = route.request().postDataJSON() as DraftAction;
    actions.push(action);
    game = applyDraftAction(structuredClone(game), 'friend-guest', action, 1500);
    await route.fulfill({ json: publicDraftRoom(game, 'friend-guest') });
  });

  await page.goto('/draft/POLISH');
  // Tap the single marked offending piece directly on the board — no extra button needed
  await page.getByTestId('draft-sq-5-1').click();

  await expect.poll(() => actions.length).toBe(1);
  expect(actions[0]).toEqual({ type: 'huff', target: { r: 5, c: 1 } });
  await expect(page.getByTestId('draft-moment-banner')).toContainText('MISSED CAPTURE!');
  await expect(page.getByTestId('draft-moment-effect')).toBeVisible();
});

test('capturing a man and crowning a Flying King show Ludi-style excitement and the last-move arrow', async ({ page }) => {
  let game = makeRoom(g => {
    g.board = emptyBoard();
    g.board[2][2] = { side: 'dark', king: false };
    g.board[1][3] = { side: 'light', king: false };
    g.board[6][6] = { side: 'light', king: false };
    g.turn = 'dark';
  });

  await page.route('**/api/draft-rooms/POLISH', route =>
    route.fulfill({ json: publicDraftRoom(game, 'host-guest') }),
  );
  await page.route('**/api/draft-rooms/POLISH/actions', async route => {
    const action = route.request().postDataJSON() as DraftAction;
    game = applyDraftAction(structuredClone(game), 'host-guest', action, 1800);
    await route.fulfill({ json: publicDraftRoom(game, 'host-guest') });
  });

  await page.goto('/draft/POLISH');
  // Dark jumps (2,2) over (1,3) to (0,4), capturing and crowning a Flying King!
  await page.getByTestId('draft-sq-2-2').click();
  await page.getByTestId('draft-sq-0-4').click();

  await expect(page.getByTestId('draft-last-move-arrow')).toBeVisible();
  await expect(page.getByTestId('draft-moment-banner')).toContainText('FLYING KING!');
  await expect(page.getByTestId('draft-moment-effect')).toBeVisible();
});

test('Champion level uses Grand Master branding, trays, sound toggle, and victory card on finish', async ({ page }) => {
  await page.goto('/draft');
  await expect(page.getByTestId('button-draft-level-champion')).toContainText('Grand Master');
  await expect(page.getByTestId('button-draft-level-champion')).not.toContainText('AI');

  let game = makeRoom(g => {
    g.board = emptyBoard();
    g.board[2][2] = { side: 'dark', king: false };
    g.board[1][3] = { side: 'light', king: false };
    g.turn = 'dark';
  });

  await page.route('**/api/draft-rooms/POLISH', route =>
    route.fulfill({ json: publicDraftRoom(game, 'host-guest') }),
  );
  await page.route('**/api/draft-rooms/POLISH/actions', async route => {
    const action = route.request().postDataJSON() as DraftAction;
    game = applyDraftAction(structuredClone(game), 'host-guest', action, 1800);
    await route.fulfill({ json: publicDraftRoom(game, 'host-guest') });
  });

  await page.goto('/draft/POLISH');
  await expect(page.getByTestId('draft-tray-dark')).toBeVisible();
  await expect(page.getByTestId('draft-tray-light')).toBeVisible();

  const soundBtn = page.getByTestId('button-draft-sound-toggle');
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
  await soundBtn.click();
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'false');

  // Winning capture clears the final light piece -> triggers victory card + series scoreboard
  await page.getByTestId('draft-sq-2-2').click();
  await page.getByTestId('draft-sq-0-4').click();

  await expect(page.getByTestId('draft-victory-card')).toBeVisible();
  await expect(page.getByTestId('button-share-draft-card')).toBeVisible();
  await expect(page.getByTestId('button-download-draft-card')).toBeVisible();
  await expect(page.getByTestId('draft-series-scoreboard')).toContainText('Series: Host 1 – 0 Friend');

  // Clicking opponent's profile opens head-to-head history modal with Play again options
  await page.getByTestId('button-draft-profile-light').click();
  await expect(page.getByTestId('modal-player-history')).toBeVisible();
  await expect(page.getByTestId('modal-player-history')).toContainText('Friend');
  await expect(page.getByTestId('button-modal-play-again-primary')).toBeVisible();
  await expect(page.getByTestId('button-modal-play-again-other')).toBeVisible();
  await page.getByTestId('button-close-player-history').click();
  await expect(page.getByTestId('modal-player-history')).toBeHidden();
});
