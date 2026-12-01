import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { db, feedbackTable as feedback, feedbackLimitsTable as limits } from "@workspace/db";
import type { FeedbackInput, FeedbackPage, FeedbackReceipt } from "@workspace/api-zod";

export class FeedbackError extends Error {
  constructor(message: string, public status: number, public retryAfter?: number) { super(message); }
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function consume(tx: Tx, key: string, max: number, windowMs: number, now: Date) {
  const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const rows = await tx.insert(limits).values({ key, windowStart: start, count: 1 })
    .onConflictDoUpdate({
      target: limits.key,
      set: {
        windowStart: start,
        count: sql`CASE WHEN ${limits.windowStart} <> ${start} THEN 1 ELSE ${limits.count} + 1 END`,
      },
      setWhere: sql`${limits.windowStart} <> ${start} OR ${limits.count} < ${max}`,
    }).returning({ count: limits.count });
  if (!rows.length) throw new FeedbackError("Please wait before sending more feedback. Your game is unaffected.", 429,
    Math.max(1, Math.ceil((start.getTime() + windowMs - now.getTime()) / 1000)));
}

/** No room, membership, account or game-state writes occur on this path. */
export async function saveFeedback(submitterHash: string, networkHash: string, input: FeedbackInput): Promise<FeedbackReceipt> {
  const comment = (input.comment ?? "").trim();
  const submissionId = input.submissionId.toLowerCase();
  return db.transaction(async tx => {
    // Global high-entropy nonce also survives a lost first response/Set-Cookie.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${submissionId}, 75442))`);
    const [existing] = await tx.select().from(feedback).where(eq(feedback.submissionId, submissionId));
    if (existing) {
      if (existing.rating !== input.rating || existing.comment !== comment) {
        throw new FeedbackError("This submission was already saved with different content. Start a new feedback message instead.", 409);
      }
      return { saved: true, submittedAt: existing.submittedAt.toISOString() };
    }
    const now = new Date();
    await consume(tx, `network:${networkHash}`, 20, 60 * 60_000, now);
    await consume(tx, `submitter:${submitterHash}`, 3, 10 * 60_000, now);
    // Counter cleanup never removes feedback itself.
    await tx.execute(sql`DELETE FROM loodie_feedback_limits WHERE key IN (
      SELECT key FROM loodie_feedback_limits WHERE window_start < ${new Date(now.getTime() - 2 * 86_400_000)}
      ORDER BY window_start LIMIT 100 FOR UPDATE SKIP LOCKED
    )`);
    const [saved] = await tx.insert(feedback).values({
      id: randomUUID(), submitterHash, submissionId, rating: input.rating, comment, submittedAt: now,
    }).returning({ submittedAt: feedback.submittedAt });
    return { saved: true, submittedAt: saved.submittedAt.toISOString() };
  });
}

/** Called only AFTER creator authorization. Timestamp comparisons stay in Postgres
 * so pagination cannot lose microseconds by round-tripping through JS Dates. */
export async function feedbackInbox(before?: string): Promise<FeedbackPage> {
  const rows = await db.select({
    id: feedback.id, rating: feedback.rating, comment: feedback.comment, submittedAt: feedback.submittedAt,
  }).from(feedback).where(before
    ? sql`(${feedback.submittedAt}, ${feedback.id}) < (SELECT submitted_at, id FROM loodie_feedback WHERE id = ${before})`
    : undefined).orderBy(desc(feedback.submittedAt), desc(feedback.id)).limit(31);
  return {
    items: rows.slice(0, 30).map(row => ({ ...row, submittedAt: row.submittedAt.toISOString() })),
    nextCursor: rows.length > 30 ? rows[29].id : null,
  };
}
