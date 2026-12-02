import { foreignKey, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { seatAccountsTable } from "./seat-accounts";

/** Presence means explicit consent for this room and this seat, never a global preference. */
export const accomplishmentSharingTable = pgTable("loodie_accomplishment_sharing", {
  roomCode: text("room_code").notNull(),
  userId: text("user_id").notNull(),
  playerId: text("player_id").notNull(),
}, t => [
  primaryKey({ columns: [t.roomCode, t.userId] }),
  foreignKey({ columns: [t.roomCode, t.playerId], foreignColumns: [seatAccountsTable.roomCode, seatAccountsTable.playerId] }).onDelete("cascade"),
]);
export const insertAccomplishmentSharingSchema = createInsertSchema(accomplishmentSharingTable);
export type AccomplishmentSharing = typeof accomplishmentSharingTable.$inferSelect;
