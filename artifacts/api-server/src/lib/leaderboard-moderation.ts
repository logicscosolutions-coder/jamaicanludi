import { db, leaderboardEnrollmentsTable as ludi, draftLeaderboardEnrollmentsTable as draughts } from "@workspace/db";
import { desc, eq } from "drizzle-orm";

const boards = { ludi, draughts };

export async function listPublicNames() {
  const rows = await Promise.all((["ludi", "draughts"] as const).map(async board => {
    const table = boards[board];
    const found = await db.select({ name: table.alias }).from(table).orderBy(desc(table.consentAt)).limit(500);
    return found.map(({ name }) => ({ board, name }));
  }));
  return rows.flat();
}

/** Takes the public entry down only; the player's private records stay. */
export async function removePublicName(board: keyof typeof boards, name: string) {
  const table = boards[board];
  await db.delete(table).where(eq(table.alias, name));
}
