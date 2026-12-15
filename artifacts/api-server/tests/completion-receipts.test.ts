import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import cookieParser from "cookie-parser";
import { eq, inArray } from "drizzle-orm";
import { db, pool, roomsTable, analyticsPresenceTable } from "@workspace/db";
import { applyAction, createGame, GameError, join, COLORS, type Game } from "@workspace/ludi-engine";
import roomsRouter from "../src/routes/rooms";

const app = express();
app.use(express.json(), cookieParser());
app.use((req, _res, next) => {
  // The real router expects pino's optional-analytics warning callback.
  req.log = { warn: () => {} } as typeof req.log;
  next();
});
app.use("/api", roomsRouter);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(err instanceof GameError ? err.status : 500).json({ error: err instanceof Error ? err.message : "Request failed" });
});
const server = app.listen(0, "127.0.0.1");
let base: string;
const codes: string[] = [];
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test("join receipts distinguish a new assignment from a preserved seat and never persist", { timeout: 30000 }, async () => {
  const hostCookie = randomBytes(32).toString("hex");
  const joinCookie = randomBytes(32).toString("hex");
  const headers = (cookie: string) => ({ Origin: base, Cookie: `loodie_guest=${cookie}`, "Content-Type": "application/json" });
  const created = await fetch(`${base}/api/rooms`, {
    method: "POST", headers: headers(hostCookie),
    body: JSON.stringify({ name: "Preference fixture", capacity: 4, preferredColor: COLORS[0] }),
  });
  assert.equal(created.status, 201);
  const host = await created.json();
  codes.push(host.code);
  const url = `${base}/api/rooms/${host.code}`;
  const enter = async (preferredColor: string) => {
    const response = await fetch(`${url}/join`, {
      method: "POST", headers: headers(joinCookie),
      body: JSON.stringify({ name: "Private fixture", preferredColor }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const first = await enter(COLORS[0]);
  assert.equal(first.preferenceSeatPreserved, false);
  const me = first.players.find((p: { id: string }) => p.id === first.meId);
  assert.equal(me.color, COLORS[1]);
  const again = await enter(COLORS[2]);
  assert.equal(again.preferenceSeatPreserved, true);
  assert.equal(again.players.find((p: { id: string }) => p.id === again.meId).color, me.color);
  const poll = await fetch(url, { headers: headers(joinCookie) });
  assert.equal(poll.status, 200);
  assert.equal(Object.hasOwn(await poll.json(), "preferenceSeatPreserved"), false);
  const [stored] = await db.select().from(roomsTable).where(eq(roomsTable.code, host.code));
  assert.equal(Object.hasOwn(stored.state as object, "preferenceSeatPreserved"), false);
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  try {
    if (codes.length) {
      await db.delete(analyticsPresenceTable).where(inArray(analyticsPresenceTable.roomCode, codes));
      await db.delete(roomsTable).where(inArray(roomsTable.code, codes));
    }
  } finally { await pool.end(); }
});

test("HTTP room GETs never replay mutation completion receipts to a seat or spectator", { timeout: 30000 }, async () => {
  const cookies = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const identities = cookies.map(cookie => createHash("sha256").update(cookie).digest("hex"));
  const code = `COMPLETION-${randomBytes(12).toString("hex").toUpperCase()}`;
  const game = createGame(code, "Receipt fixture", 3, identities[0]);
  join(game, "Other fixture", identities[1]);
  join(game, "Final fixture", "last-seat");
  applyAction(game, identities[0], { type: "start" });
  // Insert only our unique fixture; never modify an existing player's table.
  await db.insert(roomsTable).values({ code, state: game });
  codes.push(code);
  const request = (method = "GET", body?: unknown, seat: number | null = 0) => fetch(`${base}/api/rooms/${code}${method === "POST" ? "/action" : ""}`, {
    method, signal: AbortSignal.timeout(10000),
    headers: {
      Origin: base,
      ...(seat === null ? {} : { Cookie: `loodie_guest=${cookies[seat]}` }),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  async function poll(expectedStatus: string) {
    const responses = await Promise.all(Array.from({ length: 6 }, (_, i) => request("GET", undefined, i % 3 === 2 ? null : i % 3)));
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control")!, /no-store/);
      const view = await response.json();
      assert.equal(view.status, expectedStatus);
      assert.equal(Object.hasOwn(view, "completionEvents"), false, "GET must omit receipts entirely");
    }
  }
  await poll("playing");

  // First-place and table-completion are distinct committed actions in a
  // three-player game. Poll after each, not just a pre-finished snapshot.
  for (const seat of [0, 1]) {
    const [row] = await db.select().from(roomsTable).where(eq(roomsTable.code, code));
    const state = row.state as Game;
    state.turnIndex = seat;
    const heaven = state.trackLength + 5;
    state.players[seat].homeUnlocked = true;
    state.players[seat].pieces = [heaven - 1, heaven, heaven, heaven];
    state.dice = [1, 2]; state.remainingDice = [0];
    await db.update(roomsTable).set({ state }).where(eq(roomsTable.code, code));
    const response = await request("POST", { type: "move", piece: 0, dice: [0] }, seat);
    assert.equal(response.status, 200);
    const view = await response.json();
    assert.deepEqual(view.completionEvents, [{
      name: seat === 0 ? "ludi_first_place" : "ludi_game_completed",
      player_count: 3, mode: "online", has_cpu: false, outcome: "normal",
    }], "the committing mutation must still receive its receipt");
    await poll(seat === 0 ? "playing" : "finished");
  }
});
