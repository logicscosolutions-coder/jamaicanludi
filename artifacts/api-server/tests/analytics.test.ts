import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { and, eq, inArray } from "drizzle-orm";
import {
  db, pool, playerProfilesTable as profiles, analyticsPlayerDaysTable as days,
  analyticsPresenceTable as presence, storeDownloadDaysTable as downloads,
  deletedAccountsTable, gameRoundsTable as rounds, roundResultsTable as results,
} from "@workspace/db";
import { GameError, createGame, join } from "@workspace/ludi-engine";
import router from "../src/routes";
import { saveProfile, removeProfile } from "../src/lib/player-profiles";
import { recordAdultMove, recordTablePresence } from "../src/lib/player-activity";
import { adultAgeBands, jamaicaDay, presenceToken, realReportDay, reportRowsValid, smallGroupCounts } from "../src/lib/analytics-model";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash } from "../src/lib/account-guard";

const owner = `analytics-admin-${randomUUID()}`, player = `analytics-player-${randomUUID()}`;
const disposable = `analytics-delete-${randomUUID()}`;
process.env.FEEDBACK_OWNER_EMAIL = "admin@example.invalid";
process.env.ANALYTICS_FIXTURE_OWNER = owner;
process.env.ANALYTICS_FIXTURE_PLAYER = player;
const app = express();
app.use(express.json({ limit: "16kb" }));
app.use("/api", router);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(err instanceof GameError ? err.status : 500).json({ error: err instanceof Error ? err.message : "Request failed" });
});
const server = app.listen(0, "127.0.0.1");
let base: string;
const roundId = `analytics-round-${randomUUID()}`, identity = `analytics-seat-${randomUUID()}`;
let savedDownloadRow: typeof downloads.$inferSelect | undefined;
let reportZone = "UTC";
const game = createGame(`AT${randomUUID().replaceAll("-", "").slice(0, 4).toUpperCase()}`, "Fixture player", 4, identity);
const answer = { ageBand: "25_34" as const, country: "JM", gender: "prefer_not_to_say" as const, profileConsent: true, usageConsent: false };
const api = (path: string, account?: string, method = "GET", body?: unknown, extra: Record<string, string> = {}) =>
  fetch(`${base}/api${path}`, {
    method, headers: { Origin: base, ...(account ? { "x-fixture-account": account } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  [savedDownloadRow] = await db.select().from(downloads).where(and(eq(downloads.platform, "apple"), eq(downloads.day, "2001-01-01")));
  const [storeConfiguration] = await db.select().from(downloads).where(eq(downloads.platform, "apple")).limit(1);
  reportZone = storeConfiguration?.reportTimeZone || "UTC";
  join(game, "Guest fixture", `analytics-other-${randomUUID()}`);
  game.status = "playing";
  await db.insert(rounds).values({ id: roundId, roomCode: game.code, playerCount: 2, hasCpu: false });
  await db.insert(results).values({ roundId, playerId: game.players[0]!.id, userId: player, displayName: "Fixture player", color: "green" });
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  await db.delete(days).where(inArray(days.userId, [owner, player, disposable]));
  await db.delete(profiles).where(inArray(profiles.userId, [owner, player, disposable]));
  await db.delete(presence).where(eq(presence.roomCode, game.code));
  await db.delete(rounds).where(eq(rounds.id, roundId));
  await db.delete(downloads).where(and(eq(downloads.platform, "apple"), eq(downloads.day, "2001-01-01")));
  if (savedDownloadRow) await db.insert(downloads).values(savedDownloadRow);
  await db.delete(deletedAccountsTable).where(eq(deletedAccountsTable.accountHash, accountHash(disposable)));
  await pool.end();
});

test("analytics model validates real report dates, age ranges and privacy grouping", () => {
  assert.equal(adultAgeBands.length, 6);
  assert.equal(realReportDay("2026-02-30"), false);
  assert.equal(realReportDay("2999-01-01"), false);
  assert.equal(realReportDay("2001-01-01"), true);
  assert.equal(reportRowsValid([{ date: "2001-01-01" }, { date: "2001-01-01" }]), false);
  assert.notEqual(presenceToken(identity, new Date("2026-01-01T12:00:00Z")), presenceToken(identity, new Date("2026-01-02T12:00:00Z")));
  assert.deepEqual(smallGroupCounts(["JM", "JM", "GB", "US"]), [{ label: "Small groups (combined)", count: 4 }]);
});
test("anonymous and non-admin requests cannot read metrics, directory or imports", async () => {
  assert.equal((await api("/me/profile")).status, 401);
  for (const path of ["/admin/analytics", "/admin/analytics/players"]) {
    assert.equal((await api(path)).status, 401);
    assert.equal((await api(path, player)).status, 403);
  }
  assert.equal((await api("/admin/analytics/downloads", player, "POST", {})).status, 403);
  const access = await api("/admin/analytics/access", owner);
  assert.deepEqual(await access.json(), { canRead: true, configured: true });
  assert.match(access.headers.get("cache-control")!, /private, no-store/);
});
test("profiles are optional and private, reject minors, missing consent and identity spoofing", async () => {
  const initial = await (await api("/me/profile", player)).json();
  assert.equal(initial.profileConsent, false);
  for (const body of [
    { ...answer, ageBand: "under_18" }, { ...answer, profileConsent: false },
    { ...answer, ageBand: "" }, { ...answer, userId: owner },
    { ...answer, country: "ZZ" }, { ...answer, gender: "invented" },
  ]) assert.equal((await api("/me/profile", player, "PUT", body)).status, 400);
  assert.equal((await api("/me/profile", player, "PUT", answer, { Origin: "https://elsewhere.invalid" })).status, 403);
  assert.equal((await api("/me/profile", player, "PUT", answer)).status, 200);
  assert.equal((await (await api("/me/profile", owner)).json()).profileConsent, false);
  assert.equal((await (await api("/me/profile", player)).json()).country, "JM");
});
test("only explicitly opted-in, attributed adult moves create optional usage activity", async () => {
  await db.transaction(tx => recordAdultMove(tx, game, identity, player, roundId));
  assert.equal((await db.select().from(days).where(eq(days.userId, player))).length, 0);
  await saveProfile(player, { ...answer, usageConsent: true });
  await db.transaction(tx => recordAdultMove(tx, game, identity, owner, roundId));
  assert.equal((await db.select().from(days).where(eq(days.userId, owner))).length, 0);
  await db.transaction(tx => recordAdultMove(tx, game, identity, player, roundId));
  const [day] = await db.select().from(days).where(eq(days.userId, player));
  assert.equal(day?.day, jamaicaDay()); assert.equal(day?.moves, 1);
  const directory = await (await api("/admin/analytics/players", owner)).json();
  assert.equal(directory.players.find((p: { id: string }) => p.id === player).trackedMoves, 1);
  assert.ok(Array.isArray(directory.frequentPlayers));
  await saveProfile(player, { ...answer, usageConsent: false });
  assert.equal((await db.select().from(days).where(eq(days.userId, player))).length, 0);
  assert.equal((await (await api("/admin/analytics/players", owner)).json()).players.find((p: { id: string }) => p.id === player).lastPlayedAt, null);
});
test("table presence counts seated humans without account or demographic fields", async () => {
  await recordTablePresence(game, "spectator-without-seat");
  assert.equal((await db.select().from(presence).where(eq(presence.roomCode, game.code))).length, 0);
  await recordTablePresence(game, identity);
  await recordTablePresence(game, identity);
  const rows = await db.select().from(presence).where(eq(presence.roomCode, game.code));
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]!).sort(), ["roomCode", "seenAt", "status", "token"]);
  const summary = await api("/admin/analytics?days=7", owner);
  assert.equal(summary.status, 200);
  const data = await summary.json();
  assert.ok(data.onlineHumans >= 1); assert.ok(data.trend.length === 7);
  assert.ok(data.completionRate === null || (data.completionRate >= 0 && data.completionRate <= 100));
  assert.ok(data.downloads.every((source: { firstTimeDownloads: unknown; status: string }) => source.status !== "not_connected" || source.firstTimeDownloads === null));
  assert.equal(data.downloads.find((source: { platform: string }) => source.platform === "google").connectionStatus, "manual_only");
  assert.ok(data.downloads.every((source: { connectionMessage: unknown; coveredDays: number }) => typeof source.connectionMessage === "string" && source.coveredDays >= 0));
});
test("store report imports validate official-source confirmation and replace duplicate days", async () => {
  const input = { platform: "apple", sourceLabel: "Analytics test fixture only", reportTimeZone: reportZone,
    confirmOfficialReport: true, rows: [{ date: "2001-01-01", firstTimeDownloads: 12, redownloads: 3 }] };
  for (const body of [
    { ...input, confirmOfficialReport: false },
    { ...input, rows: [...input.rows, ...input.rows] },
    { ...input, rows: [{ ...input.rows[0], date: "2026-02-30" }] },
    { ...input, rows: [{ ...input.rows[0], firstTimeDownloads: -1 }] },
    { ...input, reportTimeZone: "not/a-zone" },
  ]) assert.equal((await api("/admin/analytics/downloads", owner, "POST", body)).status, 400);
  assert.equal((await api("/admin/analytics/downloads", owner, "POST", input)).status, 200);
  assert.equal((await api("/admin/analytics/downloads", owner, "POST", input)).status, 200);
  const [row] = await db.select().from(downloads).where(and(eq(downloads.platform, "apple"), eq(downloads.day, "2001-01-01")));
  assert.equal(row?.firstTimeDownloads, 12);
});
test("profile removal and account deletion remove optional usage, including stale writes", async () => {
  await saveProfile(player, { ...answer, usageConsent: true });
  await db.transaction(tx => recordAdultMove(tx, game, identity, player, roundId));
  await removeProfile(player);
  assert.equal((await db.select().from(days).where(eq(days.userId, player))).length, 0);
  assert.equal((await db.select().from(profiles).where(eq(profiles.userId, player))).length, 0);
  await saveProfile(disposable, answer);
  await Promise.allSettled([deleteAccountData(disposable), saveProfile(disposable, answer)]);
  assert.equal((await db.select().from(profiles).where(eq(profiles.userId, disposable))).length, 0);
  assert.equal((await api("/me/profile", disposable, "PUT", answer)).status, 410);
});
