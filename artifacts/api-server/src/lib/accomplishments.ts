import { asc, eq, sql } from "drizzle-orm";
import { db, milestoneAwardsTable as awards, milestoneDaysTable as days, milestoneMovesTable as moves, roundResultsTable as results } from "@workspace/db";
import type { Game } from "@workspace/ludi-engine";
import { accomplishmentProgress, jamaicaDay } from "./accomplishment-model";
import type { RecordTx } from "./records";
import { personalOutcomes } from "./record-model";
import type { MilestoneAnnouncement } from "@workspace/api-zod";
import { mySettings } from "./account-settings";

export type MilestoneDelivery = { account: string | null; announcements: MilestoneAnnouncement[] };

export async function readAccomplishments(tx: RecordTx, account: string, now = new Date(), previous?: { roundId: string; game: Game }) {
  const activity = await tx.select().from(days).where(eq(days.userId, account)).orderBy(asc(days.day));
  const outcomes = await tx.select({ roundId: results.roundId, playerId: results.playerId, finishKind: results.finishKind, place: results.place, securedAt: results.securedAt })
    .from(results).where(eq(results.userId, account));
  // Reconstruct the pre-move result for threshold comparisons. Results were
  // updated earlier in this same transaction, but day counters have not been.
  if (previous) for (const row of outcomes) {
    if (row.roundId !== previous.roundId) continue;
    const old = personalOutcomes(previous.game).find(o => o.playerId === row.playerId);
    if (old && (old.finishKind !== row.finishKind || old.place !== row.place)) {
      row.finishKind = old.finishKind;
      row.place = old.place;
      row.securedAt = old.finishKind === "unfinished" ? null : row.securedAt;
    }
  }
  const unlocked = await tx.select().from(awards).where(eq(awards.userId, account));
  return accomplishmentProgress(activity, outcomes, new Map(unlocked.map(a => [a.milestoneId, a.earnedAt])), now);
}

export async function myAccomplishments(account: string) {
  return db.transaction(tx => readAccomplishments(tx, account), { isolationLevel: "repeatable read", accessMode: "read only" });
}

/** Called only with real before/after snapshots under the room lock and deletion barrier. */
export async function commitAccomplishments(tx: RecordTx, before: Game, after: Game, roundId: string, now: Date, delivery?: MilestoneDelivery) {
  const actor = before.players[before.turnIndex];
  const nextActor = after.players.find(p => p.id === actor?.id);
  const pieceMoved = !!actor && !actor.isCpu && !!nextActor && actor.pieces.some((p, i) => p !== nextActor.pieces[i]);
  const oldOutcomes = personalOutcomes(before);
  const changedIds = new Set(personalOutcomes(after).filter(o => {
    const old = oldOutcomes.find(p => p.playerId === o.playerId);
    return old?.finishKind !== o.finishKind || old.place !== o.place;
  }).map(o => o.playerId));
  if (!pieceMoved && !changedIds.size) return;
  const frozen = await tx.select().from(results).where(eq(results.roundId, roundId));
  const owner = frozen.find(r => r.playerId === actor?.id)?.userId;
  const moved = !!owner && pieceMoved;
  // Acquire the same account locks in a stable order across concurrent rooms.
  const accounts = [...new Set(frozen.flatMap(r => r.userId && (changedIds.has(r.playerId) || (moved && r.userId === owner)) ? [r.userId] : []))].sort();
  for (const account of accounts) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${account}, 74321868))`);
  const baseline = new Map<string, Set<string>>();
  for (const account of accounts) {
    const old = await readAccomplishments(tx, account, now, { roundId, game: before });
    baseline.set(account, new Set(old.milestones.filter(m => m.progress >= m.target).map(m => m.id)));
  }
  if (moved && owner) {
    const inserted = await tx.insert(moves).values({ id: `${roundId}:${before.revision ?? 0}`, roundId, userId: owner }).onConflictDoNothing().returning({ id: moves.id });
    if (inserted.length) {
      const seen = new Set(before.events.map(e => e.id));
      const events = after.events.filter(e => !seen.has(e.id) && e.actorId === actor.id);
      const count = (kind: string) => events.filter(e => e.kind === kind).length;
      const kills = count("kill"), blocks = count("block"), heaven = count("heaven");
      await tx.insert(days).values({ userId: owner, day: jamaicaDay(now), moves: 1, kills, blocks, heaven, firstAt: now })
        .onConflictDoUpdate({ target: [days.userId, days.day], set: {
          moves: sql`${days.moves} + 1`, kills: sql`${days.kills} + ${kills}`,
          blocks: sql`${days.blocks} + ${blocks}`, heaven: sql`${days.heaven} + ${heaven}`,
        } });
    }
  }
  for (const account of accounts) {
    const progress = await readAccomplishments(tx, account, now);
    const eligible = progress.milestones.filter(m => m.progress >= m.target);
    if (!eligible.length) continue;
    // At-most-once dispatch, not a pending notification inbox. A lost response
    // deliberately cannot replay on reload or another device.
    const inserted = await tx.insert(awards).values(eligible.map(m => ({
      userId: account, milestoneId: m.id, earnedAt: m.earnedAt ? new Date(m.earnedAt) : now,
      announcementSeenAt: now,
    }))).onConflictDoNothing().returning();
    if (delivery?.account === account && moved && owner === account && (await mySettings(account, tx)).milestoneMessagesEnabled) {
      for (const award of inserted) {
        if (baseline.get(account)?.has(award.milestoneId)) continue;
        const milestone = eligible.find(m => m.id === award.milestoneId)!;
        delivery.announcements.push({ id: award.milestoneId, earnedAt: award.earnedAt.toISOString(), title: milestone.title });
      }
    }
  }
}
