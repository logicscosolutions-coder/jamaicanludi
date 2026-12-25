export const LEADERBOARD_PAGE_SIZE = 20;
export const LEADERBOARD_MAX_OFFSET = 10000;
export const LEADERBOARD_CONSENT_VERSION = "public-lifetime-wins-adult-v1";
export function nextLeaderboardOffset(offset: number, total: number) {
  const next = offset + LEADERBOARD_PAGE_SIZE;
  return next < total && next <= LEADERBOARD_MAX_OFFSET ? next : null;
}
