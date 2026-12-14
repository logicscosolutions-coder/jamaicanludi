import { date, index, integer, boolean, pgTable, primaryKey, text, timestamp, uniqueIndex, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";

export const draftGameRoundsTable = pgTable("loodie_draft_game_rounds", {
  id: text("id").primaryKey(),
  roomCode: text("room_code").notNull(),
  finished: boolean("finished").notNull().default(false),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
}, t => [index("loodie_draft_round_room").on(t.roomCode)]);

export const draftRoundResultsTable = pgTable("loodie_draft_round_results", {
  roundId: text("round_id").notNull().references(() => draftGameRoundsTable.id, { onDelete: "cascade" }),
  playerId: text("player_id").notNull(),
  userId: text("user_id"),
  displayName: text("display_name").notNull(),
  side: text("side").notNull(),
  result: text("result").notNull().default("unfinished"),
  securedAt: timestamp("secured_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.roundId, t.playerId] }),
  index("loodie_draft_results_owner").on(t.userId),
  uniqueIndex("loodie_draft_one_account_result_per_round").on(t.roundId, t.userId),
]);

export const draftMilestoneActionsTable = pgTable("loodie_draft_milestone_actions", {
  id: text("id").primaryKey(),
  roundId: text("round_id").notNull().references(() => draftGameRoundsTable.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
}, t => [index("loodie_draft_milestone_action_owner").on(t.userId)]);

export const draftMilestoneDaysTable = pgTable("loodie_draft_milestone_days", {
  userId: text("user_id").notNull(),
  day: date("day", { mode: "string" }).notNull(),
  moves: integer("moves").notNull().default(0),
  captures: integer("captures").notNull().default(0),
  kings: integer("kings").notNull().default(0),
  firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.userId, t.day] })]);

export const draftMilestoneAwardsTable = pgTable("loodie_draft_milestone_awards", {
  userId: text("user_id").notNull(),
  milestoneId: text("milestone_id").notNull(),
  earnedAt: timestamp("earned_at", { withTimezone: true }).notNull(),
  announcementSeenAt: timestamp("announcement_seen_at", { withTimezone: true }),
}, t => [primaryKey({ columns: [t.userId, t.milestoneId] })]);

export const draftLeaderboardEnrollmentsTable = pgTable("loodie_draft_leaderboard_enrollments", {
  userId: text("user_id").primaryKey(),
  alias: text("alias").notNull(),
  adultConfirmed: boolean("adult_confirmed").notNull(),
  consentVersion: text("consent_version").notNull(),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("loodie_draft_leaderboard_alias").on(t.alias),
  check("loodie_draft_leaderboard_adult_confirmed_check", sql`${t.adultConfirmed} = true`),
]);

export const insertDraftGameRoundSchema = createInsertSchema(draftGameRoundsTable);
export const insertDraftRoundResultSchema = createInsertSchema(draftRoundResultsTable);
export const insertDraftMilestoneActionSchema = createInsertSchema(draftMilestoneActionsTable);
export const insertDraftMilestoneDaySchema = createInsertSchema(draftMilestoneDaysTable);
export const insertDraftMilestoneAwardSchema = createInsertSchema(draftMilestoneAwardsTable);
export const insertDraftLeaderboardEnrollmentSchema = createInsertSchema(draftLeaderboardEnrollmentsTable);

export type DraftGameRound = typeof draftGameRoundsTable.$inferSelect;
export type DraftRoundResult = typeof draftRoundResultsTable.$inferSelect;
export type DraftMilestoneDay = typeof draftMilestoneDaysTable.$inferSelect;
export type DraftLeaderboardEnrollment = typeof draftLeaderboardEnrollmentsTable.$inferSelect;
