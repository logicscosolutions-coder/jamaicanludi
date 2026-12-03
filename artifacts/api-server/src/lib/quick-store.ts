import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db, roomsTable as rooms, quickEntriesTable as entries, quickRelationsTable as relations } from "@workspace/db";
import { applyAction, createGame, join, GameError, QUICK_AVATARS, type Game } from "@workspace/ludi-engine";
import type { QuickEntryInput } from "@workspace/api-zod";
import { roomWriteGuard } from "./account-guard";
import { cleanSeatLinks, commitRound, linkSeat, type RecordTx } from "./records";
import { lockQuick } from "./quick-lock";
import { QUICK_COUNTDOWN_MS, QUICK_LEASE_MS, quickActor, quickAliases, quickEnabled } from "./quick-identity";
import { takeQuickRate } from "./quick-rate";

export async function quickTransaction<T>(account: string | null, work: (tx: RecordTx) => Promise<T>) {
  return db.transaction(async tx => {
    await roomWriteGuard(tx, account);
    await lockQuick(tx);
    return work(tx);
  });
}

export async function ownQuickSeat(store: RecordTx | typeof db, identity: string, account: string | null, code?: string) {
  const [entry] = await store.select().from(entries).where(eq(entries.identity, identity));
  if (!entry || (code && entry.roomCode !== code)) throw new GameError("Use your original Quick Match seat to open this table.", 403);
  if (entry.userId && entry.userId !== account) throw new GameError("This matched seat belongs to a different account. Return to its original account.", 403);
  const [room] = await store.select().from(rooms).where(eq(rooms.code, entry.roomCode));
  const game = room?.state as Game | undefined;
  if (!room || !game || game.mode !== "quick" || game.members[entry.playerId] !== identity
      || game.departed.includes(entry.playerId)) throw new GameError("You no longer have an assigned seat at this table.", 403);
  return { entry, room, game };
}

async function saveGame(tx: RecordTx, before: Game, game: Game, roundId: string | null, now: Date) {
  if (JSON.stringify(before) === JSON.stringify(game)) return;
  const nextRound = await commitRound(tx, before, game, roundId);
  await cleanSeatLinks(tx, game);
  game.revision = (before.revision ?? 0) + 1;
  await tx.update(rooms).set({ state: game, recordRoundId: nextRound, updatedAt: now }).where(eq(rooms.code, game.code));
}

/** Only call under the shared deletion barrier and global public-write gate. */
export async function reconcileQuick(tx: RecordTx, now = new Date()) {
  const deadlineWork = quickEnabled()
    ? sql`(jsonb_array_length(${rooms.state}->'players')=4 and
        (${rooms.state}->>'quickStartAt' is null or (${rooms.state}->>'quickStartAt')::timestamptz <= ${now}))
        or (jsonb_array_length(${rooms.state}->'players')<>4 and ${rooms.state}->>'quickStartAt' is not null)`
    : sql`${rooms.state}->>'quickStartAt' is not null`;
  const pending = await tx.select().from(rooms).where(sql`${rooms.state}->>'mode' = 'quick' and ${rooms.state}->>'status' = 'lobby' and
    (jsonb_array_length(${rooms.state}->'players')=0 or exists
      (select 1 from loodie_quick_entries e where e.room_code=${rooms.code} and e.lease_until<=${now})
      or (${deadlineWork}))`)
    .orderBy(asc(rooms.code)).limit(200).for("update");
  for (const room of pending) {
    const before = structuredClone(room.state) as Game;
    const game = structuredClone(before);
    const assigned = await tx.select().from(entries).where(eq(entries.roomCode, room.code));
    for (const entry of assigned) if (entry.leaseUntil.getTime() <= now.getTime()) {
      if (game.members[entry.playerId]) applyAction(game, entry.identity, { type: "leave" }, now.getTime());
      await tx.delete(entries).where(eq(entries.identity, entry.identity));
    }
    const live = assigned.filter(e => e.leaseUntil.getTime() > now.getTime()
      && game.members[e.playerId] === e.identity && !game.departed.includes(e.playerId));
    if (!game.players.length) {
      await tx.delete(rooms).where(eq(rooms.code, room.code));
      continue;
    }
    if (live.length !== 4 || game.players.length !== 4 || !quickEnabled()) game.quickStartAt = null;
    else if (!game.quickStartAt) game.quickStartAt = new Date(now.getTime() + QUICK_COUNTDOWN_MS).toISOString();
    else if (Date.parse(game.quickStartAt) <= now.getTime()) {
      if (game.players.some(p => p.isCpu)) throw new GameError("This public table is not a four-human table.", 409);
      const hostIdentity = game.members[game.hostId];
      if (!hostIdentity) throw new GameError("The public table could not confirm its seats.", 409);
      game.turnSeconds = 60;
      applyAction(game, hostIdentity, { type: "start" }, now.getTime());
      game.quickStartAt = null;
    }
    await saveGame(tx, before, game, room.recordRoundId, now);
  }
  // Public clocks run even when every phone is backgrounded or disconnected.
  const expired = await tx.select().from(rooms).where(sql`${rooms.state}->>'mode'='quick'
    and ${rooms.state}->>'status'='playing' and (${rooms.state}->>'turnDeadline')::bigint <= ${now.getTime()}`)
    .orderBy(asc(rooms.code)).limit(200).for("update");
  for (const room of expired) {
    const before = structuredClone(room.state) as Game;
    const game = structuredClone(before);
    const actor = game.players.find(p => !game.departed.includes(p.id));
    if (!actor || !game.members[actor.id]) continue;
    applyAction(game, game.members[actor.id]!, { type: "game_tick" }, now.getTime());
    await saveGame(tx, before, game, room.recordRoundId, now);
  }
}

