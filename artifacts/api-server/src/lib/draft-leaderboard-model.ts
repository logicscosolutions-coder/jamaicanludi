export const DRAFT_LEADERBOARD_PAGE_SIZE = 20;
export const DRAFT_LEADERBOARD_MAX_OFFSET = 10000;
export const DRAFT_LEADERBOARD_CONSENT_VERSION = "draft-public-wins-adult-v1";

export function nextDraftLeaderboardOffset(offset: number, total: number) {
  const next = offset + DRAFT_LEADERBOARD_PAGE_SIZE;
  return next < total && next <= DRAFT_LEADERBOARD_MAX_OFFSET ? next : null;
}
