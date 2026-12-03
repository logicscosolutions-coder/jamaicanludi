import { pgTable, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

/** Private minimal evidence, independent of the chat's shorter retention. */
export const quickReportsTable = pgTable("loodie_quick_reports", {
  id: text("id").primaryKey(),
  reporterKey: text("reporter_key").notNull(),
  targetKey: text("target_key").notNull(),
  reporterAlias: text("reporter_alias").notNull(),
  targetAlias: text("target_alias").notNull(),
  reason: text("reason").notNull(),
  evidence: jsonb("evidence").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, t => [index("loodie_quick_reports_time").on(t.createdAt)]);
export const insertQuickReportSchema = createInsertSchema(quickReportsTable);
export type QuickReport = typeof quickReportsTable.$inferSelect;