async function view(tx: RecordTx, identity: string, account: string | null, now: Date) {
  const [mine] = await tx.select().from(entries).where(eq(entries.identity, identity));
  const keys = [quickActor(identity, null), ...(account ? [quickActor(identity, account)] : [])];
  const [safety] = await tx.select({ count: sql<number>`count(*)::int` }).from(relations)
    .where(and(inArray(relations.viewerKey, keys), or(eq(relations.muted, true), eq(relations.blocked, true))));
  let assignment = null;
  if (mine) {
    const { game, entry } = await ownQuickSeat(tx, identity, account);
    const peers = await tx.select().from(entries).where(eq(entries.roomCode, game.code));
    assignment = {
      roomCode: game.code, meId: entry.playerId, startsAt: game.quickStartAt ?? null,
      status: game.status === "lobby" ? (game.quickStartAt ? "countdown" : "waiting") : game.status,
      seats: game.players.map(p => ({
        playerId: p.id, alias: p.name, avatarId: p.avatarId ?? "sun", color: p.color,
        connected: peers.some(e => e.playerId === p.id && e.leaseUntil.getTime() > now.getTime()),
      })),
    };
  }
  return { enabled: quickEnabled(), photosEnabled: false as const, serverNow: now.toISOString(),
    aliasChoices: quickAliases(identity), avatars: [...QUICK_AVATARS], savedSafetyCount: safety?.count ?? 0, assignment };
}

export function readQuick(identity: string, account: string | null, heartbeat = false, now = new Date()) {
  return quickTransaction(account, async tx => {
    await reconcileQuick(tx, now);
    const [mine] = await tx.select().from(entries).where(eq(entries.identity, identity));
    if (mine && heartbeat) {
      await ownQuickSeat(tx, identity, account);
      await tx.update(entries).set({ leaseUntil: new Date(now.getTime() + QUICK_LEASE_MS) }).where(eq(entries.identity, identity));
    }
    return view(tx, identity, account, now);
  });
}

