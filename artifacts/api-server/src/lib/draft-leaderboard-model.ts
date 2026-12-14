import { createHash } from "node:crypto";

export const DRAFT_LEADERBOARD_PAGE_SIZE = 20;
export const DRAFT_LEADERBOARD_MAX_OFFSET = 10000;
export const DRAFT_LEADERBOARD_CONSENT_VERSION = "draft-public-wins-adult-v1";

const ALIASES = ["Flying King", "Island Strategist", "Diagonal Star", "Crown Chaser", "Dark Square Ace", "Kingston Checker"];

/** Curated pseudonyms only; Draughts consent and aliases are independent of Ludi. */
export function draftLeaderboardAliases(account: string) {
  return ALIASES.map((name, i) => {
    const seed = createHash("sha256").update(`draughts-public-alias-v1:${i}:${account}`).digest();
    return `${name} ${String(seed.readUInt32BE(0) % 1_000_000).padStart(6, "0")}`;
  });
}

export function nextDraftLeaderboardOffset(offset: number, total: number) {
  const next = offset + DRAFT_LEADERBOARD_PAGE_SIZE;
  return next < total && next <= DRAFT_LEADERBOARD_MAX_OFFSET ? next : null;
}
