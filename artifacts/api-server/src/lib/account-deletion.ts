import { db, deletedAccountsTable, roomsTable, seatAccountsTable as seats, roundResultsTable as results, gameRoundsTable as rounds } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { applyAction, playerFor, type Game } from "@workspace/ludi-engine";
import { accountHash } from "./account-guard";
import { commitRound, cleanSeatLinks } from "./records";
import { milestoneAwardsTable, milestoneDaysTable, milestoneMovesTable, accountSettingsTable } from "@workspace/db";
import { playerProfilesTable, analyticsPlayerDaysTable, analyticsPresenceTable } from "@workspace/db";
import { leaderboardEnrollmentsTable } from "@workspace/db";
import { presenceToken } from "./analytics-model";
import { removeQuickAccountData } from "./quick-chat";

/** No external provider calls while database locks are held. Idempotent on retry. */
export async function deleteAccountData(account: string) {
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(648732901)`);
    await tx.insert(deletedAccountsTable).values({ accountHash: accountHash(account) }).onConflictDoNothing();
    const links = await tx.select({ code: seats.roomCode, playerId: seats.playerId }).from(seats).where(eq(seats.userId, account));
    const historic = await tx.select({ code: rounds.roomCode, playerId: results.playerId }).from(results)
      .innerJoin(rounds, eq(rounds.id, results.roundId)).where(eq(results.userId, account));
    const owned = new Map<string, Set<string>>();
    for (const link of [...links, ...historic]) {
      if (!owned.has(link.code)) owned.set(link.code, new Set());
      owned.get(link.code)!.add(link.playerId);
    }
    for (const [code, ids] of [...owned].sort(([a], [b]) => a.localeCompare(b))) {
      const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
      if (!record) continue;
      const before = structuredClone(record.state) as Game;
      const game = structuredClone(before);
      for (const id of ids) {
        const player = game.players.find(p => p.id === id);
        if (!player) continue;
        player.name = "Deleted player";
        player.cornerName = "";
        const identity = game.members[id];
        if (identity) await tx.delete(analyticsPresenceTable).where(eq(analyticsPresenceTable.token, presenceToken(identity)));
        if (identity && playerFor(game, identity)) applyAction(game, identity, { type: "leave" });
        delete game.members[id];
      }
      // Older free-text events may contain nicknames even without actor IDs.
      game.events = [{ id: randomUUID(), text: "A player deleted their account. Earlier table messages were cleared for privacy." }];
      game.revision = (before.revision ?? 0) + 1;
      const roundId = await commitRound(tx, before, game, record.recordRoundId);
      await cleanSeatLinks(tx, game);
      await tx.update(roomsTable).set({ state: game, recordRoundId: roundId, updatedAt: new Date() }).where(eq(roomsTable.code, code));
    }
    await tx.update(results).set({ userId: null, displayName: "Deleted player" }).where(eq(results.userId, account));
    await tx.delete(seats).where(eq(seats.userId, account));
    await tx.delete(milestoneMovesTable).where(eq(milestoneMovesTable.userId, account));
    await tx.delete(milestoneDaysTable).where(eq(milestoneDaysTable.userId, account));
    await tx.delete(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, account));
    await tx.delete(accountSettingsTable).where(eq(accountSettingsTable.userId, account));
    await tx.delete(analyticsPlayerDaysTable).where(eq(analyticsPlayerDaysTable.userId, account));
    await tx.delete(playerProfilesTable).where(eq(playerProfilesTable.userId, account));
    await tx.delete(leaderboardEnrollmentsTable).where(eq(leaderboardEnrollmentsTable.userId, account));
    await removeQuickAccountData(tx, account);
  });
}
