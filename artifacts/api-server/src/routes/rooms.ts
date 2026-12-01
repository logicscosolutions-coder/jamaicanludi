import { Router, type IRouter, type Request, type Response } from "express";
import { randomBytes, createHash } from "node:crypto";
import { db, roomsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  CreateRoomBody, JoinRoomBody, RoomActionBody, GetRoomResponse,
  GetRoomParams,
} from "@workspace/api-zod";
import { applyAction, committedCompletions, createGame, GameError, join, publicGame, type Game } from "../lib/game";

const router: IRouter = Router();
function guest(req: Request, res: Response) {
  let id = req.cookies?.loodie_guest;
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) {
    id = randomBytes(32).toString("hex");
    res.cookie("loodie_guest", id, {
      httpOnly: true, secure: req.secure || req.get("x-forwarded-proto") === "https",
      sameSite: "lax", maxAge: 30 * 24 * 60 * 60 * 1000, path: "/api",
    });
  }
  return createHash("sha256").update(id).digest("hex");
}
// Mutations are serialized by row locks so simultaneous clients cannot overwrite turns.
async function mutate(code: string, update: (game: Game) => Game) {
  return db.transaction(async tx => {
    const [record] = await tx.select().from(roomsTable).where(eq(roomsTable.code, code)).for("update");
    if (!record) throw new GameError("Room not found. Check your invite code.", 404);
    const previousRevision = (record.state as Game).revision ?? 0;
    const before = JSON.stringify(record.state);
    const game = update(record.state as Game);
    if (JSON.stringify(game) === before) return { game, completionEvents: [] };
    const completionEvents = committedCompletions(JSON.parse(before) as Game, game, "online");
    game.revision = previousRevision + 1;
    await tx.update(roomsTable).set({ state: game, updatedAt: new Date() }).where(eq(roomsTable.code, code));
    // The transaction's one response owns these receipts. Never save them in
    // state: polls, retries, other tabs and future joins cannot replay them.
    return { game, completionEvents };
  });
}
router.use("/rooms", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
// Browser-origin checks protect guest room actions without requiring account signup.
router.use("/rooms", (req, res, next) => {
  if (req.method !== "GET" && req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: "Please open the game to perform this action." }); return;
  }
  next();
});
router.post("/rooms", async (req, res): Promise<void> => {
  const body = CreateRoomBody.safeParse(req.body);
  if (!body.success || !body.data.name.trim()) {
    res.status(400).json({ error: "Enter your name and choose 2–10 players." }); return;
  }
  const identity = guest(req, res);
  let game: Game | undefined;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from(randomBytes(6), n => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32]).join("");
    const candidate = createGame(code, body.data.name.trim(), body.data.capacity, identity, body.data.cornerName, body.data.preferredColor);
    const records = await db.insert(roomsTable).values({ code, state: candidate }).onConflictDoNothing().returning({ code: roomsTable.code });
    if (records.length) { game = candidate; break; }
  }
  if (!game) throw new Error("Could not allocate room code.");
  res.status(201).json(GetRoomResponse.parse(publicGame(game, identity)));
});
router.get("/rooms/:code", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const identity = guest(req, res);
  const [record] = await db.select().from(roomsTable).where(eq(roomsTable.code, params.code.toUpperCase()));
  if (!record) { res.status(404).json({ error: "Room not found. Check your invite code." }); return; }
  res.json(GetRoomResponse.parse(publicGame(record.state as Game, identity)));
});
router.post("/rooms/:code/join", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const body = JoinRoomBody.safeParse(req.body);
  if (!body.success || !body.data.name.trim()) {
    res.status(400).json({ error: "Enter a name of 1–24 characters." }); return;
  }
  const identity = guest(req, res);
  const { game } = await mutate(params.code.toUpperCase(), state => {
    join(state, body.data.name.trim(), identity, body.data.cornerName, body.data.preferredColor); return state;
  });
  res.json(GetRoomResponse.parse(publicGame(game, identity)));
});
router.post("/rooms/:code/action", async (req, res): Promise<void> => {
  const params = GetRoomParams.parse(req.params);
  const body = RoomActionBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid game action." }); return; }
  const identity = guest(req, res);
  const { game, completionEvents } = await mutate(params.code.toUpperCase(), state => applyAction(state, identity, body.data));
  res.json(GetRoomResponse.parse({ ...publicGame(game, identity), completionEvents }));
});
export default router;
