import { boolean, pgTable, text } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const accountSettingsTable = pgTable("loodie_account_settings", {
  userId: text("user_id").primaryKey(),
  milestoneMessagesEnabled: boolean("milestone_messages_enabled").notNull().default(true),
});
export const insertAccountSettingsSchema = createInsertSchema(accountSettingsTable);
export type AccountSettingsRow = typeof accountSettingsTable.$inferSelect;
