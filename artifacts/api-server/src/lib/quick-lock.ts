import { sql } from "drizzle-orm";
import type { RecordTx } from "./records";
import { GameError, type Game } from "@workspace/ludi-engine";

// Ordering: account deletion shared barrier -> matchmaking gate -> room rows.
// This deliberately serializes public-mode writes across API instances.
export async function lockQuick(tx: RecordTx) {
  await tx.execute(sql`select pg_advisory_xact_lock(648732902)`);
}
export function guardQuickAction(game: Game, type: string) {
  if (game.mode === "quick" && !["roll", "move", "game_tick", "cpu_tick", "leave"].includes(type)) {
    throw new GameError("Quick Match has four human seats and fixed settings. Use matching again for a new game.", 403);
  }
}
