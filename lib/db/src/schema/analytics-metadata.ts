import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const analyticsMetadataTable = pgTable("loodie_analytics_metadata", {
  key: text("key").primaryKey(),
  enabledAt: timestamp("enabled_at", { withTimezone: true }).notNull().defaultNow(),
});
