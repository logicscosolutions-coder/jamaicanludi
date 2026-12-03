import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import cookieParser from "cookie-parser";
import { eq, inArray } from "drizzle-orm";
import { db, pool, roomsTable as rooms, gameRoundsTable as rounds } from "@workspace/db";
import { CPU_TURN_DELAY, GameError, type Game, type PublicRoom } from "@workspace/ludi-engine";
import roomsRouter from "../src/routes/rooms";

const codes = new Set<string>(), secrets = new Set<string>();
const realNow = Date.now;
let now = realNow();
let base: string;
const app = express();
app.use(express.json(), cookieParser());
app.use((req, _res, next) => {
  req.log = { warn() {}, error() {} } as unknown as typeof req.log;
  next();
});
app.use("/api", roomsRouter);
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(error instanceof GameError ? error.status : 500).json({
    error: error instanceof Error ? error.message : "Fixture request failed",
  });
});
const server = app.listen(0, "127.0.0.1");
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterEach(async () => {
  Date.now = realNow;
  if (codes.size) {
    // Delete only rooms made by this suite; round results cascade with rounds.
    await db.delete(rounds).where(inArray(rounds.roomCode, [...codes]));
    await db.delete(rooms).where(inArray(rooms.code, [...codes]));
  }
  codes.clear();
  secrets.clear();
});
after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
});

function assertPrivate(view: unknown) {
  const forbidden = new Set(["members", "departed", "cpuNextActionAt", "cpuPausedRemainingMs", "turnSerial"]);
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      assert.ok(!forbidden.has(key), `Public response leaked private field ${key}`);
      visit(child);
    }
  }
  visit(view);
  const text = JSON.stringify(view);
  for (const secret of secrets) assert.ok(!text.includes(secret), "Public response leaked a seat credential");
}

