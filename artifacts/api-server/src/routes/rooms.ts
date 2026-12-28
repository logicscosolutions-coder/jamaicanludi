import { Router, type IRouter } from "express";
import { randomBytes } from "node:crypto";
import { db, roomsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import {
  CreateRoomBody, JoinRoomBody, RoomActionBody, GetRoomResponse,
  GetRoomParams, LinkRoomAccountBody,
} from "@workspace/api-zod";
import { applyAction, createGame, GameError, join, playerFor, type Game } from "../lib/game";
import { linkSeat, roomView, seatOwner } from "../lib/records";
import { mutateRoom as mutate } from "../lib/room-store";
import { endIfIdle } from "../lib/idle-rooms";
import { isPlayableRoom, UNSUPPORTED_ROOM_MESSAGE } from "../lib/room-support";
import { guestIdentity as guest } from "../lib/seat-identity";
import { ownQuickSeat } from "../lib/quick-store";
import { guardQuickAction } from "../lib/quick-lock";
import { roomWriteGuard } from "../lib/account-guard";
import { recordTablePresence } from "../lib/player-activity";
import { alertJoined, alertStarted } from "../lib/table-alerts";

const router: IRouter = Router();
router.use("/rooms", (_req, res, next) => { res.set("Cache-Control", "private, no-store"); res.vary("Cookie"); res.vary("Authorization"); res.vary("X-Ludi-Guest"); next(); });
// Browser-origin checks protect guest room actions without requiring account signup.
router.use("/rooms", (req, res, next) => {
  if (req.method !== "GET" && req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: "Please open the game to perform this action." }); return;
  }
  const origin = req.get("origin");
  if (req.method !== "GET" && origin) {
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    let valid = false;
    try { valid = hosts.includes(new URL(origin).host); } catch { /* Invalid origins fail closed. */ }
    if (!valid) { res.status(403).json({ error: "Please submit game actions from this app." }); return; }
  }
  next();
});
router.post("/rooms", async (req, res): Promise<void> => {
  const body = CreateRoomBody.safeParse(req.body);
  if (!body.success || !body.data.name.trim()) {
    res.status(400).json({ error: "Enter your name and choose 2–4 players." }); return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  let game: Game | undefined;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from(randomBytes(6), n => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32]).join("");
    const candidate = createGame(code, body.data.name.trim(), body.data.capacity, identity, body.data.cornerName, body.data.preferredColor);
    const created = await db.transaction(async tx => {
      await roomWriteGuard(tx, account);
      const records = await tx.insert(roomsTable).values({ code, state: candidate }).onConflictDoNothing().returning({ code: roomsTable.code });
      if (!records.length) return false;
      if (account) await linkSeat(tx, candidate, identity, account);
      return true;
    });
    if (created) { game = candidate; break; }
  }
  if (!game) throw new Error("Could not allocate room code.");
  res.status(201).json(await roomView(game, identity, account, null));
});
router.get("/rooms/:code", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const identity = guest(req, res);
  await endIfIdle(params.code.toUpperCase());
  const [record] = await db.select().from(roomsTable).where(eq(roomsTable.code, params.code.toUpperCase()));
  if (!record) { res.status(404).json({ error: "Room not found. Check your invite code." }); return; }
  const state = record.state as Game;
  if (!isPlayableRoom(state.mode, state.capacity, state.players.length)) {
    res.status(410).json({ error: UNSUPPORTED_ROOM_MESSAGE }); return;
  }
  if (state.mode === "quick") await ownQuickSeat(db, identity, getAuth(req).userId, record.code);
  const view = await roomView(state, identity, getAuth(req).userId, record.recordRoundId);
  if (view.meId) await recordTablePresence(state, identity, () => req.log.warn("Optional table-presence update unavailable"));
  res.json(view);
});
router.post("/rooms/:code/join", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const body = JoinRoomBody.safeParse(req.body);
  if (!body.success || !body.data.name.trim()) {
    res.status(400).json({ error: "Enter a name of 1–24 characters." }); return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  let preferenceSeatPreserved = false;
  await endIfIdle(params.code.toUpperCase());
  const { game, roundId } = await mutate(params.code.toUpperCase(), identity, account, async (state, tx) => {
    if (state.mode === "quick") throw new GameError("Public seats are assigned only through Quick Match.", 403);
    preferenceSeatPreserved = !!playerFor(state, identity);
    join(state, body.data.name.trim(), identity, body.data.cornerName, body.data.preferredColor);
    if (account && state.status === "lobby") await linkSeat(tx, state, identity, account);
    return state;
  });
  const view = await roomView(game, identity, account, roundId);
  if (!preferenceSeatPreserved) alertJoined("ludi", game, view.meId, game.capacity);
  res.json(GetRoomResponse.parse({ ...view, preferenceSeatPreserved }));
});
router.post("/rooms/:code/account", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in before linking your own lobby seat." }); return; }
  if (!LinkRoomAccountBody.safeParse(req.body).success || Object.keys(req.body ?? {}).some(k => k !== "confirm")) {
    res.status(400).json({ error: "Confirm that you want to link your own seat. No account identifiers are accepted." }); return;
  }
  const identity = guest(req, res);
  const { game, roundId } = await mutate(params.code.toUpperCase(), identity, account, async (state, tx) => {
    if (state.mode === "quick") throw new GameError("Public record linking is chosen explicitly before matching and cannot be changed at the table.", 403);
    await linkSeat(tx, state, identity, account); return state;
  }, true);
  res.json(await roomView(game, identity, account, roundId));
});
router.post("/rooms/:code/action", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const body = RoomActionBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid game action." }); return; }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  await endIfIdle(params.code.toUpperCase());
  const { game, completionEvents, milestoneAnnouncements, roundId } = await mutate(params.code.toUpperCase(), identity, account, state => {
    guardQuickAction(state, body.data.type);
    return applyAction(state, identity, body.data);
  }, false, body.data.type === "move",
    () => req.log.warn("Optional adult activity update unavailable; game move retained"));
  if (body.data.type === "start") alertStarted("ludi", game, playerFor(game, identity)?.id);
  // Start/result receipts belong only to this committed mutation response.
  // They are not room state and must never be reconstructed by GET/polling.
  res.json(GetRoomResponse.parse({ ...await roomView(game, identity, account, roundId), completionEvents,
    milestoneAnnouncements: body.data.type === "move" ? milestoneAnnouncements : [] }));
});

router.post("/rooms/:code/reclaim", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const playerId = typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
  if (!playerId || playerId.length > 80) {
    res.status(400).json({ error: "Choose your player name to reclaim your seat." });
    return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  const { game, roundId } = await mutate(params.code.toUpperCase(), identity, account, async (state, tx) => {
    if (state.mode === "quick") {
      throw new GameError("Quick Match seats cannot be reclaimed manually.", 403);
    }
    const target = state.players.find(p => p.id === playerId && !p.isCpu && !state.departed.includes(p.id));
    if (!target) {
      throw new GameError("That seat is no longer available at this table.", 404);
    }
    const owner = await seatOwner(tx, state.code, target.id);
    if (owner && owner !== account) {
      throw new GameError("This seat belongs to a signed-in account. Sign in with that account to rejoin.", 403);
    }
    const existing = playerFor(state, identity);
    if (existing && existing.id !== target.id) {
      throw new GameError("This browser is already seated as another player at this table.", 409);
    }
    state.members[target.id] = identity;
    return state;
  }, true);
  res.json(await roomView(game, identity, account, roundId));
});
export default router;
