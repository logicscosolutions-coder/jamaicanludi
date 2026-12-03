import { pgTable, text, boolean, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { roomsTable } from "./rooms";

/** Active assignment only, not a guest activity-history table. */
export const quickEntriesTable = pgTable("loodie_quick_entries", {
  identity: text("identity").primaryKey(),
  userId: text("user_id"),
  actorKey: text("actor_key").notNull(),
  roomCode: text("room_code").notNull().references(() => roomsTable.code, { onDelete: "cascade" }),
  playerId: text("player_id").notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }).notNull(),
  muteAll: boolean("mute_all").notNull().default(false),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  lastReportAt: timestamp("last_report_at", { withTimezone: true }),
}, t => [
  uniqueIndex("loodie_quick_account").on(t.userId),
  uniqueIndex("loodie_quick_player").on(t.playerId),
  index("loodie_quick_room").on(t.roomCode),
]);
export const insertQuickEntrySchema = createInsertSchema(quickEntriesTable);
export type QuickEntry = typeof quickEntriesTable.$inferSelect;
