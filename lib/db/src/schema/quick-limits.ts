import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
export const quickLimitsTable = pgTable("loodie_quick_limits", {
  actorKey: text("actor_key").primaryKey(),
  lastJoinAt: timestamp("last_join_at", { withTimezone: true }),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  lastReportAt: timestamp("last_report_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});
export const insertQuickLimitSchema = createInsertSchema(quickLimitsTable);
export type QuickLimit = typeof quickLimitsTable.$inferSelect;
