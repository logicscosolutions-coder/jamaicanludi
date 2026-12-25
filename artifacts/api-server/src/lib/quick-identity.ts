import { createHash } from "node:crypto";

export const QUICK_LEASE_MS = 12_000;
export const QUICK_COUNTDOWN_MS = 5_000;
export const QUICK_DAY_MS = 86_400_000;
/** A safety pseudonym, never accepted as a seat/account credential. */
export function quickActor(identity: string, account: string | null) {
  return createHash("sha256").update(account ? `quick-account:v1:${account}` : `quick-guest:v1:${identity}`).digest("hex");
}
/** Explicit opt-in is environment-specific; never infer release approval from NODE_ENV. */
export const quickEnabled = () => process.env.QUICK_MATCH_ENABLED === "true";
