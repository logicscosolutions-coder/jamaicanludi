import { pgTable, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const gameRoundsTable = pgTable("loodie_game_rounds", {
  id: text("id").primaryKey(),
  roomCode: text("room_code").notNull(),
  playerCount: integer("player_count").notNull(),
  hasCpu: boolean("has_cpu").notNull(),
  finished: boolean("finished").notNull().default(false),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});
export const insertGameRoundSchema = createInsertSchema(gameRoundsTable);
export type GameRound = typeof gameRoundsTable.$inferSelect;
