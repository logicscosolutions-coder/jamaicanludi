import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Operational, short-lived table presence only. Never store raw credentials,
// accounts, names, IPs, demographics, or histories of tables visited here.
export const analyticsPresenceTable = pgTable("loodie_analytics_presence", {
  token: text("token").primaryKey(),
  roomCode: text("room_code").notNull(),
  status: text("status").notNull(),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("loodie_analytics_presence_seen").on(t.seenAt)]);
export const insertAnalyticsPresenceSchema = createInsertSchema(analyticsPresenceTable);
export type AnalyticsPresence = typeof analyticsPresenceTable.$inferSelect;
