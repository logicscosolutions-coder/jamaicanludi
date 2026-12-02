import { db, roomsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { committedCompletions, GameError, type Game } from "@workspace/ludi-engine";
import { cleanSeatLinks, commitRound, requireSeatOwner, type RecordTx } from "./records";
import { roomWriteGuard } from "./account-guard";
import type { MilestoneDelivery } from "./accomplishments";

/** The room snapshot and its official results commit or roll back together. */
export async function mutateRoom(code: string, identity: string, account: string | null, update: (game: Game, tx: RecordTx) => Game | Promise<Game>, forceWrite = false) {
  return db.transaction(async tx => {
    const delivery: MilestoneDelivery = { account, announcements: [] };
    await roomWriteGuard(tx, account);
    const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
    if (!record) throw new GameError("Room not found. Check your invite code.", 404);
    await requireSeatOwner(tx, record.state as Game, identity, account);
    const previousRevision = (record.state as Game).revision ?? 0;
    const before = JSON.stringify(record.state);
    const game = await update(record.state as Game, tx);
    if (JSON.stringify(game) === before && !forceWrite) return { game, completionEvents: [], milestoneAnnouncements: [], roundId: record.recordRoundId };
    const previous = JSON.parse(before) as Game;
    const completionEvents = committedCompletions(previous, game, "online");
    const roundId = await commitRound(tx, previous, game, record.recordRoundId, delivery);
    await cleanSeatLinks(tx, game);
    game.revision = previousRevision + 1;
    await tx.update(roomsTable).set({ state: game, recordRoundId: roundId, updatedAt: new Date() }).where(eq(roomsTable.code, code));
    return { game, completionEvents, milestoneAnnouncements: delivery.announcements, roundId };
  });
}
