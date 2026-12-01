import { pgTable, text, timestamp, integer, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const feedbackTable = pgTable("loodie_feedback", {
  id: text("id").primaryKey(),
  submitterHash: text("submitter_hash").notNull(),
  submissionId: text("submission_id").notNull(),
  rating: text("rating", { enum: ["up", "down"] }).notNull(),
  comment: text("comment").notNull().default(""),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("loodie_feedback_replay").on(t.submissionId),
  index("loodie_feedback_newest").on(t.submittedAt, t.id),
]);
export const insertFeedbackSchema = createInsertSchema(feedbackTable).omit({ id: true, submittedAt: true });
export type Feedback = typeof feedbackTable.$inferSelect;

/** Fixed-window counters survive process restarts; hashes never appear in inbox responses. */
export const feedbackLimitsTable = pgTable("loodie_feedback_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
}, t => [index("loodie_feedback_limit_expiry").on(t.windowStart)]);
