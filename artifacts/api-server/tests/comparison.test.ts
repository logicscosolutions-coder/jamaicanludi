import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { and, eq, inArray } from "drizzle-orm";
import {
  db, pool, roomsTable, seatAccountsTable, gameRoundsTable, milestoneDaysTable, milestoneAwardsTable,
  accomplishmentSharingTable, deletedAccountsTable,
} from "@workspace/db";
import { applyAction, createGame, GameError, join, type Game } from "@workspace/ludi-engine";
import recordsRouter from "../src/routes/records";
import { linkSeat } from "../src/lib/records";
import { mutateRoom } from "../src/lib/room-store";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash } from "../src/lib/account-guard";
import { myAccomplishments } from "../src/lib/accomplishments";
import { GetRoomAccomplishmentsResponse } from "@workspace/api-zod";
import { revokeAllSharing, setRoomSharing } from "../src/lib/accomplishment-sharing";

// Real router/database; only Clerk's account resolver is replaced by the test build.
const app = express();
app.use(express.json());
app.use("/api", recordsRouter);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof GameError) res.status(err.status).json({ error: err.message });
  else { res.status(500).json({ error: "Test request failed" }); }
});
const server = app.listen(0, "127.0.0.1");
let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
const codes: string[] = [], accounts: string[] = [];
const api = (path: string, account?: string, body?: unknown, extra: Record<string, string> = {}) =>
  fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "PUT",
    headers: { ...(account ? { "x-fixture-account": account } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }), Origin: new URL(base).origin, ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const comparison = (code: string, account?: string) => api(`/rooms/${code}/accomplishments`, account);
const consent = (code: string, account: string, enabled: boolean) => api(`/rooms/${code}/accomplishment-sharing`, account, { enabled });
const revokeAll = (account?: string, extra: Record<string, string> = {}) => fetch(`${base}/me/accomplishment-sharing`, {
  method: "DELETE",
  headers: { ...(account ? { "x-fixture-account": account } : {}), Origin: new URL(base).origin, ...extra },
});

async function waitForBlockedBy(pid: number) {
  for (let i = 0; i < 300; i++) {
    const { rows } = await pool.query("select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid]);
    if (rows.length) return rows[0].pid as number;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail("Expected a transaction to wait on the coordinated privacy lock");
}

async function fixture(cpu = false) {
  const code = `COMPARE-${randomUUID()}`.toUpperCase();
  const a = `private-account-${randomUUID()}`, b = `private-account-${randomUUID()}`;
  const ga = `secret-guest-${randomUUID()}`, gb = `secret-guest-${randomUUID()}`;
  codes.push(code); accounts.push(a, b);
  const game = createGame(code, "First friend", cpu ? 3 : 2, ga);
  join(game, "Second friend", gb);
  if (cpu) applyAction(game, ga, { type: "add_cpu" });
  await db.insert(roomsTable).values({ code, state: game });
  await db.transaction(async tx => { await linkSeat(tx, game, ga, a); await linkSeat(tx, game, gb, b); });
  await db.insert(milestoneDaysTable).values({ userId: a, day: "2026-12-01", moves: 10, kills: 1, firstAt: new Date("2026-12-01T12:00Z") });
  await db.insert(milestoneAwardsTable).values({ userId: a, milestoneId: "kills-1", earnedAt: new Date("2026-12-01T12:00Z") });
  return { code, a, b, ga, gb, game };
}

after(async () => {
  await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  if (codes.length) {
    await db.delete(gameRoundsTable).where(inArray(gameRoundsTable.roomCode, codes));
    await db.delete(roomsTable).where(inArray(roomsTable.code, codes));
  }
  if (accounts.length) {
    await db.delete(milestoneDaysTable).where(inArray(milestoneDaysTable.userId, accounts));
    await db.delete(milestoneAwardsTable).where(inArray(milestoneAwardsTable.userId, accounts));
    await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash, accounts.map(accountHash)));
  }
  await pool.end();
});

