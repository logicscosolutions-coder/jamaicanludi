import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, notInArray, sql } from "drizzle-orm";
import { db, gameRoundsTable as rounds, roundResultsTable as results, seatAccountsTable as seats, accomplishmentSharingTable as sharing } from "@workspace/db";
import { GameError, playerFor, publicGame, type Game } from "@workspace/ludi-engine";
import { GetRoomResponse, GetMyRecordResponse } from "@workspace/api-zod";
import { achievementProgress, personalOutcomes, seatAccessAllowed } from "./record-model";
import { commitAccomplishments, type MilestoneDelivery } from "./accomplishments";
import { decodeRecordCursor, encodeRecordCursor } from "./record-cursor";
import { countSpectators, isSeatOnline, removeSpectatorPresence, touchSeatPresence, touchSpectatorPresence } from "./room-presence";

export type RecordTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function seatOwner(store: RecordTx | typeof db, code: string, playerId: string) {
  const [row] = await store.select().from(seats).where(and(eq(seats.roomCode, code), eq(seats.playerId, playerId)));
  return row?.userId;
}

/** Find an active, non-departed human seat owned by this signed-in account in this room. */
export async function findOwnedSeat(store: RecordTx | typeof db, game: Game, account: string | null) {
  if (!account) return undefined;
  const [row] = await store.select().from(seats).where(and(eq(seats.roomCode, game.code), eq(seats.userId, account)));
  if (!row) return undefined;
  return game.players.find(p => p.id === row.playerId && !p.isCpu && !game.departed.includes(p.id));
}

export async function requireSeatOwner(tx: RecordTx, game: Game, identity: string, account: string | null) {
  const player = playerFor(game, identity);
  if (player && !seatAccessAllowed(await seatOwner(tx, game.code, player.id), account)) {
    throw new GameError("This browser's seat is linked to a different account. Sign back into its original account to play.", 403);
  }
}

export async function linkSeat(tx: RecordTx, game: Game, identity: string, account: string) {
  if (game.status !== "lobby") throw new GameError("A running round cannot be claimed. Link your seat in the next lobby.");
  const player = playerFor(game, identity);
  if (!player || player.isCpu) throw new GameError("Join this lobby in your own browser before linking a seat.", 403);
  const owner = await seatOwner(tx, game.code, player.id);
  if (owner === account) return;
  if (owner) throw new GameError("This seat is already linked to another account.", 403);
  const [other] = await tx.select().from(seats).where(and(eq(seats.roomCode, game.code), eq(seats.userId, account)));
  if (other) throw new GameError("Your account already has a seat at this table. Use that seat's original browser.", 409);
  await tx.insert(seats).values({ roomCode: game.code, playerId: player.id, userId: account });
}

/** Called ONLY under the room's row lock, in the SAME transaction as the move. */
export async function commitRound(tx: RecordTx, before: Game, after: Game, roundId: string | null, delivery?: MilestoneDelivery): Promise<string | null> {
  const now = new Date();
  if (before.status === "lobby" && after.status === "playing") {
    const id = randomUUID();
    const linked = await tx.select().from(seats).where(eq(seats.roomCode, after.code));
    await tx.insert(rounds).values({
      id, roomCode: after.code, playerCount: after.players.length,
      hasCpu: after.players.some(p => !!p.isCpu), startedAt: now,
    });
    await tx.insert(results).values(after.players.map(p => ({
      roundId: id, playerId: p.id,
      userId: p.isCpu ? null : linked.find(s => s.playerId === p.id)?.userId ?? null,
      displayName: p.name, color: p.color, finishKind: "unfinished",
    })));
    return id;
  }
  if (after.status === "lobby") return null;
  // Legacy games are deliberately not backfilled, even after somebody signs in.
  if (!roundId || before.status !== "playing") return roundId;
  const oldOutcomes = personalOutcomes(before);
  for (const outcome of personalOutcomes(after)) {
    const old = oldOutcomes.find(o => o.playerId === outcome.playerId);
    if (old?.place === outcome.place && old.finishKind === outcome.finishKind) continue;
    await tx.update(results).set({
      place: outcome.place, finishKind: outcome.finishKind,
      securedAt: outcome.finishKind === "unfinished" ? null : sql`coalesce(${results.securedAt}, ${now})`,
    }).where(and(eq(results.roundId, roundId), eq(results.playerId, outcome.playerId)));
  }
  if (after.status === "finished") {
    await tx.update(rounds).set({ finished: true, endedAt: now }).where(eq(rounds.id, roundId));
  }
  await commitAccomplishments(tx, before, after, roundId, now, delivery);
  return roundId;
}

export async function cleanSeatLinks(tx: RecordTx, game: Game) {
  // Departed seats can remain in rankings, but must never keep comparison consent.
  const activeIds = game.players.filter(p => !p.isCpu && !game.departed.includes(p.id) && game.members[p.id]).map(p => p.id);
  await tx.delete(sharing).where(activeIds.length
    ? and(eq(sharing.roomCode, game.code), notInArray(sharing.playerId, activeIds))
    : eq(sharing.roomCode, game.code));
  await tx.delete(seats).where(game.players.length
    ? and(eq(seats.roomCode, game.code), notInArray(seats.playerId, game.players.map(p => p.id)))
    : eq(seats.roomCode, game.code));
}

