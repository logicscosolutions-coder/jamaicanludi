import { db, roomsTable, quickEntriesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { committedStarts, committedCompletions, GameError, playerFor, type Game } from "@workspace/ludi-engine";
import { cleanSeatLinks, commitRound, findOwnedSeat, requireSeatOwner, type RecordTx } from "./records";
import { roomWriteGuard } from "./account-guard";
import type { MilestoneDelivery } from "./accomplishments";
import { recordAdultMove } from "./player-activity";
import { lockQuick } from "./quick-lock";
import { ownQuickSeat } from "./quick-store";
import { isPlayableRoom, UNSUPPORTED_ROOM_MESSAGE } from "./room-support";

/** The room snapshot and its official results commit or roll back together. */
export async function mutateRoom(code: string, identity: string, account: string | null, update: (game: Game, tx: RecordTx) => Game | Promise<Game>, forceWrite = false, trackMove = false, onAnalyticsError?: () => void) {
  return db.transaction(async tx => {
    const delivery: MilestoneDelivery = { account, announcements: [] };
    await roomWriteGuard(tx, account);
    const [mode] = await tx.select({ state: roomsTable.state }).from(roomsTable).where(eq(roomsTable.code, code));
    if ((mode?.state as Game | undefined)?.mode === "quick") await lockQuick(tx);
    const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
    if (!record) throw new GameError("Room not found. Check your invite code.", 404);
    if ((record.state as Game).mode === "quick") await ownQuickSeat(tx, identity, account, code);
    const state = record.state as Game;
    if (!isPlayableRoom(state.mode, state.capacity, state.players.length)) {
      throw new GameError(UNSUPPORTED_ROOM_MESSAGE, 410);
    }
    await requireSeatOwner(tx, state, identity, account);
    // If a signed-in seat owner returns on a new browser cookie, rebind their seat to this browser.
    if (!playerFor(state, identity) && account) {
      const owned = await findOwnedSeat(tx, state, account);
      if (owned) {
        state.members[owned.id] = identity;
      }
    }
    const previousRevision = state.revision ?? 0;
    const before = JSON.stringify(state);
    const game = await update(state, tx);
    if (JSON.stringify(game) === before && !forceWrite) return { game, completionEvents: [], milestoneAnnouncements: [], roundId: record.recordRoundId };
    const previous = JSON.parse(before) as Game;
    const completionEvents = [
      ...committedStarts(previous, game, "online"),
      ...committedCompletions(previous, game, "online"),
    ];
    const roundId = await commitRound(tx, previous, game, record.recordRoundId, delivery);
    await cleanSeatLinks(tx, game);
    if (game.mode === "quick" && !playerFor(game, identity)) {
      await tx.delete(quickEntriesTable).where(eq(quickEntriesTable.identity, identity));
    }
    game.revision = previousRevision + 1;
    const previousActor = trackMove ? playerFor(previous, identity) : undefined;
    const movedActor = trackMove ? playerFor(game, identity) : undefined;
    if (previous.status === "playing" && previousActor && movedActor
        && JSON.stringify(previousActor.pieces) !== JSON.stringify(movedActor.pieces)) {
      // Roll back only optional analytics on failure, not the player's move.
      try { await tx.transaction(activityTx => recordAdultMove(activityTx, game, identity, account, roundId)); }
      catch { onAnalyticsError?.(); }
    }
    await tx.update(roomsTable).set({ state: game, recordRoundId: roundId, updatedAt: new Date() }).where(eq(roomsTable.code, code));
    return { game, completionEvents, milestoneAnnouncements: delivery.announcements, roundId };
  });
}
