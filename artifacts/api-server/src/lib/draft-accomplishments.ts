import { asc, and, eq, sql } from "drizzle-orm";
import {
  db,
  draftMilestoneActionsTable as actions,
  draftMilestoneAwardsTable as awards,
  draftMilestoneDaysTable as days,
  draftRoundResultsTable as results,
} from "@workspace/db";
import type { DraftAccomplishments } from "@workspace/api-zod";
import type { DraftGame } from "@workspace/ludi-engine/draft";
import type { RecordTx } from "./records";
import { mySettings } from "./account-settings";
import type { DraftMilestoneAnnouncement } from "./draft-records";
import { draftAccomplishmentProgress, jamaicaDraftDay } from "./draft-accomplishment-model";

type PreviousRound = { roundId: string; result: "unfinished" };

async function readDraftAccomplishments(tx: RecordTx, account: string, now = new Date(), previous?: PreviousRound): Promise<DraftAccomplishments> {
  const activity = await tx.select().from(days).where(eq(days.userId, account)).orderBy(asc(days.day));
  const accountGames = await tx.select({
    roundId: results.roundId,
    result: results.result,
    securedAt: results.securedAt,
  }).from(results).where(eq(results.userId, account));
  if (previous) {
    const row = accountGames.find(g => g.roundId === previous.roundId);
    if (row) {
      row.result = previous.result;
      row.securedAt = null;
    }
  }
  const unlocked = await tx.select().from(awards).where(eq(awards.userId, account));
  return draftAccomplishmentProgress(
    activity,
    accountGames,
    new Map(unlocked.map(a => [a.milestoneId, a.earnedAt])),
    now,
  ) as DraftAccomplishments;
}

export async function myDraftAccomplishments(account: string): Promise<DraftAccomplishments> {
  return db.transaction(tx => readDraftAccomplishments(tx, account), { isolationLevel: "repeatable read", accessMode: "read only" });
}

/** Called only inside the locked Draft room transaction after result rows are updated. */
export async function commitDraftAccomplishments(
  tx: RecordTx,
  before: DraftGame,
  after: DraftGame,
  roundId: string,
  actorId: string,
  actionType: string,
  actorAccount: string | null,
  now: Date,
): Promise<DraftMilestoneAnnouncement[]> {
  const actorMoved = actionType === "move"
    && before.players.find(p => p.id === actorId)?.isCpu !== true
    && before.players.some(p => p.id === actorId)
    && before.status === "playing";
  const completedNow = before.status === "playing" && after.status === "finished";
  const frozen = await tx.select().from(results).where(eq(results.roundId, roundId));
  const accounts = [...new Set(frozen.flatMap(row => row.userId && (completedNow || (actorMoved && row.userId === actorAccount)) ? [row.userId] : []))].sort();
  if (!accounts.length) return [];

  for (const account of accounts) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${account}, 74321868))`);
  }
  const beforeProgress = new Map<string, Set<string>>();
  for (const account of accounts) {
    const old = await readDraftAccomplishments(tx, account, now, completedNow ? { roundId, result: "unfinished" } : undefined);
    beforeProgress.set(account, new Set(old.milestones.filter(m => m.progress >= m.target).map(m => m.id)));
  }

  let actorOwner: string | null = null;
  if (actorMoved && actorAccount) {
    const row = frozen.find(r => r.playerId === actorId);
    actorOwner = row?.userId === actorAccount ? actorAccount : null;
  } else if (actorMoved) {
    actorOwner = frozen.find(r => r.playerId === actorId)?.userId ?? null;
  }

  if (actorMoved && actorOwner) {
    const receipt = await tx.insert(actions).values({
      id: `${roundId}:${before.revision}`,
      roundId,
      userId: actorOwner,
    }).onConflictDoNothing().returning({ id: actions.id });
    if (receipt.length) {
      const oldIds = new Set(before.events.map(event => event.id));
      const events = after.events.filter(event => !oldIds.has(event.id) && event.actorId === actorId);
      const captures = events.filter(event => event.kind === "capture").length;
      const kings = events.filter(event => event.kind === "king").length;
      await tx.insert(days).values({
        userId: actorOwner,
        day: jamaicaDraftDay(now),
        moves: 1,
        captures,
        kings,
        firstAt: now,
      }).onConflictDoUpdate({
        target: [days.userId, days.day],
        set: {
          moves: sql`${days.moves} + 1`,
          captures: sql`${days.captures} + ${captures}`,
          kings: sql`${days.kings} + ${kings}`,
        },
      });
    }
  }

  let settingsEnabled = false;
  const announcements: DraftMilestoneAnnouncement[] = [];
  for (const account of accounts) {
    const progress = await readDraftAccomplishments(tx, account, now);
    const eligible = progress.milestones.filter(m => m.progress >= m.target);
    if (!eligible.length) continue;
    const inserted = await tx.insert(awards).values(eligible.map(m => ({
      userId: account,
      milestoneId: m.id,
      earnedAt: m.earnedAt ? new Date(m.earnedAt) : now,
      announcementSeenAt: now,
    }))).onConflictDoNothing().returning();
    if (account === actorOwner && inserted.length && !settingsEnabled) {
      settingsEnabled = (await mySettings(account, tx)).milestoneMessagesEnabled;
    }
    if (account === actorOwner && settingsEnabled) {
      for (const award of inserted) {
        if (beforeProgress.get(account)?.has(award.milestoneId)) continue;
        const milestone = eligible.find(m => m.id === award.milestoneId);
        if (milestone) announcements.push({
          id: award.milestoneId,
          earnedAt: award.earnedAt.toISOString(),
          title: milestone.title,
        });
      }
    }
  }
  return announcements;
}
