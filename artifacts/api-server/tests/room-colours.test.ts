import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import cookieParser from "cookie-parser";
import pino from "pino";
import type {} from "pino-http";
import { and, eq, sql } from "drizzle-orm";
import { db, pool, roomsTable } from "@workspace/db";
import { GameError, type Game, type PublicRoom } from "@workspace/ludi-engine";
import { GetRoomResponse } from "@workspace/api-zod";
import roomsRouter from "../src/routes/rooms";

assert.equal(process.env.NODE_ENV, "development", "Use only the development database");

// Real HTTP, guest-cookie middleware, production routes/transactions and PostgreSQL.
// Only optional account-provider auth is replaced by the runner (guest-only).
const app = express();
const logger = pino({ enabled: false });
app.use(express.json(), cookieParser());
app.use((req, _res, next) => {
  req.log = logger;
  next();
});
app.use("/api", roomsRouter);
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(error instanceof GameError ? error.status : 500)
    .json({ error: error instanceof GameError ? error.message : "Unexpected room regression failure" });
});
const server = app.listen(0, "127.0.0.1");
let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await pool.end();
});

class Guest {
  cookie = "";
  async request(path: string, data?: unknown) {
    const response = await fetch(base + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        Origin: new URL(base).origin, "sec-fetch-site": "same-origin",
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...(data === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      signal: AbortSignal.timeout(12_000),
    });
    const cookie = response.headers.getSetCookie().find(value => value.startsWith("loodie_guest="));
    if (cookie) this.cookie = cookie.split(";")[0]!;
    return { status: response.status, body: await response.json() };
  }
  async poll(code: string) {
    const response = await this.request(`/rooms/${code}`);
    assert.equal(response.status, 200);
    return GetRoomResponse.parse(response.body);
  }
}

// Wait for BOTH real request transactions to queue behind our test-owned row lock.
// Follow indirect blockers too: PostgreSQL can queue request B behind request A.
async function waitForContenders(holderPid: number) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const result = await pool.query<{ count: number }>(`
      WITH RECURSIVE blocked(pid) AS (
        SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))
        UNION
        SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
      )
      SELECT count(DISTINCT pid)::int AS count FROM blocked
    `, [holderPid]);
    if (result.rows[0]!.count === 2) return;
    await delay(20);
  }
  assert.fail("Both HTTP colour claims must be waiting on the room lock before release");
}

function ownership(room: Pick<PublicRoom, "players">) {
  return room.players.map(({ id, color }) => ({ id, color }));
}