class Client {
  private raw = randomBytes(32).toString("hex");
  constructor() {
    secrets.add(this.raw);
    secrets.add(createHash("sha256").update(this.raw).digest("hex"));
  }
  async request(path: string, data?: unknown, status = 200): Promise<PublicRoom> {
    const response = await fetch(base + path, {
      method: data === undefined ? "GET" : "POST",
      headers: { Cookie: `loodie_guest=${this.raw}`, Origin: new URL(base).origin,
        ...(data === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      signal: AbortSignal.timeout(10_000),
    });
    const view = await response.json() as PublicRoom;
    // Track the created room before any assertions so failed tests clean up too.
    if (path === "/rooms" && response.status === 201) codes.add(view.code);
    assertPrivate(view);
    assert.equal(response.status, status, JSON.stringify(view));
    assert.match(response.headers.get("cache-control")!, /no-store/);
    return view;
  }
  action(code: string, type: string, fields: Record<string, unknown> = {}, status = 200) {
    return this.request(`/rooms/${code}/action`, { type, ...fields }, status);
  }
}

async function stored(code: string): Promise<Game> {
  const [row] = await db.select().from(rooms).where(eq(rooms.code, code));
  assert.ok(row, "Fixture room must exist");
  const game = row.state as Game;
  for (const identity of Object.values(game.members)) secrets.add(identity);
  return game;
}

async function fixture() {
  // Freeze only the engine's wall clock, in this isolated test process. Real
  // HTTP and DB waits use monotonic time, not sleeps across CPU deadlines.
  now = realNow();
  Date.now = () => now;
  const host = new Client(), friend = new Client(), spectator = new Client();
  const created = await host.request("/rooms", { name: "Host", capacity: 4 }, 201);
  const code = created.code;
  const joined = await friend.request(`/rooms/${code}/join`, { name: "Friend" });
  assert.notEqual(joined.meId, created.meId, "Requests must come from separate seated guests");
  const added = await host.action(code, "add_cpu", { cpuDifficulty: "easy" });
  const cpuId = added.players.find(p => p.isCpu)!.id;
  await stored(code);
  await host.action(code, "set_cpu_difficulty", { playerId: cpuId, cpuDifficulty: "hard" });
  await host.action(code, "timer", { turnSeconds: 60 });
  await host.action(code, "start");
  const game = await stored(code);
  // Place the table at a reachable mid-game CPU turn; no dice randomness is
  // mocked and any roll has legal moves with these on-track pieces.
  game.turnIndex = game.players.findIndex(p => p.id === cpuId);
  game.players[game.turnIndex]!.pieces = [1, 5, 10, 15];
  game.cpuNextActionAt = now + CPU_TURN_DELAY;
  game.turnDeadline = now + 60_000;
  await db.update(rooms).set({ state: game }).where(eq(rooms.code, code));
  return { code, host, friend, spectator, cpuId };
}

function assertSettings(game: Game | PublicRoom, cpuId: string) {
  assert.equal(game.turnSeconds, 60);
  assert.equal(game.players.find(p => p.id === cpuId)?.cpuDifficulty, "hard");
}

/** A third connection holds the row until BOTH real HTTP writers are waiting. */
async function race(code: string, people: Client[]) {
  const blocker = await pool.connect();
  const requests: Promise<PublicRoom>[] = [];
  try {
    await blocker.query("BEGIN");
    await blocker.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");
    const { rows: [{ pid }] } = await blocker.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    await blocker.query("SELECT code FROM loodie_rooms WHERE code = $1 FOR UPDATE", [code]);
    requests.push(...people.map(person => person.action(code, "cpu_tick")));
    const pending = Promise.all(requests);
    // Attach a handler immediately, including on the assertion-failure path.
    void pending.catch(() => {});
    const until = performance.now() + 5_000;
    let waiting = 0;
    while (performance.now() < until) {
      // Include lock chains: PostgreSQL may queue the second writer behind the
      // first waiter rather than directly behind our lock-holder.
      const result = await pool.query<{ query: string }>(`
        WITH RECURSIVE blocked(pid) AS (
          SELECT $1::int
          UNION
          SELECT a.pid FROM pg_stat_activity a JOIN blocked b
            ON b.pid = ANY(pg_blocking_pids(a.pid))
        ) SELECT a.query FROM blocked b JOIN pg_stat_activity a ON a.pid = b.pid
          WHERE b.pid <> $1`, [pid]);
      waiting = result.rows.length;
      if (waiting === people.length) {
        for (const row of result.rows) {
          // Waiting on UPDATE is too late: both requests could already have
          // calculated an action from the same unlocked snapshot.
          assert.match(row.query, /\bfor update\b/i, "Each writer must lock BEFORE reading game state");
          assert.match(row.query, /loodie_rooms/);
        }
        break;
      }
      await delay(20);
    }
    assert.equal(waiting, people.length, "Both HTTP actions must contend on real PostgreSQL locks");
    await blocker.query("COMMIT");
    return await pending;
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
    await Promise.allSettled(requests);
  }
}

test("two seated clients commit exactly one CPU roll at the saved deadline", async () => {
  const t = await fixture();
  const initial = await stored(t.code);
  for (const client of [t.host, t.friend, t.spectator]) {
    const view = await client.request(`/rooms/${t.code}`);
    assertSettings(view, t.cpuId);
    if (client === t.spectator) assert.equal(view.meId, null);
  }
  await t.spectator.action(t.code, "cpu_tick", {}, 403);
  now = initial.cpuNextActionAt! - 1;
  await race(t.code, [t.host, t.friend]);
  assert.deepEqual(await stored(t.code), initial, "Early ticks must not commit anything");

  now = initial.cpuNextActionAt!;
  const views = await race(t.code, [t.host, t.friend]);
  const rolled = await stored(t.code);
  assert.equal(rolled.revision, (initial.revision ?? 0) + 1);
  assert.equal(rolled.events.length, initial.events.length + 1);
  assert.match(rolled.events.at(-1)!.text, /rolled/);
  assert.equal(rolled.dice.length, 2);
  assert.deepEqual(rolled.remainingDice, [0, 1], "The duplicate tick must not spend rolled dice");
  assert.deepEqual(rolled.players.map(p => p.pieces), initial.players.map(p => p.pieces));
  assert.equal(rolled.turnIndex, initial.turnIndex);
  assert.equal(rolled.turnSerial, initial.turnSerial);
  assert.equal(rolled.cpuNextActionAt, now + CPU_TURN_DELAY);
  assert.equal(rolled.turnDeadline, initial.turnDeadline);
  assertSettings(rolled, t.cpuId);
  for (const view of views) {
    assert.equal(view.revision, rolled.revision);
    assert.deepEqual(view.dice, rolled.dice);
    assertSettings(view, t.cpuId);
  }
  // A reload/new request still sees the saved pacing; no process-local debounce.
  now = rolled.cpuNextActionAt! - 1;
  await t.friend.request(`/rooms/${t.code}`);
  await race(t.code, [t.friend, t.host]);
  assert.deepEqual(await stored(t.code), rolled);
});

test("two seated clients spend only one die and move only once at a CPU deadline", async () => {
  const t = await fixture();
  const initial = await stored(t.code);
  // Only the non-six die can be spent. The resulting six bonus keeps the CPU
  // active, so a duplicate unpaced tick could incorrectly roll its next turn.
  initial.dice = [6, 1];
  initial.remainingDice = [1];
  initial.extraTurn = true;
  await db.update(rooms).set({ state: initial }).where(eq(rooms.code, t.code));
  now = initial.cpuNextActionAt!;
  const views = await race(t.code, [t.host, t.friend]);
  const moved = await stored(t.code);
  assert.equal(moved.revision, (initial.revision ?? 0) + 1);
  const expectedPieces = [...initial.players[initial.turnIndex]!.pieces];
  expectedPieces[3] = 16; // Hard's highest-progress legal move, using the one.
  assert.deepEqual(moved.players[moved.turnIndex]!.pieces, expectedPieces);
  assert.deepEqual(moved.players.filter(p => !p.isCpu), initial.players.filter(p => !p.isCpu));
  assert.deepEqual(moved.remainingDice, []);
  assert.deepEqual(moved.dice, initial.dice, "The next bonus roll must not happen yet");
  assert.equal(moved.turnIndex, initial.turnIndex);
  assert.equal(moved.turnSerial, initial.turnSerial! + 1);
  assert.equal(moved.extraTurn, false);
  assert.equal(moved.cpuNextActionAt, now + CPU_TURN_DELAY);
  assert.equal(moved.turnDeadline, now + 60_000);
  assertSettings(moved, t.cpuId);
  for (const view of views) {
    assert.equal(view.revision, moved.revision);
    assert.deepEqual(view.players, moved.players);
    assertSettings(view, t.cpuId);
  }
  await race(t.code, [t.friend, t.host]);
  assert.deepEqual(await stored(t.code), moved, "Repeated ticks must respect the next saved deadline");
});

test("pause and resume retain settings and private CPU pacing across client reloads", async () => {
  const t = await fixture();
  const initial = await stored(t.code);
  now += 100;
  await t.host.action(t.code, "pause");
  const paused = await stored(t.code);
  assert.equal(paused.paused, true);
  assert.equal(paused.cpuNextActionAt, undefined);
  assert.equal(paused.cpuPausedRemainingMs, CPU_TURN_DELAY - 100);
  assertSettings(paused, t.cpuId);
  now += 120_000; // Both original deadlines pass while paused.
  await t.friend.request(`/rooms/${t.code}`);
  await t.spectator.request(`/rooms/${t.code}`);
  await race(t.code, [t.host, t.friend]);
  assert.deepEqual(await stored(t.code), paused);
  await t.host.action(t.code, "resume");
  const resumed = await stored(t.code);
  assert.equal(resumed.paused, false);
  assert.equal(resumed.cpuNextActionAt, now + CPU_TURN_DELAY - 100);
  assert.equal(resumed.cpuPausedRemainingMs, undefined);
  assert.equal(resumed.turnDeadline, now + 59_900);
  assertSettings(resumed, t.cpuId);
  await race(t.code, [t.host, t.friend]);
  assert.deepEqual(await stored(t.code), resumed);
  now = resumed.cpuNextActionAt!;
  await race(t.code, [t.host, t.friend]);
  const rolled = await stored(t.code);
  assert.equal(rolled.revision, (resumed.revision ?? 0) + 1);
  assert.equal(rolled.events.length, resumed.events.length + 1);
  assert.deepEqual(rolled.players.map(p => p.pieces), initial.players.map(p => p.pieces));
  assert.deepEqual(rolled.remainingDice, [0, 1]);
  assertSettings(rolled, t.cpuId);
  await t.friend.request(`/rooms/${t.code}`);
});