test("default opt-out reveals no player rows; only current account-linked members can read", async () => {
  const f = await fixture();
  for (const account of [f.a, f.b]) {
    const response = await comparison(f.code, account);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    assert.match(response.headers.get("vary")!, /Authorization/);
    assert.deepEqual(await response.json(), { sharingEnabled: false, hasCpu: false, includesCpuTables: true, players: [] });
  }
  assert.equal((await comparison(f.code)).status, 401);
  assert.equal((await comparison(f.code, "outsider")).status, 403);
  assert.equal((await consent(f.code, "outsider", true)).status, 403);
  assert.equal((await comparison("MISSING", f.a)).status, 404);
  assert.deepEqual(await (await api("/me/accomplishment-rooms", f.a)).json(), { codes: [f.code] });
});

test("explicit consent exposes an allowlisted projection only; revoke removes it for every viewer", async () => {
  const f = await fixture(true);
  const beforePrivate = await myAccomplishments(f.a);
  const beforeGame = (await db.select().from(roomsTable).where(eq(roomsTable.code, f.code)))[0].state;
  assert.equal((await consent(f.code, f.a, true)).status, 200);
  assert.equal((await consent(f.code, f.a, true)).status, 200, "idempotent consent");
  const response = await (await comparison(f.code, f.b)).json();
  GetRoomAccomplishmentsResponse.parse(response);
  assert.equal(response.sharingEnabled, false, "a friend cannot opt in another account");
  assert.equal(response.hasCpu, true);
  assert.equal(response.includesCpuTables, true);
  assert.equal(response.players.length, 1, "opted-out friend and CPU absent");
  assert.deepEqual(Object.keys(response.players[0]).sort(), ["displayName", "color", "milestones", "bestWins", "bestDays"].sort());
  assert.deepEqual(response.players[0].milestones, [{ id: "kills-1", title: "Back to base!" }]);
  assert.equal(response.players[0].bestDays, 1);
  const text = JSON.stringify(response);
  for (const secret of [f.a, f.b, f.ga, f.gb, ...Object.keys(f.game.members), "earnedAt", "daily", "totals", "feedback", "roundId"]) assert.ok(!text.includes(secret), secret);
  const other = await fixture();
  assert.deepEqual((await (await comparison(other.code, other.a)).json()).players, [], "no cross-room exposure");
  assert.equal((await consent(f.code, f.a, false)).status, 200);
  for (const viewer of [f.a, f.b]) assert.deepEqual((await (await comparison(f.code, viewer)).json()).players, []);
  await consent(f.code, f.b, true);
  await consent(f.code, f.a, true);
  await consent(f.code, f.a, false);
  assert.deepEqual((await (await comparison(f.code, f.b)).json()).players.map((p: { displayName: string }) => p.displayName), ["Second friend"], "revocation affects only its own account");
  assert.equal((await (await comparison(f.code, f.b)).json()).sharingEnabled, true);
  assert.deepEqual(await myAccomplishments(f.a), beforePrivate, "sharing never mutates authoritative private progress");
  assert.deepEqual((await db.select().from(roomsTable).where(eq(roomsTable.code, f.code)))[0].state, beforeGame, "no rules, dice or ownership changes");
});

