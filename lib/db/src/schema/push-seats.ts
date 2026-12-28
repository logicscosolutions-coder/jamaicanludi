import { pgTable, text, timestamp, primaryKey } from "drizzle-orm/pg-core";

// Short-lived: which phone asked to hear about a waiting table. Removed when the game starts.
export const pushSeatsTable = pgTable("loodie_push_seats", {
  game: text("game").notNull(),
  code: text("code").notNull(),
  playerId: text("player_id").notNull(),
  token: text("token").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.game, t.code, t.playerId] })]);
