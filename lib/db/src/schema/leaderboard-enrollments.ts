import { pgTable, text, boolean, timestamp, uniqueIndex, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";

/** Separate public-sharing consent; never inferred from any private profile. */
export const leaderboardEnrollmentsTable = pgTable("loodie_leaderboard_enrollments", {
  userId: text("user_id").primaryKey(),
  alias: text("alias").notNull(),
  adultConfirmed: boolean("adult_confirmed").notNull(),
  consentVersion: text("consent_version").notNull(),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("loodie_leaderboard_alias").on(t.alias),
  check("loodie_leaderboard_enrollments_adult_confirmed_check", sql`${t.adultConfirmed} = true`),
]);
export const insertLeaderboardEnrollmentSchema = createInsertSchema(leaderboardEnrollmentsTable);
export type LeaderboardEnrollmentRow = typeof leaderboardEnrollmentsTable.$inferSelect;