export function joinQuick(identity: string, account: string | null, input: QuickEntryInput, now = new Date()) {
  return quickTransaction(account, async tx => {
    if (!quickEnabled()) throw new GameError("Public Quick Match is awaiting release approval. Private rooms and practice are still available.", 503);
    if (!quickAliases(identity).includes(input.alias) || !QUICK_AVATARS.some(a => a.id === input.avatarId)) {
      throw new GameError("Choose an offered public alias and illustrated avatar.");
    }
    const owner = input.useAccount ? account : null;
    if (input.useAccount && (!account || input.adultConfirmed !== true)) {
      throw new GameError("Only an existing signed-in adult account may be linked after explicit self-declaration. Guest play needs no account.", 403);
    }
    await reconcileQuick(tx, now);
    const [existing] = await tx.select().from(entries).where(eq(entries.identity, identity));
    if (existing) {
      await ownQuickSeat(tx, identity, account);
      return view(tx, identity, account, now);
    }
    if (owner) {
      const [elsewhere] = await tx.select().from(entries).where(eq(entries.userId, owner));
      if (elsewhere) throw new GameError("Your account already has a matched seat. Return to its original browser or device; the account alone cannot recover it.", 409);
    }
    const actorKey = quickActor(identity, owner);
    const myKeys = [...new Set([actorKey, quickActor(identity, null)])];
    await takeQuickRate(tx, myKeys, "lastJoinAt", 2000, now);
    const candidates = await tx.select().from(rooms).where(sql`${rooms.state}->>'mode' = 'quick' and ${rooms.state}->>'status' = 'lobby'`)
      .orderBy(asc(rooms.updatedAt), asc(rooms.code)).limit(200);
    let candidate: typeof candidates[number] | undefined;
    for (const room of candidates) {
      const game = room.state as Game;
      if (game.players.length >= 4 || game.players.some(p => p.name === input.alias)) continue;
      const peers = await tx.select().from(entries).where(eq(entries.roomCode, room.code));
      if (peers.some(peer => peer.leaseUntil.getTime() <= now.getTime())) continue;
      const peerKeys = [...new Set(peers.flatMap(e => [e.actorKey, quickActor(e.identity, null)]))];
      const blocked = peerKeys.length ? await tx.select().from(relations).where(and(eq(relations.blocked, true), or(
        and(inArray(relations.viewerKey, myKeys), inArray(relations.subjectKey, peerKeys)),
        and(inArray(relations.subjectKey, myKeys), inArray(relations.viewerKey, peerKeys)),
      ))) : [];
      if (!blocked.length) { candidate = room; break; }
    }
    let game: Game;
    if (candidate) {
      const before = structuredClone(candidate.state) as Game;
      game = structuredClone(before);
      join(game, input.alias, identity);
      game.players.find(p => game.members[p.id] === identity)!.avatarId = input.avatarId;
      await saveGame(tx, before, game, candidate.recordRoundId, now);
    } else {
      const code = `Q${randomBytes(8).toString("hex").toUpperCase()}`;
      game = createGame(code, input.alias, 4, identity);
      game.mode = "quick"; game.quickStartAt = null; game.turnSeconds = 60;
      game.players[0]!.avatarId = input.avatarId;
      await tx.insert(rooms).values({ code, state: game, updatedAt: now });
    }
    const me = game.players.find(p => game.members[p.id] === identity)!;
    await tx.insert(entries).values({ identity, userId: owner, actorKey, roomCode: game.code,
      playerId: me.id, leaseUntil: new Date(now.getTime() + QUICK_LEASE_MS) });
    if (owner) await linkSeat(tx, game, identity, owner);
    await reconcileQuick(tx, now);
    return view(tx, identity, account, now);
  });
}

export function cancelQuick(identity: string, account: string | null, confirmForfeit: boolean, now = new Date()) {
  return quickTransaction(account, async tx => {
    await reconcileQuick(tx, now);
    const [mine] = await tx.select().from(entries).where(eq(entries.identity, identity));
    if (!mine) return { outcome: "cancelled", roomCode: null };
    const { room, game } = await ownQuickSeat(tx, identity, account);
    if (game.status === "playing" && !confirmForfeit) return { outcome: "already_started", roomCode: game.code };
    const before = structuredClone(game);
    const waiting = game.status === "lobby";
    applyAction(game, identity, { type: "leave" }, now.getTime());
    game.quickStartAt = null;
    await tx.delete(entries).where(eq(entries.identity, identity));
    await saveGame(tx, before, game, room.recordRoundId, now);
    await reconcileQuick(tx, now);
    return { outcome: waiting ? "cancelled" : "left", roomCode: game.code };
  });
}
