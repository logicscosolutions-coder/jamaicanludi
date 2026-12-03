import { createHash } from "node:crypto";

export const LEADERBOARD_PAGE_SIZE = 20;
export const LEADERBOARD_MAX_OFFSET = 10000;
export const LEADERBOARD_CONSENT_VERSION = "public-lifetime-wins-adult-v1";
const ALIASES = ["Kingston Comet", "Golden Roller", "Island Spark", "Heaven Runner", "Green Champion", "Sunshine Player"];

/** Curated pseudonyms only: no account name, email, free text or demographics. */
export function leaderboardAliases(account: string) {
  return ALIASES.map((name, i) => {
    const seed = createHash("sha256").update(`ludi-public-alias-v1:${i}:${account}`).digest();
    return `${name} ${String(seed.readUInt32BE(0) % 1_000_000).padStart(6, "0")}`;
  });
}

export function nextLeaderboardOffset(offset: number, total: number) {
  const next = offset + LEADERBOARD_PAGE_SIZE;
  return next < total && next <= LEADERBOARD_MAX_OFFSET ? next : null;
}