/** Viewer-specific eligibility; account IDs and frozen attribution stay private. */
export async function roomView(game: Game, identity: string, account: string | null, roundId: string | null) {
  const cookiePlayer = playerFor(game, identity);
  let player = cookiePlayer;
  let effectiveIdentity = identity;
  let owner = cookiePlayer ? await seatOwner(db, game.code, cookiePlayer.id) : undefined;

  // If a signed-in player returns from another browser/device (or after cookies cleared),
  // automatically reconnect them to their own verified seat.
  if (!cookiePlayer && account) {
    const owned = await findOwnedSeat(db, game, account);
    if (owned && game.members[owned.id]) {
      player = owned;
      effectiveIdentity = game.members[owned.id];
      owner = account;
    }
  }

  let recordingStatus: "signed_out" | "guest" | "linked" | "recording" | "next_round" | "different_account";
  const allowed = seatAccessAllowed(owner, account);
  if (allowed && player) {
    touchSeatPresence(game.code, player.id);
    removeSpectatorPresence(game.code, identity);
  } else if (game.mode !== "quick") {
    touchSpectatorPresence(game.code, identity);
  }
  if (!allowed) recordingStatus = "different_account";
  else if (!account) recordingStatus = "signed_out";
  else if (game.status === "lobby") recordingStatus = owner === account ? "linked" : "guest";
  else {
    const [frozen] = player && roundId
      ? await db.select({ userId: results.userId }).from(results).where(and(eq(results.roundId, roundId), eq(results.playerId, player.id)))
      : [];
    recordingStatus = frozen?.userId === account ? "recording" : "next_round";
  }
  const view = publicGame(game, allowed ? effectiveIdentity : "");
  const playersWithPresence = view.players.map(p => ({
    ...p,
    online: p.isCpu ? true : isSeatOnline(game.code, p.id),
  }));
  const spectatorCount = game.mode === "quick" ? 0 : countSpectators(game.code);
  return GetRoomResponse.parse({ ...view, players: playersWithPresence, recordingStatus, spectatorCount });
}

export async function myRecord(account: string, cursor?: string) {
  const anchor = decodeRecordCursor(cursor);
  return db.transaction(tx => readRecord(tx, account, anchor), { isolationLevel: "repeatable read", accessMode: "read only" });
}

async function readRecord(tx: RecordTx, account: string, anchor: string | null) {
  if (anchor) {
    const [owned] = await tx.select({ id: results.roundId }).from(results)
      .where(and(eq(results.userId, account), eq(results.roundId, anchor))).limit(1);
    if (!owned) throw new GameError("This results cursor is no longer valid. Reload My Record to start again.", 400);
  }
  const [summary] = await tx.select({
    matchesPlayed: sql<number>`count(*)::int`,
    normalWins: sql<number>`count(*) filter (where ${results.finishKind} = 'home' and ${results.place} = 1)::int`,
    podiumFinishes: sql<number>`count(*) filter (where ${results.finishKind} = 'home' and ${results.place} <= 3)::int`,
    completedFinishes: sql<number>`count(*) filter (where ${results.finishKind} = 'home')::int`,
    forfeitWins: sql<number>`count(*) filter (where ${results.finishKind} = 'forfeit-win')::int`,
    unfinishedMatches: sql<number>`count(*) filter (where ${results.finishKind} = 'unfinished')::int`,
  }).from(results).where(eq(results.userId, account));
  if (!summary) throw new Error("Account summary was not returned.");
  const recent = await tx.select({
    roundId: rounds.id, roomCode: rounds.roomCode, startedAt: rounds.startedAt,
    securedAt: results.securedAt, playerCount: rounds.playerCount, hasCpu: rounds.hasCpu,
    tableFinished: rounds.finished, place: results.place, finishKind: results.finishKind,
    displayName: results.displayName, color: results.color,
  }).from(results).innerJoin(rounds, eq(rounds.id, results.roundId))
    // Keep timestamp precision in PostgreSQL, not a millisecond JS Date.
    // Finishing a live round never moves its immutable (startedAt, id) position.
    .where(and(eq(results.userId, account), anchor
      ? sql`(${rounds.startedAt}, ${rounds.id}) < (select ${rounds.startedAt}, ${rounds.id} from ${rounds} where ${rounds.id} = ${anchor})`
      : undefined)).orderBy(desc(rounds.startedAt), desc(rounds.id)).limit(31);
  const page = recent.slice(0, 30);
  const finishDates = await tx.select({ at: results.securedAt }).from(results)
    .where(and(eq(results.userId, account), eq(results.finishKind, "home")))
    .orderBy(asc(results.securedAt), asc(results.roundId)).limit(10);
  const winDates = await tx.select({ at: results.securedAt }).from(results)
    .where(and(eq(results.userId, account), eq(results.finishKind, "home"), eq(results.place, 1)))
    .orderBy(asc(results.securedAt), asc(results.roundId)).limit(5);
  const allDates = finishDates.flatMap(r => r.at ? [r.at] : []);
  const wins = winDates.flatMap(r => r.at ? [r.at] : []);
  return GetMyRecordResponse.parse({
    summary, achievements: achievementProgress(summary.normalWins, summary.completedFinishes, wins, allDates),
    recentResults: page.map(r => ({ ...r, startedAt: r.startedAt.toISOString(), securedAt: r.securedAt?.toISOString() ?? null })),
    nextCursor: recent.length > 30 ? encodeRecordCursor(page[page.length - 1].roundId) : null,
  });
}
