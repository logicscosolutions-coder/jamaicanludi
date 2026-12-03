import { pgTable, text, date, integer, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const storeDownloadDaysTable = pgTable("loodie_store_download_days", {
  platform: text("platform").notNull(),
  day: date("day", { mode: "string" }).notNull(),
  firstTimeDownloads: integer("first_time_downloads").notNull(),
  redownloads: integer("redownloads").notNull(),
  sourceLabel: text("source_label").notNull(),
  reportTimeZone: text("report_time_zone").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.platform, t.day] })]);
export const insertStoreDownloadDaySchema = createInsertSchema(storeDownloadDaysTable);
export type StoreDownloadDay = typeof storeDownloadDaysTable.$inferSelect;
