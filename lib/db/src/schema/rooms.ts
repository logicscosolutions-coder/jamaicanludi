import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const roomsTable = pgTable("loodie_rooms", {
  code: text("code").primaryKey(),
  state: jsonb("state").notNull(),
  recordRoundId: text("record_round_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertRoomSchema = createInsertSchema(roomsTable);
export type RoomRecord = typeof roomsTable.$inferSelect;
