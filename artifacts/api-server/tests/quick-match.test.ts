import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import express from "express";
import cookieParser from "cookie-parser";
import { eq, inArray } from "drizzle-orm";
import { db, pool, roomsTable as rooms, quickEntriesTable as entries, quickMessagesTable as messages,
  quickRelationsTable as relations, quickReportsTable as reports, quickLimitsTable as limits,
  gameRoundsTable as rounds, roundResultsTable as results, deletedAccountsTable } from "@workspace/db";
import { GameError, type Game } from "@workspace/ludi-engine";
import quickRouter from "../src/routes/quick-match";
import roomsRouter from "../src/routes/rooms";
import { quickActor } from "../src/lib/quick-identity";
import { joinQuick, readQuick, cancelQuick, quickTransaction, reconcileQuick } from "../src/lib/quick-store";
import { sendQuickMessage, readQuickChat, setQuickSafety, reportQuickPlayer } from "../src/lib/quick-chat";
import { purgeQuick } from "../src/lib/quick-cleanup";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash, isDeletedAccount } from "../src/lib/account-guard";
import { issueMobileCredential, mobileIdentity } from "../src/lib/mobile-guest";

process.env.QUICK_MATCH_ENABLED = "true";
process.env.FEEDBACK_OWNER_EMAIL = "owner@quick.test";
const clients: Client[] = [], codes = new Set<string>(), receipts = new Set<string>();
const app = express(); app.use(express.json(), cookieParser());
app.use((req, _res, next) => { req.log = { warn() {}, error() {} } as typeof req.log; next(); });
app.use(async (req, res, next) => {
  const id = req.get("x-fixture-account");
  if (id && await isDeletedAccount(id)) { res.status(410).json({ error: "Deleted" }); return; }
  next();
});
app.use("/api", quickRouter, roomsRouter);
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(error instanceof GameError ? error.status : error instanceof Error && error.name === "ZodError" ? 400 :
    (error as { status?: number })?.status ?? 500).json({ error: error instanceof GameError ? error.message : "Fixture request failed" });
});
const server = app.listen(0, "127.0.0.1"); let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
class Client {
  raw = randomBytes(32).toString("hex");
  identity = createHash("sha256").update(this.raw).digest("hex");
  account: string | null;
  constructor(account: string | null = null) { this.account = account; clients.push(this); }
  input(link = false) { return { alias: `P ${this.raw.slice(0, 8).replace(/\d/g, d => "ghijklmnop"[Number(d)]!)}`, avatarId: "sun" as const, useAccount: link, ...(link ? { adultConfirmed: true } : {}) }; }
  api(path: string, method = "GET", data?: unknown, extra?: Record<string, string>) {
    return fetch(base + path, { method, headers: { Origin: new URL(base).origin,
      "sec-fetch-site": "same-origin", Cookie: `loodie_guest=${this.raw}`,
      ...(this.account ? { "x-fixture-account": this.account } : {}),
      ...(data === undefined ? {} : { "Content-Type": "application/json" }), ...extra },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  }
  async join(link = false, now = new Date()) {
    const view = await joinQuick(this.identity, this.account, this.input(link), now);
    codes.add(view.assignment!.roomCode); return view.assignment!;
  }
}
async function cleanup() {
  if (codes.size) {
    await db.delete(rounds).where(inArray(rounds.roomCode, [...codes]));
    await db.delete(rooms).where(inArray(rooms.code, [...codes]));
  }
  const keys = [...new Set(clients.flatMap(c => [quickActor(c.identity, null), ...(c.account ? [quickActor(c.identity, c.account)] : [])]))];
  if (keys.length) {
    await db.delete(relations).where(inArray(relations.viewerKey, keys));
    await db.delete(reports).where(inArray(reports.reporterKey, keys));
    await db.delete(limits).where(inArray(limits.actorKey, keys));
  }
  if (receipts.size) await db.delete(reports).where(inArray(reports.id, [...receipts]));
  const accounts = clients.map(c => c.account).filter((a): a is string => !!a);
  if (accounts.length) await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash, accounts.map(accountHash)));
  codes.clear(); clients.length = 0; receipts.clear(); process.env.QUICK_MATCH_ENABLED = "true";
}
afterEach(cleanup);
after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await pool.end(); });
async function table(linkFirst = false) {
  const people = Array.from({ length: 4 }, (_, i) => new Client(linkFirst && i === 0 ? `quick-fixture-${randomUUID()}` : null));
  const seats = [];
  for (const person of people) seats.push(await person.join(linkFirst && person === people[0]));
  return { people, code: seats[0]!.roomCode, starts: Date.parse(seats[3]!.startsAt!), seats };
}
async function start(code: string, force = true) {
  const [initial] = await db.select().from(rooms).where(eq(rooms.code, code));
  if (force && (initial!.state as Game).status === "lobby") {
    const state = structuredClone(initial!.state) as Game;
    state.quickStartAt = new Date(Date.now() - 1).toISOString();
    await db.update(rooms).set({ state }).where(eq(rooms.code, code));
  }
  // Never advance the global clock: only fixture deadlines are adjusted.
  await quickTransaction(null, tx => reconcileQuick(tx));
  const [row] = await db.select().from(rooms).where(eq(rooms.code, code));
  return { row: row!, game: row!.state as Game };
}

