import { randomUUID } from "node:crypto";
import { and, eq, notInArray } from "drizzle-orm";
import {
  db,
  draftGameRoundsTable as rounds,
  draftRoundResultsTable as results,
  roomsTable,
  seatAccountsTable as seats,
} from "@workspace/db";
import { DraftError, publicDraftRoom, type DraftGame, type DraftSide } from "@workspace/ludi-engine/draft";
import type { RecordTx } from "./records";
import { commitDraftAccomplishments } from "./draft-accomplishments";

export type DraftRecordingStatus = "signed_out" | "guest" | "linked" | "recording" | "next_round" | "different_account";
export type DraftMilestoneAnnouncement = { id: string; earnedAt: string; title: string };
export type DraftRoomResponse = ReturnType<typeof publicDraftRoom> & {
  recordingStatus: DraftRecordingStatus;
  milestoneAnnouncements?: DraftMilestoneAnnouncement[];
};

export const draftRoomKey = (code: string) => `DRAFT:${code.trim().toUpperCase()}`;

async function seatOwner(store: RecordTx | typeof db, roomCode: string, playerId: string) {
  const [row] = await store.select().from(seats).where(and(eq(seats.roomCode, roomCode), eq(seats.playerId, playerId)));
  return row?.userId;
}

export async function requireDraftSeatOwner(tx: RecordTx, game: DraftGame, identity: string, account: string | null) {
  const player = game.players.find(p => game.members[p.id] === identity);
  if (!player) return;
  const owner = await seatOwner(tx, draftRoomKey(game.code), player.id);
  if (owner && owner !== account) {
    throw new DraftError("This browser's seat is linked to a different account. Sign back into its original account to play.", 403);
  }
}

export async function linkDraftSeat(tx: RecordTx, game: DraftGame, identity: string, account: string) {
  if (game.status !== "lobby") throw new DraftError("A running Draughts game cannot be claimed. Link your seat in the next lobby.", 409);
  const player = game.players.find(p => game.members[p.id] === identity);
  if (!player || player.isCpu) throw new DraftError("Join this lobby in your own browser before linking your seat.", 403);
  const roomCode = draftRoomKey(game.code);
  const owner = await seatOwner(tx, roomCode, player.id);
  if (owner === account) return;
  if (owner) throw new DraftError("This seat is already linked to another account.", 403);
  const [other] = await tx.select().from(seats).where(and(eq(seats.roomCode, roomCode), eq(seats.userId, account)));
  if (other) throw new DraftError("Your account already has a seat at this table. Use that seat's original browser.", 409);
  await tx.insert(seats).values({ roomCode, playerId: player.id, userId: account });
}

export async function draftRoomView(game: DraftGame, identity: string, account: string | null, roundId: string | null): Promise<DraftRoomResponse> {
  const player = game.players.find(p => game.members[p.id] === identity);
  const owner = player ? await seatOwner(db, draftRoomKey(game.code), player.id) : undefined;
  const allowed = !owner || owner === account;
  let recordingStatus: DraftRecordingStatus;
  if (!allowed) recordingStatus = "different_account";
  else if (!account) recordingStatus = "signed_out";
  else if (game.status === "lobby") recordingStatus = owner === account ? "linked" : "guest";
  else if (roundId && player) {
    const [frozen] = await db.select({ userId: results.userId }).from(results)
      .where(and(eq(results.roundId, roundId), eq(results.playerId, player.id)));
    recordingStatus = frozen?.userId === account ? "recording" : "next_round";
  } else recordingStatus = "next_round";
  return { ...publicDraftRoom(game, allowed ? identity : null), recordingStatus };
}

function startOfRound(before: DraftGame, after: DraftGame) {
  return before.status !== "playing" && after.status === "playing";
}

export async function recordDraftRoundStart(tx: RecordTx, game: DraftGame): Promise<string> {
  const id = randomUUID();
  const roomCode = draftRoomKey(game.code);
  await tx.insert(rounds).values({ id, roomCode, finished: false });
  const linked = await tx.select().from(seats).where(eq(seats.roomCode, roomCode));
  await tx.insert(results).values(game.players.map(p => ({
    roundId: id,
    playerId: p.id,
    userId: p.isCpu ? null : linked.find(s => s.playerId === p.id)?.userId ?? null,
    displayName: p.name,
    side: p.side,
    result: "unfinished",
  })));
  return id;
}

function resultForSide(game: DraftGame, side: DraftSide): string {
  if (game.drawReason === "expired") return "unfinished";
  if (game.drawReason) return "draw";
  if (game.winReason === "forfeit") return game.winner === side ? "forfeit_win" : "forfeited";
  if (!game.winner) return "unfinished";
  return game.winner === side ? "win" : "loss";
}

export async function finalizeDraftRound(tx: RecordTx, before: DraftGame, after: DraftGame, roundId: string | null, now: Date) {
  if (!roundId || before.status !== "playing" || after.status !== "finished") return;
  for (const player of after.players) {
    await tx.update(results).set({
      result: resultForSide(after, player.side),
      securedAt: now,
      displayName: player.name,
    }).where(and(eq(results.roundId, roundId), eq(results.playerId, player.id)));
  }
  await tx.update(rounds).set({ finished: true, endedAt: now }).where(eq(rounds.id, roundId));
}

export async function commitDraftRoundAction(
  tx: RecordTx,
  before: DraftGame,
  after: DraftGame,
  roundId: string | null,
  actionType: string,
  identity: string,
  account: string | null,
  now: Date,
): Promise<DraftMilestoneAnnouncement[]> {
  if (!roundId || (actionType !== "move" && !(before.status === "playing" && after.status === "finished"))) return [];
  const actor = before.players.find(p => before.members[p.id] === identity);
  if (!actor) return [];
  const frozen = await tx.select({ userId: results.userId }).from(results)
    .where(and(eq(results.roundId, roundId), eq(results.playerId, actor.id)));
  const owner = frozen[0]?.userId ?? null;
  if (owner && account && owner !== account) return [];
  return commitDraftAccomplishments(tx, before, after, roundId, actor.id, actionType, owner, now);
}

export async function cleanupDraftSeatLinks(tx: RecordTx, game: DraftGame) {
  const activeIds = game.players.map(p => p.id);
  await tx.delete(seats).where(activeIds.length
    ? and(eq(seats.roomCode, draftRoomKey(game.code)), notInArray(seats.playerId, activeIds))
    : eq(seats.roomCode, draftRoomKey(game.code)));
}

export async function recordDraftTransition(
  tx: RecordTx,
  before: DraftGame,
  after: DraftGame,
  currentRoundId: string | null,
  actionType: string,
  identity: string,
  account: string | null,
  now = new Date(),
) {
  let roundId = currentRoundId;
  if (startOfRound(before, after)) roundId = await recordDraftRoundStart(tx, after);
  await finalizeDraftRound(tx, before, after, roundId, now);
  const milestoneAnnouncements = await commitDraftRoundAction(tx, before, after, roundId, actionType, identity, account, now);
  if (after.status === "lobby" && before.players.length !== after.players.length) await cleanupDraftSeatLinks(tx, after);
  return { roundId, milestoneAnnouncements };
}


