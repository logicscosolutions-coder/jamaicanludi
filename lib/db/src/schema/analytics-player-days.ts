import { pgTable, text, date, integer, timestamp, primaryKey, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const analyticsPlayerDaysTable = pgTable("loodie_analytics_player_days", {
  userId: text("user_id").notNull(),
  day: date("day", { mode: "string" }).notNull(),
  moves: integer("moves").notNull().default(0),
  lastPlayedAt: timestamp("last_played_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.userId, t.day] }),
  index("loodie_analytics_days_day").on(t.day),
]);
export const insertAnalyticsPlayerDaySchema = createInsertSchema(analyticsPlayerDaysTable);
export type AnalyticsPlayerDay = typeof analyticsPlayerDaysTable.$inferSelect;
