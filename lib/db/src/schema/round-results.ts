import { pgTable, text, integer, timestamp, primaryKey, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { gameRoundsTable } from "./game-rounds";

export const roundResultsTable = pgTable("loodie_round_results", {
  roundId: text("round_id").notNull().references(() => gameRoundsTable.id, { onDelete: "cascade" }),
  playerId: text("player_id").notNull(),
  userId: text("user_id"),
  displayName: text("display_name").notNull(),
  color: text("color").notNull(),
  place: integer("place"),
  finishKind: text("finish_kind").notNull().default("unfinished"),
  securedAt: timestamp("secured_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.roundId, t.playerId] }),
  index("loodie_results_owner").on(t.userId),
  uniqueIndex("loodie_one_account_result_per_round").on(t.roundId, t.userId),
]);
export const insertRoundResultSchema = createInsertSchema(roundResultsTable);
export type RoundResult = typeof roundResultsTable.$inferSelect;
