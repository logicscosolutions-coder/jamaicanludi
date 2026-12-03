import {
  db, analyticsPresenceTable as presence, analyticsPlayerDaysTable as days,
  playerProfilesTable as profiles, roundResultsTable as results,
} from "@workspace/db";
import { and, eq, lt, sql } from "drizzle-orm";
import { playerFor, type Game } from "@workspace/ludi-engine";
import type { RecordTx } from "./records";
import { adultAgeBands, jamaicaDay, presenceToken } from "./analytics-model";

/** Must run inside the room's existing guarded transaction, only for moves. */
export async function recordAdultMove(tx: RecordTx, game: Game, identity: string, account: string | null, roundId: string | null) {
  if (!account || !roundId) return;
  const player = playerFor(game, identity);
  if (!player || player.isCpu) return;
  const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, account)).for("share");
  if (!profile?.usageConsent || !(adultAgeBands as readonly string[]).includes(profile.ageBand)) return;
  const [attribution] = await tx.select({ id: results.playerId }).from(results).where(and(
    eq(results.roundId, roundId), eq(results.playerId, player.id), eq(results.userId, account),
  ));
  if (!attribution) return;
  await tx.insert(days).values({ userId: account, day: jamaicaDay(), moves: 1, lastPlayedAt: new Date() })
    .onConflictDoUpdate({
      target: [days.userId, days.day],
      set: { moves: sql`${days.moves} + 1`, lastPlayedAt: new Date() },
    });
}

/** Bounded operational presence: no named or account-linked behavior history.
 * Expired records are discarded on writes and admin reads, never returned. */
export async function recordTablePresence(game: Game, identity: string, onError?: () => void) {
  const player = playerFor(game, identity);
  if (!player || player.isCpu) return;
  try {
    await db.transaction(async tx => {
      const now = new Date();
      await tx.delete(presence).where(lt(presence.seenAt, new Date(now.getTime() - 120_000)));
      await tx.insert(presence).values({
        token: presenceToken(identity, now), roomCode: game.code, status: game.status, seenAt: now,
      }).onConflictDoUpdate({
        target: presence.token, set: { roomCode: game.code, status: game.status, seenAt: now },
      });
    });
  } catch {
    // Deliberately no credentials, account IDs, room IDs or raw DB error here.
    onError?.();
  }
}
