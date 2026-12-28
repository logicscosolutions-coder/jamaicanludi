import { Router, type IRouter, type Request, type Response } from "express";
import { randomBytes } from "node:crypto";
import { db, roomsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import { LinkDraftRoomAccountBody, LinkDraftRoomAccountResponse } from "@workspace/api-zod";
import { GameError } from "@workspace/ludi-engine";
import {
  applyDraftAction,
  createDraftGame,
  DraftError,
  joinDraftGame,
  type DraftAction,
  type DraftCoord,
  type DraftGame,
} from "@workspace/ludi-engine/draft";
import { guestIdentity as guest } from "../lib/seat-identity";
import { roomWriteGuard } from "../lib/account-guard";
import type { RecordTx } from "../lib/records";
import {
  draftRoomKey,
  draftRoomView,
  linkDraftSeat,
  recordDraftTransition,
  requireDraftSeatOwner,
} from "../lib/draft-records";
import { endIdleDraft } from "../lib/idle-rooms";
import { alertJoined, alertStarted } from "../lib/table-alerts";

const router: IRouter = Router();

function parseCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(trimmed) ? trimmed : null;
}

function parseName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length >= 1 && trimmed.length <= 24 ? trimmed : null;
}

function parseCoord(raw: unknown): DraftCoord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = (raw as Record<string, unknown>).r;
  const c = (raw as Record<string, unknown>).c;
  if (typeof r !== "number" || typeof c !== "number") return null;
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > 7 || c < 0 || c > 7) return null;
  return { r, c };
}

function parseAction(raw: unknown): DraftAction | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  switch (obj.type) {
    case "start":
    case "rematch":
    case "leave":
    case "offer_draw":
    case "accept_draw":
    case "decline_draw":
    case "tick":
      return { type: obj.type };
    case "set_huff":
      return typeof obj.huffRule === "boolean" ? { type: "set_huff", huffRule: obj.huffRule } : null;
    case "set_timer":
      return obj.turnSeconds === 0 || obj.turnSeconds === 60
        ? { type: "set_timer", turnSeconds: obj.turnSeconds }
        : null;
    case "move": {
      const from = parseCoord(obj.from);
      const to = parseCoord(obj.to);
      return from && to ? { type: "move", from, to } : null;
    }
    case "huff": {
      if (obj.target === undefined) return { type: "huff" };
      const target = parseCoord(obj.target);
      return target ? { type: "huff", target } : null;
    }
    case "taunt":
      return typeof obj.tauntId === "string" && obj.tauntId.length >= 1 && obj.tauntId.length <= 40
        ? { type: "taunt", tauntId: obj.tauntId }
        : null;
    default:
      return null;
  }
}

router.use("/draft-rooms", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  res.vary("X-Ludi-Guest");
  next();
});

router.use("/draft-rooms", (req, res, next) => {
  if (req.method !== "GET" && req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: "Please open the game to perform this action." });
    return;
  }
  const origin = req.get("origin");
  if (req.method !== "GET" && origin) {
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    let valid = false;
    try { valid = hosts.includes(new URL(origin).host); } catch { /* fail closed */ }
    if (!valid) {
      res.status(403).json({ error: "Please submit game actions from this app." });
      return;
    }
  }
  next();
});

function handleDraftError(res: Response, err: unknown) {
  if (err instanceof DraftError || err instanceof GameError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: "Could not update the Draft table right now." });
}

async function mutateDraft(
  code: string,
  identity: string,
  account: string | null,
  actionType: string,
  fn: (game: DraftGame, tx: RecordTx) => void | Promise<void>,
) {
  const key = draftRoomKey(code);
  return db.transaction(async tx => {
    await roomWriteGuard(tx, account);
    const [row] = await tx.select().from(roomsTable).where(eq(roomsTable.code, key)).for("update");
    if (!row) throw new DraftError("Draft table not found. Check your invite code.", 404);
    const before = structuredClone(row.state as DraftGame);
    await requireDraftSeatOwner(tx, before, identity, account);
    const state = structuredClone(before);
    await fn(state, tx);
    const now = new Date();
    const transition = await recordDraftTransition(tx, before, state, row.recordRoundId, actionType, identity, account, now);
    await tx.update(roomsTable).set({
      state,
      recordRoundId: transition.roundId,
      updatedAt: now,
    }).where(eq(roomsTable.code, key));
    return { game: state, ...transition };
  });
}

