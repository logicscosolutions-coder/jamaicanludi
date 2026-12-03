import { inArray } from "drizzle-orm";
import { quickLimitsTable as limits } from "@workspace/db";
import { GameError } from "@workspace/ludi-engine";
import type { RecordTx } from "./records";
/** Survives cancellation, empty-table cleanup, retry and process restart. */
export async function takeQuickRate(tx: RecordTx, keys: string[], field: "lastJoinAt" | "lastMessageAt" | "lastReportAt", waitMs: number, now: Date) {
  const unique = [...new Set(keys)];
  const rows = await tx.select().from(limits).where(inArray(limits.actorKey, unique));
  if (rows.some(row => row[field] && now.getTime() - row[field]!.getTime() < waitMs)) {
    throw new GameError(`Please wait ${Math.ceil(waitMs / 1000)} seconds before trying that again.`, 429);
  }
  for (const actorKey of unique) await tx.insert(limits).values({ actorKey, [field]: now, updatedAt: now })
    .onConflictDoUpdate({ target: limits.actorKey, set: { [field]: now, updatedAt: now } });
}
