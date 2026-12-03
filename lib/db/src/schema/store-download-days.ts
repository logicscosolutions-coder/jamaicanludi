import { pgTable, text, date, integer, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const storeDownloadDaysTable = pgTable("loodie_store_download_days", {
  platform: text("platform").notNull(),
  day: date("day", { mode: "string" }).notNull(),
  firstTimeDownloads: integer("first_time_downloads").notNull(),
  redownloads: integer("redownloads").notNull(),
  sourceLabel: text("source_label").notNull(),
  sourceReportId: text("source_report_id"),
  reportDigest: text("report_digest"),
  importMethod: text("import_method").notNull().default("manual"),
  reportTimeZone: text("report_time_zone").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.platform, t.day] })]);
export const insertStoreDownloadDaySchema = createInsertSchema(storeDownloadDaysTable);
export type StoreDownloadDay = typeof storeDownloadDaysTable.$inferSelect;

export const storeImportStateTable = pgTable("loodie_store_import_state", {
  platform: text("platform").primaryKey(),
  status: text("status").notNull(),
  message: text("message").notNull(),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
});