router.post("/draft-rooms", async (req: Request, res: Response): Promise<void> => {
  const name = parseName((req.body as Record<string, unknown> | null)?.name);
  const huffRule = (req.body as Record<string, unknown> | null)?.huffRule !== false;
  const turnSeconds: 0 | 60 = (req.body as Record<string, unknown> | null)?.turnSeconds === 60 ? 60 : 0;
  if (!name) {
    res.status(400).json({ error: "Enter your name to open a Draft table." });
    return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  let createdGame: DraftGame | undefined;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from(randomBytes(6), n => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32]).join("");
    const candidate = createDraftGame(code, name, identity, { huffRule, turnSeconds });
    const inserted = await db.transaction(async tx => {
      await roomWriteGuard(tx, account);
      const rows = await tx.insert(roomsTable)
        .values({ code: draftRoomKey(code), state: candidate })
        .onConflictDoNothing()
        .returning({ code: roomsTable.code });
      if (rows.length && account) await linkDraftSeat(tx, candidate, identity, account);
      return rows.length > 0;
    });
    if (inserted) {
      createdGame = candidate;
      break;
    }
  }
  if (!createdGame) {
    res.status(500).json({ error: "Could not allocate a Draft room code." });
    return;
  }
  res.status(201).json(await draftRoomView(createdGame, identity, account, null));
});

router.get("/draft-rooms/:code", async (req: Request, res: Response): Promise<void> => {
  const code = parseCode(req.params.code);
  if (!code) {
    res.status(400).json({ error: "Enter a valid 6-character room code." });
    return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  await endIdleDraft(code);
  const [record] = await db.select().from(roomsTable).where(eq(roomsTable.code, draftRoomKey(code)));
  if (!record) {
    res.status(404).json({ error: "Draft table not found. Check your invite code." });
    return;
  }
  res.json(await draftRoomView(record.state as DraftGame, identity, account, record.recordRoundId));
});

router.post("/draft-rooms/:code/join", async (req: Request, res: Response): Promise<void> => {
  const code = parseCode(req.params.code);
  const name = parseName((req.body as Record<string, unknown> | null)?.name);
  if (!code || !name) {
    res.status(400).json({ error: "Enter your name and a valid room code." });
    return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  try {
    await endIdleDraft(code);
    let added = false;
    const updated = await mutateDraft(code, identity, account, "join", async (game, tx) => {
      const before = game.players.length;
      joinDraftGame(game, name, identity);
      added = game.players.length > before;
      if (account) await linkDraftSeat(tx, game, identity, account);
    });
    const view = await draftRoomView(updated.game, identity, account, updated.roundId);
    if (added) alertJoined("draughts", updated.game, view.meId, 2);
    res.json(view);
  } catch (err) {
    handleDraftError(res, err);
  }
});

router.put("/draft-rooms/:code/account", async (req: Request, res: Response): Promise<void> => {
  const code = parseCode(req.params.code);
  const account = getAuth(req).userId;
  if (!account) {
    res.status(401).json({ error: "Sign in before linking your Draughts seat." });
    return;
  }
  if (!code || !LinkDraftRoomAccountBody.strict().safeParse(req.body).success) {
    res.status(400).json({ error: "Confirm that you want to link your own lobby seat." });
    return;
  }
  const identity = guest(req, res);
  try {
    await mutateDraft(code, identity, account, "link_account", (game, tx) =>
      linkDraftSeat(tx, game, identity, account));
    res.json(LinkDraftRoomAccountResponse.parse({ linked: true }));
  } catch (err) {
    handleDraftError(res, err);
  }
});

router.post("/draft-rooms/:code/actions", async (req: Request, res: Response): Promise<void> => {
  const code = parseCode(req.params.code);
  const action = parseAction(req.body);
  if (!code || !action) {
    res.status(400).json({ error: "Invalid Draft action." });
    return;
  }
  const identity = guest(req, res);
  const account = getAuth(req).userId;
  try {
    await endIdleDraft(code);
    const updated = await mutateDraft(code, identity, account, action.type, game => {
      applyDraftAction(game, identity, action);
    });
    const view = await draftRoomView(updated.game, identity, account, updated.roundId);
    if (action.type === "start") alertStarted("draughts", updated.game, view.meId);
    res.json({
      ...view,
      milestoneAnnouncements: updated.milestoneAnnouncements,
    });
  } catch (err) {
    handleDraftError(res, err);
  }
});

export default router;
