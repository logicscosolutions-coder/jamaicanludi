import {
  db, deletedAccountsTable, roomsTable, seatAccountsTable as seats,
  roundResultsTable as results, gameRoundsTable as rounds,
  draftGameRoundsTable, draftRoundResultsTable, draftMilestoneActionsTable,
  draftMilestoneDaysTable, draftMilestoneAwardsTable, draftLeaderboardEnrollmentsTable,
} from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { applyAction, playerFor, type Game } from "@workspace/ludi-engine";
import { applyDraftAction, type DraftGame } from "@workspace/ludi-engine/draft";
import { accountHash } from "./account-guard";
import { commitRound, cleanSeatLinks } from "./records";
import { cleanupDraftSeatLinks } from "./draft-records";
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
    const draftHistoric = await tx.select({ code: draftGameRoundsTable.roomCode, playerId: draftRoundResultsTable.playerId })
      .from(draftRoundResultsTable).innerJoin(draftGameRoundsTable, eq(draftGameRoundsTable.id, draftRoundResultsTable.roundId))
      .where(eq(draftRoundResultsTable.userId, account));
    const historic = await tx.select({ code: rounds.roomCode, playerId: results.playerId }).from(results)
      .innerJoin(rounds, eq(rounds.id, results.roundId)).where(eq(results.userId, account));
    const owned = new Map<string, Set<string>>();
    for (const link of [...links.filter(link => !link.code.startsWith("DRAFT:")), ...historic]) {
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
    const draftOwned = new Map<string, Set<string>>();
    for (const link of [...links.filter(link => link.code.startsWith("DRAFT:")), ...draftHistoric]) {
      if (!draftOwned.has(link.code)) draftOwned.set(link.code, new Set());
      draftOwned.get(link.code)!.add(link.playerId);
    }
    for (const [code, ids] of [...draftOwned].sort(([a], [b]) => a.localeCompare(b))) {
      const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
      if (!record) continue;
      const before = structuredClone(record.state) as DraftGame;
      const game = structuredClone(before);
      for (const id of ids) {
        const player = game.players.find(p => p.id === id);
        if (!player) continue;
        player.name = "Deleted player";
        const identity = game.members[id];
        if (identity && game.status === "playing") applyDraftAction(game, identity, { type: "leave" });
        if (game.status === "finished" && game.hostId === id) {
          const remaining = game.players.find(candidate => candidate.id !== id);
          if (remaining) game.hostId = remaining.id;
        }
        delete game.members[id];
      }
      game.events = [{
        id: randomUUID(),
        at: Date.now(),
        text: "A player deleted their account. Earlier table messages were cleared for privacy.",
      }];
      game.revision = (before.revision ?? 0) + 1;
      game.updatedAt = Date.now();
      await cleanupDraftSeatLinks(tx, game);
      await tx.delete(seats).where(and(eq(seats.roomCode, code), eq(seats.userId, account)));
      const roundId = record.recordRoundId;
      if (roundId && before.status === "playing" && game.status === "finished") {
        for (const player of game.players) {
          const result = game.drawReason ? "draw"
            : game.winReason === "forfeit" ? (game.winner === player.side ? "forfeit_win" : "forfeited")
              : game.winner === player.side ? "win" : "loss";
          await tx.update(draftRoundResultsTable).set({
            result,
            securedAt: new Date(),
            ...(ids.has(player.id) ? { userId: null, displayName: "Deleted player" } : {}),
          }).where(and(eq(draftRoundResultsTable.roundId, roundId), eq(draftRoundResultsTable.playerId, player.id)));
        }
        await tx.update(draftGameRoundsTable).set({ finished: true, endedAt: new Date() }).where(eq(draftGameRoundsTable.id, roundId));
      }
      await tx.update(roomsTable).set({ state: game, updatedAt: new Date() }).where(eq(roomsTable.code, code));
    }
    await tx.update(results).set({ userId: null, displayName: "Deleted player" }).where(eq(results.userId, account));
    await tx.update(draftRoundResultsTable).set({ userId: null, displayName: "Deleted player" }).where(eq(draftRoundResultsTable.userId, account));
    await tx.delete(seats).where(eq(seats.userId, account));
    await tx.delete(milestoneMovesTable).where(eq(milestoneMovesTable.userId, account));
    await tx.delete(milestoneDaysTable).where(eq(milestoneDaysTable.userId, account));
    await tx.delete(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, account));
    await tx.delete(accountSettingsTable).where(eq(accountSettingsTable.userId, account));
    await tx.delete(analyticsPlayerDaysTable).where(eq(analyticsPlayerDaysTable.userId, account));
    await tx.delete(playerProfilesTable).where(eq(playerProfilesTable.userId, account));
    await tx.delete(leaderboardEnrollmentsTable).where(eq(leaderboardEnrollmentsTable.userId, account));
    await tx.delete(draftMilestoneActionsTable).where(eq(draftMilestoneActionsTable.userId, account));
    await tx.delete(draftMilestoneDaysTable).where(eq(draftMilestoneDaysTable.userId, account));
    await tx.delete(draftMilestoneAwardsTable).where(eq(draftMilestoneAwardsTable.userId, account));
    await tx.delete(draftLeaderboardEnrollmentsTable).where(eq(draftLeaderboardEnrollmentsTable.userId, account));
    await removeQuickAccountData(tx, account);
  });
}