test("guest entry is explicit, minimal, no-store and independently release-gated", async () => {
  const a = new Client();
  process.env.QUICK_MATCH_ENABLED = "false";
  const response = await a.api("/quick-match"), view = await response.json();
  assert.equal(response.status, 200); assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.equal(view.enabled, false); assert.equal(view.photosEnabled, false); assert.equal(view.assignment, null);
  assert.equal(view.avatars.length, 8); assert.deepEqual(view.aliasChoices, []);
  assert.equal((await a.api("/quick-match/join", "POST", a.input())).status, 503);
  assert.equal((await db.select().from(entries).where(eq(entries.identity, a.identity))).length, 0);
  assert.ok(!JSON.stringify(view).includes(a.identity));
});
test("only acceptable names, offered avatars, strict bodies and first-party writes are accepted", async () => {
  const a = new Client();
  for (const input of [{ ...a.input(), alias: "call 876-555-0199" }, { ...a.input(), avatarId: "photo" },
    { ...a.input(), photoUrl: "https://other.test/a.jpg" }, { ...a.input(), senderId: "spoof" }]) {
    assert.equal((await a.api("/quick-match/join", "POST", input)).status, 400);
  }
  assert.equal((await a.api("/quick-match/join", "POST", a.input(), { Origin: "https://other.test" })).status, 403);
  assert.equal((await a.api("/quick-match/join", "POST", a.input(true))).status, 403);
});
test("concurrent duplicate and fifth joins preserve exactly four humans with one assignment each", async () => {
  const people = Array.from({ length: 5 }, () => new Client());
  const views = await Promise.all([...people.map(p => p.join()), people[0]!.join(), people[0]!.join()]);
  const grouped = new Map<string, number>();
  for (const e of await db.select().from(entries).where(inArray(entries.identity, people.map(p => p.identity)))) {
    grouped.set(e.roomCode, (grouped.get(e.roomCode) ?? 0) + 1);
  }
  assert.deepEqual([...grouped.values()].sort(), [1, 4]); assert.equal(views[0]!.roomCode, views[5]!.roomCode);
  for (const code of grouped.keys()) {
    const [room] = await db.select().from(rooms).where(eq(rooms.code, code));
    const game = room!.state as Game;
    assert.equal(game.capacity, 4); assert.ok(game.players.every(p => !p.isCpu && p.avatarId === "sun"));
  }
});
test("five-second server start is atomic and freezes only explicitly linked accounts", async () => {
  const t = await table(true);
  const early = await start(t.code, false); assert.equal(early.game.status, "lobby");
  const due = structuredClone(early.game); due.quickStartAt = new Date(Date.now() - 1).toISOString();
  await db.update(rooms).set({ state: due }).where(eq(rooms.code, t.code));
  await Promise.all(Array.from({ length: 4 }, () => quickTransaction(null, tx => reconcileQuick(tx))));
  const { game, row } = await start(t.code);
  assert.equal(game.status, "playing"); assert.equal(game.turnSeconds, 60);
  assert.ok(game.turnDeadline! > Date.now()); assert.equal(game.paused, false);
  const ledgers = await db.select().from(rounds).where(eq(rounds.roomCode, t.code)); assert.equal(ledgers.length, 1);
  const frozen = await db.select().from(results).where(eq(results.roundId, row.recordRoundId!));
  assert.equal(frozen.length, 4); assert.equal(frozen.filter(r => r.userId).length, 1);
  assert.equal(frozen.find(r => r.userId)?.userId, t.people[0]!.account);
});
test("cancel before deadline resets countdown; a committed start returns Rejoin until confirmed forfeit", async () => {
  const t = await table();
  assert.equal((await cancelQuick(t.people[3]!.identity, null, false)).outcome, "cancelled");
  const current = await readQuick(t.people[0]!.identity, null);
  assert.equal(current.assignment?.status, "waiting"); assert.equal(current.assignment?.startsAt, null);
  const replacement = new Client(), newSeat = await replacement.join();
  assert.ok(Date.parse(newSeat.startsAt!) >= t.starts);
  await start(t.code);
  const race = await cancelQuick(t.people[0]!.identity, null, false);
  assert.equal(race.outcome, "already_started");
  assert.equal((await cancelQuick(t.people[0]!.identity, null, true)).outcome, "left");
  assert.equal((await t.people[0]!.api(`/rooms/${t.code}`)).status, 403);
});
test("waiting leases expire without silent reenrollment; active disconnects keep seats and server clocks run", async () => {
  const alone = new Client(); await alone.join();
  await db.update(entries).set({ leaseUntil: new Date(Date.now() - 1) }).where(eq(entries.identity, alone.identity));
  assert.equal((await readQuick(alone.identity, null, true)).assignment, null);
  const t = await table(); const first = await start(t.code);
  const expired = structuredClone(first.game); expired.turnDeadline = Date.now() - 1;
  await db.update(rooms).set({ state: expired }).where(eq(rooms.code, t.code));
  await db.update(entries).set({ leaseUntil: new Date(Date.now() - 1) }).where(eq(entries.roomCode, t.code));
  const second = await start(t.code);
  assert.equal(second.game.turnSerial, first.game.turnSerial + 1);
  const status = await readQuick(t.people[0]!.identity, null);
  assert.equal(status.assignment?.status, "playing"); assert.equal(status.assignment?.seats.length, 4);
  assert.ok(status.assignment?.seats.every(p => !p.connected));
});
test("original credential plus linked account remains authoritative; account alone never recovers a seat", async () => {
  const account = `quick-fixture-${randomUUID()}`, a = new Client(account), b = new Client(account);
  const seat = await a.join(true);
  assert.equal((await b.api("/quick-match/join", "POST", b.input(true))).status, 409);
  assert.equal((await b.api(`/rooms/${seat.roomCode}`)).status, 403);
  assert.equal((await a.api("/quick-match", "GET", undefined, { "x-fixture-account": "wrong-fixture-account" })).status, 403);
  assert.equal((await a.api(`/rooms/${seat.roomCode}`)).status, 200);
  const signedGuest = new Client(`quick-fixture-${randomUUID()}`), guestSeat = await signedGuest.join(false);
  const [entry] = await db.select().from(entries).where(eq(entries.identity, signedGuest.identity));
  assert.equal(entry!.userId, null);
  assert.equal((await signedGuest.api(`/rooms/${guestSeat.roomCode}/account`, "POST", { confirm: true })).status, 403);
});
test("public host has no administrative powers and strangers cannot view, join or chat by code", async () => {
  const t = await table(); await start(t.code);
  const a = t.people[0]!, outsider = new Client();
  assert.equal((await outsider.api(`/rooms/${t.code}`)).status, 403);
  assert.equal((await outsider.api(`/rooms/${t.code}/join`, "POST", { name: "Visitor" })).status, 403);
  assert.equal((await outsider.api(`/quick-match/rooms/${t.code}/chat`)).status, 403);
  for (const type of ["start", "pause", "resume", "rematch", "add_cpu", "remove_cpu", "timer", "color", "corner", "set_cpu_difficulty"]) {
    const response = await a.api(`/rooms/${t.code}/action`, "POST", { type, turnSeconds: 0, color: "#e2493d", cornerName: "Other", playerId: t.seats[1]!.meId, cpuDifficulty: "hard" });
    assert.equal(response.status, 403, type);
  }
  const response = await a.api(`/rooms/${t.code}/action`, "POST", { type: "roll" });
  assert.equal(response.status, 200);
});
test("preset messages are deduplicated, rate-limited across table cancellation and contain no private identity", async () => {
  const a = new Client(), b = new Client(), seat = await a.join(); await b.join();
  const path = `/quick-match/rooms/${seat.roomCode}/chat`, requestId = randomUUID();
  for (const bad of [{ requestId, presetId: "free_text" }, { requestId, presetId: "thanks", text: "Contact me" }]) {
    assert.equal((await a.api(path, "POST", bad)).status, 400);
  }
  const first = await a.api(path, "POST", { requestId, presetId: "thanks" });
  assert.equal(first.status, 200); const message = await first.json();
  assert.deepEqual(Object.keys(message).sort(), ["id", "playerId", "alias", "avatarId", "presetId", "createdAt"].sort());
  assert.ok(!JSON.stringify(message).includes(a.identity));
  assert.equal((await a.api(path, "POST", { requestId, presetId: "thanks" })).status, 200);
  assert.equal((await b.api(path, "POST", { requestId, presetId: "thanks" })).status, 409);
  assert.equal((await a.api(path, "POST", { requestId: randomUUID(), presetId: "thanks" })).status, 429);
  await cancelQuick(a.identity, null, false);
  await db.update(limits).set({ lastJoinAt: new Date(Date.now() - 2100) }).where(eq(limits.actorKey, quickActor(a.identity, null)));
  const rejoined = await a.join();
  await assert.rejects(sendQuickMessage(a.identity, null, rejoined.roomCode,
    { requestId: randomUUID(), presetId: "thanks" }), (e: unknown) => e instanceof GameError && e.status === 429);
});
test("mute, block and mute-all filter messages and saved blocks prevent future intentional matching", async () => {
  const a = new Client(), b = new Client(), seat = await a.join(), target = await b.join();
  await sendQuickMessage(b.identity, null, seat.roomCode, { requestId: randomUUID(), presetId: "good_luck" });
  assert.equal((await readQuickChat(a.identity, null, seat.roomCode)).messages.length, 1);
  assert.equal((await setQuickSafety(a.identity, null, seat.roomCode, { muteAll: true })).messages.length, 0);
  await setQuickSafety(a.identity, null, seat.roomCode, { muteAll: false });
  const blocked = await setQuickSafety(a.identity, null, seat.roomCode, { targetPlayerId: target.meId, blocked: true });
  assert.equal(blocked.messages.length, 0); assert.deepEqual(blocked.blockedPlayerIds, [target.meId]);
  await cancelQuick(a.identity, null, false); await cancelQuick(b.identity, null, false);
  await db.update(limits).set({ lastJoinAt: new Date(Date.now() - 2100) })
    .where(inArray(limits.actorKey, [quickActor(a.identity, null), quickActor(b.identity, null)]));
  const left = await a.join(), right = await b.join();
  assert.notEqual(left.roomCode, right.roomCode);
});
test("reports have stable receipts, minimal private evidence, live owner authorization and review-not-ban", async () => {
  const a = new Client(), b = new Client(), seat = await a.join(), target = await b.join();
  await sendQuickMessage(b.identity, null, seat.roomCode, { requestId: randomUUID(), presetId: "well_played" });
  const id = randomUUID(); receipts.add(id);
  const input = { requestId: id, targetPlayerId: target.meId, reason: "spam" as const };
  assert.equal((await reportQuickPlayer(a.identity, null, seat.roomCode, input)).id, id);
  assert.equal((await reportQuickPlayer(a.identity, null, seat.roomCode, input)).id, id);
  await assert.rejects(reportQuickPlayer(a.identity, null, seat.roomCode, { ...input, requestId: randomUUID() }),
    (e: unknown) => e instanceof GameError && e.status === 429);
  assert.equal((await a.api("/admin/quick-match/reports")).status, 401);
  const notOwner = new Client(`quick-fixture-${randomUUID()}`), owner = new Client(`quick-fixture-owner-${randomUUID()}`);
  assert.equal((await notOwner.api("/admin/quick-match/reports", "GET", undefined, { "x-role": "admin" })).status, 403);
  const response = await owner.api("/admin/quick-match/reports"), body = await response.json();
  assert.equal(response.status, 200);
  const report = body.reports.find((r: { id: string }) => r.id === id);
  assert.equal(report.evidence.length, 1);
  assert.deepEqual(Object.keys(report).sort(), ["id", "reporterAlias", "targetAlias", "reason", "evidence", "createdAt", "resolvedAt"].sort());
  assert.ok(!JSON.stringify(report).includes(a.identity));
  assert.equal((await owner.api(`/admin/quick-match/reports/${id}`, "PATCH", { resolved: true })).status, 200);
  assert.equal((await b.api(`/rooms/${seat.roomCode}`)).status, 200, "reviewing a report does not invent a ban");
  const outage = new Client(`quick-fixture-owner-${randomUUID()}-outage`);
  assert.equal((await outage.api("/admin/quick-match/reports")).status, 503);
});
test("unmuting after explicitly linking a new queue entry clears the same device's earlier guest setting", async () => {
  const a = new Client(`quick-fixture-${randomUUID()}`), b = new Client();
  const original = await a.join(), target = await b.join();
  await setQuickSafety(a.identity, a.account, original.roomCode, { targetPlayerId: target.meId, muted: true });
  await cancelQuick(a.identity, a.account, false);
  await db.update(limits).set({ lastJoinAt: new Date(Date.now() - 2100) }).where(eq(limits.actorKey, quickActor(a.identity, null)));
  const linked = await a.join(true);
  assert.ok((await readQuickChat(a.identity, a.account, linked.roomCode)).mutedPlayerIds.includes(target.meId));
  const restored = await setQuickSafety(a.identity, a.account, linked.roomCode, { targetPlayerId: target.meId, muted: false });
  assert.deepEqual(restored.mutedPlayerIds, []);
  assert.equal((await readQuick(a.identity, a.account)).savedSafetyCount, 0);
});
test("actual retention cleanup and account deletion remove public safety attribution", async () => {
  const a = new Client(`quick-fixture-${randomUUID()}`), b = new Client();
  const seat = await a.join(true), target = await b.join();
  await sendQuickMessage(a.identity, a.account, seat.roomCode, { requestId: randomUUID(), presetId: "thanks" }, new Date(Date.now() - 2 * 86400000));
  await setQuickSafety(a.identity, a.account, seat.roomCode, { targetPlayerId: target.meId, muted: true });
  const id = randomUUID(); receipts.add(id);
  await reportQuickPlayer(a.identity, a.account, seat.roomCode, { requestId: id, targetPlayerId: target.meId, reason: "safety" });
  await db.update(reports).set({ createdAt: new Date(Date.now() - 31 * 86400000) }).where(eq(reports.id, id));
  await db.update(relations).set({ updatedAt: new Date(Date.now() - 181 * 86400000) }).where(eq(relations.viewerKey, quickActor(a.identity, a.account)));
  await purgeQuick();
  assert.equal((await db.select().from(messages).where(eq(messages.roomCode, seat.roomCode))).length, 0);
  assert.equal((await db.select().from(reports).where(eq(reports.id, id))).length, 0);
  assert.equal((await db.select().from(relations).where(eq(relations.viewerKey, quickActor(a.identity, a.account)))).length, 0);
  await deleteAccountData(a.account!);
  assert.equal((await db.select().from(entries).where(eq(entries.identity, a.identity))).length, 0);
  assert.equal((await a.api("/quick-match")).status, 410);
});
test("signed native Quick Match keeps its device seat distinct from a browser cookie or unsigned payload", async () => {
  const credential = issueMobileCredential();
  const person = new Client(); person.identity = mobileIdentity(credential);
  const request = (path: string, method = "GET", body?: unknown, token = credential) =>
    fetch(base + path, { method, headers: { "X-Ludi-Guest": token,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const initial = await request("/quick-match");
  assert.equal(initial.status, 200); assert.equal(initial.headers.get("set-cookie"), null);
  const response = await request("/quick-match/join", "POST", person.input());
  assert.equal(response.status, 200);
  const joined = await response.json(), code = joined.assignment.roomCode; codes.add(code);
  assert.equal((await request(`/rooms/${code}`)).status, 200);
  assert.equal((await request("/quick-match/heartbeat", "POST", {})).status, 200);
  const unsigned = credential.split(".")[1];
  const replay = await fetch(`${base}/rooms/${code}`, { headers: { Cookie: `loodie_guest=${unsigned}` } });
  assert.equal(replay.status, 403);
  assert.equal((await request("/quick-match", "GET", undefined, "invalid-native-credential")).status, 403);
});
test("a fresh service process reads the same persisted seat and countdown without shared memory", async () => {
  const a = new Client(), original = await a.join();
  const recovered = JSON.parse(execFileSync(process.execPath, ["generated-artifacts/quick-read.cjs"], {
    input: JSON.stringify({ identity: a.identity, account: null }), encoding: "utf8",
  }));
  assert.equal(recovered.roomCode, original.roomCode); assert.equal(recovered.meId, original.meId);
  assert.equal(recovered.status, original.status); assert.equal(recovered.startsAt, original.startsAt);
});
test("chat history and daily report volume stay bounded", async () => {
  const a = new Client(), b = new Client(), seat = await a.join(), target = await b.join();
  const then = Date.now() - 400_000;
  for (let i = 0; i < 101; i++) await sendQuickMessage(a.identity, null, seat.roomCode,
    { requestId: randomUUID(), presetId: "good_game" }, new Date(then + i * 3100));
  assert.equal((await db.select().from(messages).where(eq(messages.roomCode, seat.roomCode))).length, 100);
  assert.equal((await readQuickChat(b.identity, null, seat.roomCode)).messages.length, 40);
  await db.insert(reports).values(Array.from({ length: 20 }, () => ({
    id: randomUUID(), reporterKey: quickActor(a.identity, null), targetKey: quickActor(b.identity, null),
    reporterAlias: a.input().alias, targetAlias: b.input().alias, reason: "spam", evidence: [],
  })));
  await assert.rejects(reportQuickPlayer(a.identity, null, seat.roomCode,
    { requestId: randomUUID(), targetPlayerId: target.meId, reason: "spam" }),
    (e: unknown) => e instanceof GameError && e.status === 429);
});
test("account deletion wins against concurrent public messages and reports without recreating attribution", async () => {
  const a = new Client(`quick-fixture-${randomUUID()}`), b = new Client(), seat = await a.join(true), target = await b.join();
  await Promise.allSettled([
    sendQuickMessage(a.identity, a.account, seat.roomCode, { requestId: randomUUID(), presetId: "thanks" }),
    reportQuickPlayer(a.identity, a.account, seat.roomCode, { requestId: randomUUID(), targetPlayerId: target.meId, reason: "spam" }),
    deleteAccountData(a.account!),
  ]);
  const key = quickActor(a.identity, a.account);
  assert.equal((await db.select().from(entries).where(eq(entries.identity, a.identity))).length, 0);
  assert.equal((await db.select().from(messages).where(eq(messages.senderKey, key))).length, 0);
  assert.equal((await db.select().from(reports).where(eq(reports.reporterKey, key))).length, 0);
  assert.equal((await a.api("/quick-match")).status, 410);
});
