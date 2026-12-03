import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { roomsTable } from "./rooms";

export const quickMessagesTable = pgTable("loodie_quick_messages", {
  id: text("id").primaryKey(),
  roomCode: text("room_code").notNull().references(() => roomsTable.code, { onDelete: "cascade" }),
  senderKey: text("sender_key").notNull(),
  playerId: text("player_id").notNull(),
  alias: text("alias").notNull(),
  avatarId: text("avatar_id").notNull(),
  presetId: text("preset_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("loodie_quick_messages_room_time").on(t.roomCode, t.createdAt)]);
export const insertQuickMessageSchema = createInsertSchema(quickMessagesTable);
export type QuickMessageRow = typeof quickMessagesTable.$inferSelect;
