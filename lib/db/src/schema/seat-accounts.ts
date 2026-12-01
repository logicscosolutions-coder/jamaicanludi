import { pgTable, text, timestamp, primaryKey, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { roomsTable } from "./rooms";

export const seatAccountsTable = pgTable("loodie_seat_accounts", {
  roomCode: text("room_code").notNull().references(() => roomsTable.code, { onDelete: "cascade" }),
  playerId: text("player_id").notNull(),
  userId: text("user_id").notNull(),
  linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.roomCode, t.playerId] }), uniqueIndex("loodie_seat_account_per_room").on(t.roomCode, t.userId)]);
export const insertSeatAccountSchema = createInsertSchema(seatAccountsTable);
export type SeatAccount = typeof seatAccountsTable.$inferSelect;
