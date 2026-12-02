import { date, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { gameRoundsTable } from "./game-rounds";

/** One receipt per committed room revision. Never client-supplied counters. */
export const milestoneMovesTable = pgTable("loodie_milestone_moves", {
  id: text("id").primaryKey(),
  roundId: text("round_id").notNull().references(() => gameRoundsTable.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
}, t => [index("loodie_milestone_move_owner").on(t.userId)]);

export const milestoneDaysTable = pgTable("loodie_milestone_days", {
  userId: text("user_id").notNull(),
  day: date("day", { mode: "string" }).notNull(),
  moves: integer("moves").notNull().default(0),
  kills: integer("kills").notNull().default(0),
  blocks: integer("blocks").notNull().default(0),
  heaven: integer("heaven").notNull().default(0),
  firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.userId, t.day] })]);

export const milestoneAwardsTable = pgTable("loodie_milestone_awards", {
  userId: text("user_id").notNull(),
  milestoneId: text("milestone_id").notNull(),
  earnedAt: timestamp("earned_at", { withTimezone: true }).notNull(),
  announcementSeenAt: timestamp("announcement_seen_at", { withTimezone: true }),
}, t => [primaryKey({ columns: [t.userId, t.milestoneId] })]);

export const insertMilestoneMoveSchema = createInsertSchema(milestoneMovesTable);
export const insertMilestoneDaySchema = createInsertSchema(milestoneDaysTable);
export const insertMilestoneAwardSchema = createInsertSchema(milestoneAwardsTable);
export type MilestoneDay = typeof milestoneDaysTable.$inferSelect;