test("malformed input, impersonation, guest credentials and foreign origins cannot grant consent", async () => {
  const f = await fixture();
  for (const body of [{}, { enabled: "true" }, { enabled: true, userId: f.b }, { enabled: true, playerId: f.game.players[1].id }]) {
    assert.equal((await api(`/rooms/${f.code}/accomplishment-sharing`, f.a, body)).status, 400);
  }
  assert.equal((await api(`/rooms/${f.code}/accomplishment-sharing`, undefined, { enabled: true }, { Cookie: `loodie_guest=${f.ga}` })).status, 401);
  assert.equal((await api(`/rooms/${f.code}/accomplishment-sharing`, f.a, { enabled: true }, { Origin: "https://foreign.example" })).status, 403);
  assert.equal((await api(`/rooms/${f.code}/accomplishment-sharing`, f.a, { enabled: true }, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.deepEqual((await (await comparison(f.code, f.b)).json()).players, []);
});

test("leaving a running table hides data, removes consent and denies further comparison access", async () => {
  const f = await fixture();
  await consent(f.code, f.a, true);
  await mutateRoom(f.code, f.ga, f.a, g => applyAction(g, f.ga, { type: "start" }));
  await mutateRoom(f.code, f.ga, f.a, g => applyAction(g, f.ga, { type: "leave" }));
  assert.deepEqual((await (await comparison(f.code, f.b)).json()).players, []);
  assert.equal((await comparison(f.code, f.a)).status, 403);
  assert.equal((await consent(f.code, f.a, true)).status, 403);
  assert.deepEqual(await (await api("/me/accomplishment-rooms", f.a)).json(), { codes: [] });
  assert.equal((await db.select().from(accomplishmentSharingTable).where(and(eq(accomplishmentSharingTable.roomCode, f.code), eq(accomplishmentSharingTable.userId, f.a)))).length, 0);
});

test("consent survives reload but never follows an account into another room or a replacement seat", async () => {
  const f = await fixture(), other = await fixture();
  await consent(f.code, f.a, true);
  assert.equal((await (await comparison(f.code, f.a)).json()).sharingEnabled, true);
  await db.update(seatAccountsTable).set({ userId: f.a })
    .where(and(eq(seatAccountsTable.roomCode, other.code), eq(seatAccountsTable.userId, other.a)));
  assert.deepEqual((await (await comparison(other.code, f.a)).json()).players, []);
  assert.equal((await (await comparison(other.code, f.a)).json()).sharingEnabled, false);
  await mutateRoom(f.code, f.ga, f.a, g => applyAction(g, f.ga, { type: "leave" }));
  assert.equal((await db.select().from(accomplishmentSharingTable).where(eq(accomplishmentSharingTable.roomCode, f.code))).length, 0);
  // Another guest may occupy a new seat but cannot inherit the departed account's comparison.
  const guest = `replacement-${randomUUID()}`;
  await mutateRoom(f.code, guest, null, g => { join(g, "Replacement friend", guest); return g; });
  assert.equal((await comparison(f.code, f.a)).status, 403);
  assert.deepEqual((await (await comparison(f.code, f.b)).json()).players, []);
  // New seat's own account must explicitly consent again.
  const [row] = await db.select().from(roomsTable).where(eq(roomsTable.code, f.code));
  await db.transaction(tx => linkSeat(tx, row.state as Game, guest, f.a));
  assert.equal((await (await comparison(f.code, f.a)).json()).sharingEnabled, false);
});

test("account deletion removes consent and already-issued account identity cannot recreate it", async () => {
  const f = await fixture();
  await consent(f.code, f.a, true);
  await deleteAccountData(f.a);
  assert.deepEqual((await (await comparison(f.code, f.b)).json()).players, []);
  assert.equal((await consent(f.code, f.a, true)).status, 410);
  assert.equal((await comparison(f.code, f.a)).status, 410);
  assert.equal((await revokeAll(f.a)).status, 410);
  assert.equal((await db.select().from(accomplishmentSharingTable).where(eq(accomplishmentSharingTable.userId, f.a))).length, 0);
  assert.equal((await db.select().from(seatAccountsTable).where(eq(seatAccountsTable.userId, f.a))).length, 0);
});

test("revoke-all immediately hides this account in every room, preserves friends and progress, and stays opt-in", async () => {
  const f = await fixture(), other = await fixture(), untouched = await fixture();
  await db.update(seatAccountsTable).set({ userId: f.a })
    .where(and(eq(seatAccountsTable.roomCode, other.code), eq(seatAccountsTable.userId, other.a)));
  for (const [code, account] of [[f.code, f.a], [f.code, f.b], [other.code, f.a], [other.code, other.b], [untouched.code, untouched.a]]) {
    assert.equal((await consent(code, account, true)).status, 200);
  }
  const before = await myAccomplishments(f.a);
  const games = await db.select().from(roomsTable).where(inArray(roomsTable.code, [f.code, other.code]));
  const response = await revokeAll(f.a);
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.match(response.headers.get("vary")!, /Cookie/);
  assert.match(response.headers.get("vary")!, /Authorization/);
  for (const [code, friend] of [[f.code, f.b], [other.code, other.b]]) {
    for (const viewer of [f.a, friend]) {
      const view = await (await comparison(code, viewer)).json();
      assert.equal(view.sharingEnabled, viewer === friend);
      assert.deepEqual(view.players.map((p: { displayName: string }) => p.displayName), ["Second friend"]);
    }
  }
  assert.equal((await (await comparison(untouched.code, untouched.a)).json()).sharingEnabled, true);
  assert.deepEqual(await myAccomplishments(f.a), before);
  assert.deepEqual(await db.select().from(roomsTable).where(inArray(roomsTable.code, [f.code, other.code])), games);
  assert.equal((await revokeAll(f.a)).status, 204, "repeated revoke-all is safe");
  assert.equal((await consent(f.code, f.a, true)).status, 200, "an explicit per-table choice can share again");
  assert.equal((await (await comparison(f.code, f.a)).json()).sharingEnabled, true);
  assert.equal((await (await comparison(other.code, f.a)).json()).sharingEnabled, false, "no global opt-in");
});

test("revoke-all requires the signed-in account and app origin, never guest or foreign authority", async () => {
  const f = await fixture();
  await consent(f.code, f.a, true);
  assert.equal((await revokeAll()).status, 401);
  assert.equal((await revokeAll(undefined, { Cookie: `loodie_guest=${f.ga}` })).status, 401);
  assert.equal((await revokeAll(f.a, { Origin: "https://foreign.example" })).status, 403);
  assert.equal((await revokeAll(f.a, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await (await comparison(f.code, f.a)).json()).sharingEnabled, true);
  // Supplying a different account in request input cannot target that account.
  const r = await fetch(`${base}/me/accomplishment-sharing?userId=${encodeURIComponent(f.a)}`, {
    method: "DELETE", headers: { "x-fixture-account": f.b, Origin: new URL(base).origin, "Content-Type": "application/json" },
    body: JSON.stringify({ userId: f.a }),
  });
  assert.equal(r.status, 204);
  assert.equal((await (await comparison(f.code, f.a)).json()).sharingEnabled, true);
});

test("revoke-all drains an in-flight consent write before returning success", async () => {
  const f = await fixture();
  const blocker = await pool.connect();
  let write: Promise<unknown> | undefined, revoke: Promise<unknown> | undefined;
  try {
    await blocker.query("begin");
    const { rows: [{ pid }] } = await blocker.query("select pg_backend_pid() as pid");
    await blocker.query("select code from loodie_rooms where code = $1 for update", [f.code]);
    write = setRoomSharing(f.code, f.a, true);
    const writerPid = await waitForBlockedBy(pid);
    revoke = revokeAllSharing(f.a);
    await waitForBlockedBy(writerPid);
    await blocker.query("commit");
    await Promise.all([write, revoke]);
  } finally {
    await blocker.query("rollback");
    blocker.release();
    await Promise.allSettled([write, revoke].filter(Boolean));
  }
  assert.deepEqual((await (await comparison(f.code, f.b)).json()).players, []);
  assert.equal((await (await comparison(f.code, f.a)).json()).sharingEnabled, false);
});

test("revoke-all and deletion serialize without recreating consent or blocking other accounts", async () => {
  const f = await fixture();
  await consent(f.code, f.a, true);
  await consent(f.code, f.b, true);
  const blocker = await pool.connect();
  let revoke: Promise<unknown> | undefined, deletion: Promise<unknown> | undefined;
  try {
    await blocker.query("begin");
    const { rows: [{ pid }] } = await blocker.query("select pg_backend_pid() as pid");
    await blocker.query("select * from loodie_accomplishment_sharing where user_id = $1 for update", [f.a]);
    revoke = revokeAllSharing(f.a);
    const revokerPid = await waitForBlockedBy(pid);
    deletion = deleteAccountData(f.a);
    await waitForBlockedBy(revokerPid);
    await blocker.query("commit");
    await Promise.all([revoke, deletion]);
  } finally {
    await blocker.query("rollback");
    blocker.release();
    await Promise.allSettled([revoke, deletion].filter(Boolean));
  }
  assert.equal((await revokeAll(f.a)).status, 410);
  assert.equal((await consent(f.code, f.a, true)).status, 410);
  const view = await (await comparison(f.code, f.b)).json();
  assert.equal(view.sharingEnabled, true);
  assert.deepEqual(view.players.map((p: { displayName: string }) => p.displayName), ["Second friend"]);
});
