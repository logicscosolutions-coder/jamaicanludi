import { and, eq, lt } from "drizzle-orm";
import { db, roomsTable, gameRoundsTable as rounds, roundResultsTable as results } from "@workspace/db";
import { endEarly, type Game } from "@workspace/ludi-engine";
import { expireDraftGame, type DraftGame } from "@workspace/ludi-engine/draft";
import { draftRoomKey, finalizeDraftRound } from "./draft-records";
import { roomWriteGuard } from "./account-guard";
import { commitRound } from "./records";

export const IDLE_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Ends a private game nobody has touched for a week. Runs when somebody next
 * looks, so it needs no background job.
 */
export async function endIfIdle(code: string, now = new Date()) {
  const cutoff = new Date(now.getTime() - IDLE_LIMIT_MS);
  const [stale] = await db.select({ code: roomsTable.code }).from(roomsTable)
    .where(and(eq(roomsTable.code, code), lt(roomsTable.updatedAt, cutoff)));
  if (!stale) return;
  await db.transaction(async tx => {
    await roomWriteGuard(tx, null);
    const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
    const game = record?.state as Game | undefined;
    if (!record || !game || record.updatedAt >= cutoff || game.status !== "playing" || game.mode === "quick") return;
    const before = structuredClone(game);
    endEarly(game, "No one played for a week, so the game ended. Places are ranked by board progress.");
    const roundId = await commitRound(tx, before, game, record.recordRoundId);
    game.revision = (before.revision ?? 0) + 1;
    await tx.update(roomsTable).set({ state: game, recordRoundId: roundId, updatedAt: now }).where(eq(roomsTable.code, code));
  });
}

/** The same one-week rule for Draughts. */
export async function endIdleDraft(code: string, now = new Date()) {
  const key = draftRoomKey(code);
  const cutoff = new Date(now.getTime() - IDLE_LIMIT_MS);
  const [stale] = await db.select({ code: roomsTable.code }).from(roomsTable)
    .where(and(eq(roomsTable.code, key), lt(roomsTable.updatedAt, cutoff)));
  if (!stale) return;
  await db.transaction(async tx => {
    await roomWriteGuard(tx, null);
    const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, key)).for("update");
    const game = record?.state as DraftGame | undefined;
    if (!record || !game || record.updatedAt >= cutoff || game.status !== "playing") return;
    const before = structuredClone(game);
    expireDraftGame(game, now.getTime());
    await finalizeDraftRound(tx, before, game, record.recordRoundId, now);
    await tx.update(roomsTable).set({ state: game, updatedAt: now }).where(eq(roomsTable.code, key));
  });
}

/** So a signed-in player's unfinished list does not keep week-old games. */
export async function endIdleRoomsFor(account: string) {
  const open = await db.select({ code: rounds.roomCode }).from(results)
    .innerJoin(rounds, eq(rounds.id, results.roundId))
    .innerJoin(roomsTable, and(eq(roomsTable.code, rounds.roomCode), eq(roomsTable.recordRoundId, rounds.id)))
    .where(and(eq(results.userId, account), eq(rounds.finished, false),
      lt(roomsTable.updatedAt, new Date(Date.now() - IDLE_LIMIT_MS))));
  for (const { code } of open) await endIfIdle(code);
}
