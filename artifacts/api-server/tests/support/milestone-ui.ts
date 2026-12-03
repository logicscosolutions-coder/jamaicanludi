import { db, roomsTable, seatAccountsTable, gameRoundsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { legalMoves, type Game } from "@workspace/ludi-engine";
import { deleteAccountData } from "../../src/lib/account-deletion";

/** Arrange only a disposable test account's own table; moves still use the UI/API. */
export async function arrangeMilestoneMove(code: string, userId: string, kind: "kill" | "heaven") {
  await db.transaction(async tx => {
    const [seat] = await tx.select().from(seatAccountsTable).where(and(
      eq(seatAccountsTable.roomCode, code), eq(seatAccountsTable.userId, userId),
    ));
    const [row] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
    if (!seat || !row || !row.recordRoundId) throw new Error("Expected a real linked, started test table.");
    const game = structuredClone(row.state) as Game;
    if (game.players.length !== 2 || game.players[0].id !== seat.playerId) {
      throw new Error("Refusing to arrange an unrelated table.");
    }
    game.turnIndex = 0;
    game.players[0].pieces = [kind === "kill" ? 5 : 56, -1, -1, -1];
    game.players[1].pieces = [kind === "kill" ? 32 : -1, -1, -1, -1];
    game.dice = [1, 2];
    game.remainingDice = [0];
    game.extraTurn = false;
    game.revision = (game.revision ?? 0) + 1;
    if (!legalMoves(game).some(m => m.piece === 0 && m.dice.join() === "0")) {
      throw new Error("Prepared milestone move is not legal.");
    }
    await tx.update(roomsTable).set({ state: game, updatedAt: new Date() }).where(eq(roomsTable.code, code));
  });
}

export async function cleanupMilestoneData(users: string[], code?: string) {
  for (const user of users) await deleteAccountData(user);
  if (code) {
    await db.delete(gameRoundsTable).where(eq(gameRoundsTable.roomCode, code));
    await db.delete(roomsTable).where(eq(roomsTable.code, code));
  }
}