for (const capacity of [2, 4, 6]) {
  test(`simultaneous guest colour claims serialize and polls converge (${capacity}-seat palette)`, { timeout: 30_000 }, async () => {
    const guests = [new Guest(), new Guest()] as const;
    const marker = `colour-${randomUUID().slice(0, 12)}`;
    let owned: { code: string; hostId: string } | undefined;
    try {
      const created = await guests[0].request("/rooms", { name: marker, capacity });
      assert.equal(created.status, 201);
      // Record ownership immediately, so setup/assertion failures also clean up.
      assert.ok(created.body && typeof created.body === "object" && "code" in created.body && "meId" in created.body);
      assert.ok(typeof created.body.code === "string" && typeof created.body.meId === "string");
      owned = { code: created.body.code, hostId: created.body.meId };
      const initial = GetRoomResponse.parse(created.body);
      const joined = await guests[1].request(`/rooms/${owned.code}/join`, { name: `${marker}-b` });
      assert.equal(joined.status, 200);
      const second = GetRoomResponse.parse(joined.body);
      assert.ok(initial.meId && second.meId);
      assert.notEqual(initial.meId, second.meId, "Guests must own distinct seats");
      assert.ok(guests.every(guest => guest.cookie));
      assert.notEqual(guests[0].cookie, guests[1].cookie, "Server-issued guest sessions must differ");

      const before = await Promise.all(guests.map(guest => guest.poll(owned!.code)));
      assert.deepEqual(ownership(before[0]!), ownership(before[1]!));
      const target = "#e8b936"; // Gold is available after the default red/green seats.
      assert.ok(before[0]!.players.every(player => player.color !== target));
      const oldColors = ownership(before[0]!);
      const priorRevision = before[0]!.revision ?? 0;

      const holder = await pool.connect();
      let claims: ReturnType<Guest["request"]>[] = [];
      let outcomes: Awaited<ReturnType<Guest["request"]>>[];
      try {
        await holder.query("BEGIN");
        await holder.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");
        await holder.query("SELECT code FROM loodie_rooms WHERE code = $1 FOR UPDATE", [owned.code]);
        const pid = await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        claims = guests.map(guest => guest.request(`/rooms/${owned!.code}/action`, { type: "color", color: target }));
        // Attach rejection handlers immediately, including when the lock assertion fails.
        const settled = Promise.allSettled(claims);
        await waitForContenders(pid.rows[0]!.pid);
        await holder.query("COMMIT");
        const results = await settled;
        outcomes = results.map(result => {
          if (result.status === "rejected") throw result.reason;
          return result.value;
        });
      } finally {
        await holder.query("ROLLBACK");
        holder.release();
        await Promise.allSettled(claims);
      }

      assert.deepEqual(outcomes.map(response => response.status).sort(), [200, 409]);
      const winnerIndex = outcomes.findIndex(response => response.status === 200);
      const loserIndex = winnerIndex === 0 ? 1 : 0;
      assert.deepEqual(outcomes[loserIndex]!.body, {
        error: "That colour is already taken. Choose another available colour.",
      });
      const committed = GetRoomResponse.parse(outcomes[winnerIndex]!.body);
      assert.equal(committed.meId, before[winnerIndex]!.meId);
      assert.equal(committed.revision, priorRevision + 1, "Only the successful action commits a revision");
      assert.equal(committed.players.find(player => player.id === committed.meId)!.color, target);
      assert.equal(committed.players.find(player => player.id === before[loserIndex]!.meId)!.color,
        oldColors.find(player => player.id === before[loserIndex]!.meId)!.color);

      const [record] = await db.select().from(roomsTable).where(eq(roomsTable.code, owned.code));
      assert.ok(record, "Test room must be persisted");
      const persisted = record.state as Game;
      assert.equal(persisted.status, "lobby");
      assert.equal(persisted.players.length, 2);
      assert.equal(new Set(Object.values(persisted.members)).size, 2, "Persist distinct guest identities");
      assert.equal(new Set(persisted.players.map(player => player.color)).size, 2);
      assert.equal(persisted.players.filter(player => player.color === target).length, 1);
      assert.deepEqual(ownership(persisted), ownership(committed));
      assert.equal(persisted.revision, committed.revision);

      // Both the winning and losing session refetch through the actual GET route.
      // Repeat polling to catch accidental later writes from the rejected action.
      for (let poll = 0; poll < 2; poll++) {
        const views = await Promise.all(guests.map(guest => guest.poll(owned!.code)));
        views.forEach((view, index) => {
          assert.equal(view.meId, before[index]!.meId);
          assert.equal(view.revision, committed.revision);
          assert.deepEqual(ownership(view), ownership(persisted));
        });
      }
    } finally {
      if (owned) {
        // Never sweep rooms by age/prefix. Match this run's allocated code AND owner.
        const deleted = await db.delete(roomsTable).where(and(
          eq(roomsTable.code, owned.code),
          sql`${roomsTable.state}->>'hostId' = ${owned.hostId}`,
          sql`${roomsTable.state}->'players'->0->>'name' = ${marker}`,
        )).returning({ code: roomsTable.code });
        assert.equal(deleted.length, 1, "Delete exactly the room created by this test");
      }
    }
  });
}
