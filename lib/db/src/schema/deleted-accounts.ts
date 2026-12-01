import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

/** A one-way revocation marker prevents still-valid JWTs reattaching deleted data. */
export const deletedAccountsTable = pgTable("loodie_deleted_accounts", {
  accountHash: text("account_hash").primaryKey(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
});
export const insertDeletedAccountSchema = createInsertSchema(deletedAccountsTable);
export type DeletedAccount = typeof deletedAccountsTable.$inferSelect;
