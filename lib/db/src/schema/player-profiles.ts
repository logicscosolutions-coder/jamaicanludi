import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const playerProfilesTable = pgTable("loodie_player_profiles", {
  userId: text("user_id").primaryKey(),
  ageBand: text("age_band").notNull(),
  country: text("country"),
  gender: text("gender"),
  usageConsent: boolean("usage_consent").notNull().default(false),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const insertPlayerProfileSchema = createInsertSchema(playerProfilesTable);
export type PlayerProfileRow = typeof playerProfilesTable.$inferSelect;
