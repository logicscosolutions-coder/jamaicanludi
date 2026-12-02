import { and, asc, eq, sql } from "drizzle-orm";
import { db, roomsTable, seatAccountsTable as seats, accomplishmentSharingTable as sharing } from "@workspace/db";
import { GameError, type Game } from "@workspace/ludi-engine";
import type { SharedAccomplishmentPlayer } from "@workspace/api-zod";
import { readAccomplishments } from "./accomplishments";
import type { RecordTx } from "./records";
import { roomWriteGuard } from "./account-guard";

async function linkedRoom(tx: RecordTx, code: string, account: string, write: boolean) {
  await roomWriteGuard(tx, account);
  // Lock order matches room mutations/deletion. No game snapshot is ever changed here.
  const [room] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for(write ? "update" : "share");
  if (!room) throw new GameError("Table not found.", 404);
  const game = room.state as Game;
  const linked = await tx.select().from(seats).where(eq(seats.roomCode, code));
  const active = linked.filter(s => game.players.some(p => p.id === s.playerId && !p.isCpu && !!game.members[p.id] && !game.departed.includes(p.id)));
  const own = active.find(s => s.userId === account);
  if (!own) throw new GameError("Link your own account to a current seat in this table's lobby to compare accomplishments.", 403);
  return { game, active, own };
}

export async function myAccomplishmentRooms(account: string) {
  return db.transaction(async tx => {
    await roomWriteGuard(tx, account);
    const linked = await tx.select({ code: seats.roomCode, playerId: seats.playerId, state: roomsTable.state })
      .from(seats).innerJoin(roomsTable, eq(seats.roomCode, roomsTable.code))
      .where(eq(seats.userId, account)).orderBy(asc(seats.roomCode));
    return { codes: linked.filter(s => {
      const g = s.state as Game;
      return g.players.some(p => p.id === s.playerId && !p.isCpu && !!g.members[p.id] && !g.departed.includes(p.id));
    }).map(s => s.code) };
  });
}

export async function setRoomSharing(code: string, account: string, enabled: boolean) {
  return db.transaction(async tx => {
    await sharingWriteGuard(tx, account);
    const { own } = await linkedRoom(tx, code, account, true);
    if (enabled) {
      await tx.insert(sharing).values({ roomCode: code, userId: account, playerId: own.playerId }).onConflictDoNothing();
    } else {
      await tx.delete(sharing).where(and(eq(sharing.roomCode, code), eq(sharing.userId, account)));
    }
    return { enabled };
  });
}

/** Barrier -> account consent lock -> room lock, never the reverse.
 * Separate from progress locks, which room mutations acquire AFTER the room lock.
 */
async function sharingWriteGuard(tx: RecordTx, account: string) {
  await roomWriteGuard(tx, account);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${account}, 74321869))`);
}

export async function revokeAllSharing(account: string) {
  await db.transaction(async tx => {
    await sharingWriteGuard(tx, account);
    // Includes every existing consent, not just tables currently listed in the UI.
    await tx.delete(sharing).where(eq(sharing.userId, account));
  });
}

export async function roomAccomplishments(code: string, account: string) {
  return db.transaction(async tx => {
    const { game, active } = await linkedRoom(tx, code, account, false);
    const consent = await tx.select().from(sharing).where(eq(sharing.roomCode, code));
    const optedIn = active.filter(s => consent.some(c => c.userId === s.userId && c.playerId === s.playerId));
    const players: SharedAccomplishmentPlayer[] = [];
    // Only read private progress for consenting current humans, then explicitly allowlist fields.
    for (const seat of optedIn) {
      const player = game.players.find(p => p.id === seat.playerId)!;
      const a = await readAccomplishments(tx, seat.userId);
      players.push({
        displayName: player.name, color: player.color,
        milestones: a.milestones.filter(m => m.earnedAt).map(m => ({ id: m.id, title: m.title })),
        bestWins: a.streaks.bestWins, bestDays: a.streaks.bestDays,
      });
    }
    return {
      sharingEnabled: optedIn.some(s => s.userId === account),
      hasCpu: game.players.some(p => !!p.isCpu),
      includesCpuTables: true,
      players,
    };
  });
}
