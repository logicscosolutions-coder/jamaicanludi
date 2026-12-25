import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import express from "express";
import { eq, inArray } from "drizzle-orm";
import {
  db, pool, leaderboardEnrollmentsTable as enrollments, gameRoundsTable as rounds,
  roundResultsTable as results, deletedAccountsTable, milestoneAwardsTable, milestoneDaysTable,
} from "@workspace/db";
import { GameError } from "@workspace/ludi-engine";
import leaderboardRouter from "../src/routes/leaderboard";
import { nextLeaderboardOffset } from "../src/lib/leaderboard-model";
import { leaderboardPage, myLeaderboard, enrollLeaderboard } from "../src/lib/leaderboard";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash, isDeletedAccount } from "../src/lib/account-guard";
import { accomplishmentProgress, MILESTONES } from "../src/lib/accomplishment-model";
import { preparedAchievementPercent } from "../src/lib/game-center-progress";

const accounts: string[] = [], roundIds: string[] = [];
const account = () => { const id = `leaderboard-fixture-${randomUUID()}`; accounts.push(id); return id; };
const app = express();
app.use(express.json());
// The same local-deletion check as the production root router.
app.use(async (req, res, next) => {
  const id = req.get("x-fixture-account");
  if (id && await isDeletedAccount(id)) { res.status(410).json({ error: "Deleted" }); return; }
  next();
});
app.use("/api", leaderboardRouter);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(err instanceof GameError ? err.status : 500).json({ error: err instanceof GameError ? err.message : "Test request failed" });
});
const server = app.listen(0, "127.0.0.1");
let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
const api = (path: string, owner?: string, method = "GET", body?: unknown, origin?: string) =>
  fetch(`${base}${path}`, {
    method,
    headers: { Origin: origin ?? new URL(base).origin, ...(owner ? { "x-fixture-account": owner } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const nameFor = (owner: string, index = 0) =>
  `${index ? "Q" : "P"} ${[...owner.slice(-14)].map(c => "abcdefghij"[c.charCodeAt(0) % 10]).join("")}`;
const input = (owner: string, index = 0) => ({
  alias: nameFor(owner, index), adultConfirmed: true as const, publicSharingConsent: true as const,
});
async function result(owner: string | null, finishKind = "home", place: number | null = 1, cpu = false) {
  const id = randomUUID(); roundIds.push(id);
  await db.insert(rounds).values({ id, roomCode: `fixture-${id}`, playerCount: 2, hasCpu: cpu });
  await db.insert(results).values({
    roundId: id, playerId: "player-1", userId: owner, displayName: "Private name must not escape",
    color: "red", finishKind, place, securedAt: new Date(),
  });
  return id;
}
async function allEntries() {
  const entries = [];
  for (let offset: number | null = 0; offset !== null;) {
    const page = await leaderboardPage(offset); entries.push(...page.entries); offset = page.nextOffset;
    assert.ok(entries.length <= 10020, "Pagination must terminate");
  }
  return entries;
}
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  if (roundIds.length) await db.delete(rounds).where(inArray(rounds.id, roundIds));
  if (accounts.length) {
    await db.delete(enrollments).where(inArray(enrollments.userId, accounts));
    await db.delete(milestoneAwardsTable).where(inArray(milestoneAwardsTable.userId, accounts));
    await db.delete(milestoneDaysTable).where(inArray(milestoneDaysTable.userId, accounts));
    await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash, accounts.map(accountHash)));
  }
  await pool.end();
});

test("a name belongs to one player, ignoring capitals", async () => {
  const a = account(), b = account();
  await enrollLeaderboard(a, input(a));
  await assert.rejects(enrollLeaderboard(b, { ...input(b), alias: nameFor(a, 0).toUpperCase() }), /already uses that name/);
});

test("only the owner can list and remove public names", async () => {
  process.env.FEEDBACK_OWNER_EMAIL = "owner@board.test";
  const player = account(), owner = `${account()}-owner`;
  accounts.push(owner);
  await enrollLeaderboard(player, input(player));
  const target = { board: "ludi", name: nameFor(player) };
  assert.equal((await api("/admin/leaderboard-names")).status, 401);
  assert.equal((await api("/admin/leaderboard-names", player)).status, 403);
  assert.equal((await api("/admin/leaderboard-names/remove", player, "POST", target)).status, 403);
  const listed = await (await api("/admin/leaderboard-names", owner)).json();
  assert.ok(listed.names.some((n: { name: string }) => n.name === target.name));
  assert.equal((await api("/admin/leaderboard-names/remove", owner, "POST", target)).status, 204);
  assert.equal((await myLeaderboard(player)).enrolled, false);
});

test("default opt-out, public viewing, independent explicit adult consent and player-chosen names", async () => {
  const a = account(), b = account();
  await result(a);
  const privateResponse = await api("/me/leaderboard", a);
  assert.equal(privateResponse.status, 200);
  const state = await privateResponse.json();
  assert.equal(state.enrolled, false); assert.equal(state.position, null); assert.equal(state.eligibleWins, 1);
  assert.deepEqual(state.aliasChoices, []);
  assert.equal((await api("/me/leaderboard")).status, 401);
  assert.equal((await api("/me/leaderboard", undefined, "PUT", input(a))).status, 401);
  for (const bad of [
    { ...input(a), adultConfirmed: false }, { ...input(a), adultConfirmed: "true" },
    { ...input(a), publicSharingConsent: false }, { ...input(a), publicSharingConsent: undefined },
    { ...input(a), profileConsent: true }, { ...input(a), wins: 999 },
    { ...input(a), userId: b }, { ...input(a), alias: "me@example.com" },
    { ...input(a), alias: "www.spam.com" }, { ...input(a), alias: "876 555 0199" }, { ...input(a), alias: "x" },
  ]) assert.equal((await api("/me/leaderboard", a, "PUT", bad)).status, 400);
  assert.equal((await api("/me/leaderboard", a, "PUT", input(a), "https://untrusted.example")).status, 403);
  assert.equal((await api("/me/leaderboard", a, "PUT", input(a))).status, 200);
  assert.equal((await myLeaderboard(b)).enrolled, false);
  const publicResponse = await api("/leaderboard");
  assert.equal(publicResponse.status, 200);
  assert.match(publicResponse.headers.get("cache-control")!, /no-store/);
  const text = await publicResponse.text();
  assert.ok(!text.includes(a) && !text.includes("Private name") && !text.includes("userId"));
  for (const entry of JSON.parse(text).entries) assert.deepEqual(Object.keys(entry).sort(), ["alias", "rank", "wins"]);
});

test("eligible normal wins include CPU tables, exclude other finishes and cannot be client-inflated or duplicated", async () => {
  const a = account();
  const original = await result(a, "home", 1, true);
  await result(a, "home", 1);
  await result(a, "home", 2);
  for (const kind of ["forfeit-win", "left", "last", "unfinished"]) await result(a, kind, kind === "unfinished" ? null : 1);
  await result(null, "home", 1, true); // Guest or CPU identity has no attributed account.
  await Promise.all(Array.from({ length: 4 }, () => db.insert(results).values({
    roundId: original, playerId: "player-1", userId: a, displayName: "Replay", color: "red", finishKind: "home", place: 1,
  }).onConflictDoNothing()));
  const enrolled = await enrollLeaderboard(a, input(a));
  assert.equal(enrolled.eligibleWins, 2); assert.equal(enrolled.position?.wins, 2);
  assert.equal((await api("/me/leaderboard", a, "PUT", { ...input(a), score: 9999 })).status, 400);
  assert.equal((await myLeaderboard(a)).eligibleWins, 2);
});

test("competition ties are fair; pagination is bounded, deterministic and own rank is independent of page", async () => {
  const added: string[] = [];
  for (let i = 0; i < 24; i++) {
    const a = account(); added.push(a);
    if (i < 2) { await result(a); await result(a); }
    await enrollLeaderboard(a, input(a));
  }
  const first = await leaderboardPage(0), repeat = await leaderboardPage(0);
  assert.equal(first.entries.length, 20); assert.deepEqual(first, repeat);
  assert.equal(first.nextOffset, 20);
  const entries = await allEntries();
  const left = (await myLeaderboard(added[0]!)).position!, right = (await myLeaderboard(added[1]!)).position!;
  assert.equal(left.rank, right.rank);
  const zero = (await myLeaderboard(added[23]!)).position!;
  assert.ok(zero.rank >= left.rank + 2);
  for (let i = 1; i < entries.length; i++) {
    const previous = entries[i - 1]!, current = entries[i]!;
    assert.ok(previous.wins >= current.wins);
    if (previous.wins === current.wins) {
      assert.equal(previous.rank, current.rank);
      assert.ok(previous.alias <= current.alias);
    }
  }
  for (const invalid of ["-1", "1.5", "10001", "NaN", "Infinity"]) assert.equal((await api(`/leaderboard?offset=${invalid}`)).status, 400);
  assert.equal((await api("/leaderboard?userId=someone")).status, 400);
  assert.deepEqual((await leaderboardPage(10000)).entries, []);
  assert.equal(nextLeaderboardOffset(9980, 10050), 10000);
  assert.equal(nextLeaderboardOffset(10000, 10050), null);
});

test("withdrawal and alias changes never delete private records or badges; future reads remove public attribution", async () => {
  const a = account();
  await result(a);
  await db.insert(milestoneAwardsTable).values({ userId: a, milestoneId: "first-win", earnedAt: new Date() });
  await enrollLeaderboard(a, input(a));
  const changed = await enrollLeaderboard(a, input(a, 1));
  assert.equal(changed.alias, input(a, 1).alias);
  assert.equal((await api("/me/leaderboard", a, "DELETE", undefined, "https://untrusted.example")).status, 403);
  for (let i = 0; i < 2; i++) assert.equal((await api("/me/leaderboard", a, "DELETE")).status, 204);
  assert.ok(!(await allEntries()).some(e => e.alias === input(a, 1).alias));
  assert.equal((await myLeaderboard(a)).eligibleWins, 1);
  assert.equal((await db.select().from(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, a))).length, 1);
  assert.equal((await enrollLeaderboard(a, input(a))).position?.wins, 1);
});

test("concurrent enrollment is one row; deleted accounts cannot re-enroll behind the write barrier", async () => {
  const a = account();
  await Promise.all([enrollLeaderboard(a, input(a)), enrollLeaderboard(a, input(a, 1))]);
  assert.equal((await db.select().from(enrollments).where(eq(enrollments.userId, a))).length, 1);
  const lock = await pool.connect();
  let deleting: Promise<void> | undefined;
  let late: Promise<unknown> | undefined;
  try {
    await lock.query("begin");
    const { rows: [{ pid }] } = await lock.query("select pg_backend_pid() as pid");
    await lock.query("select pg_advisory_xact_lock(648732901)");
    deleting = deleteAccountData(a);
    const waitFor = async (minimum: number) => {
      for (let i = 0; i < 300; i++) {
        const r = await pool.query("select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid]);
        if (r.rows.length >= minimum) return;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      assert.fail("Expected the privacy barrier to block concurrent work");
    };
    await waitFor(1);
    late = enrollLeaderboard(a, input(a)).then(() => "unexpected success", error => error);
    await waitFor(2);
    await lock.query("commit");
    await deleting;
    const denied = await late;
    assert.ok(denied instanceof GameError);
    assert.equal(denied.status, 410);
  } finally {
    await lock.query("rollback"); lock.release();
    await Promise.allSettled([deleting, late].filter(Boolean));
  }
  assert.equal((await db.select().from(enrollments).where(eq(enrollments.userId, a))).length, 0);
  assert.equal((await api("/me/leaderboard", a, "PUT", input(a))).status, 410);
  assert.ok(!(await allEntries()).some(e => [nameFor(a, 0), nameFor(a, 1)].includes(e.alias)));
});

test("Apple catalog matches existing milestones; percentages are capped and earned streaks never regress", () => {
  const catalog = JSON.parse(readFileSync("docs/game-center/catalog.json", "utf8"));
  assert.equal(catalog.achievements.length, 8);
  assert.equal(catalog.achievements.reduce((sum: number, a: { points: number }) => sum + a.points, 0), 160);
  const unique = new Set();
  for (const a of catalog.achievements) {
    const source = MILESTONES.find(m => m.id === a.milestoneId)!;
    assert.ok(source); assert.equal(source.target, a.target);
    assert.ok(a.points > 0 && a.points <= 100);
    assert.equal(a.hidden, false); assert.equal(a.repeatable, false);
    assert.ok(!unique.has(a.proposedId)); unique.add(a.proposedId);
    const image = readFileSync(`docs/game-center/artwork/${a.artwork}`);
    assert.equal(image.subarray(1, 4).toString(), "PNG");
    assert.equal(image.readUInt32BE(16), 1024); assert.equal(image.readUInt32BE(20), 1024);
    assert.equal(image[24], 8); assert.equal(image[25], 2, "Artwork must be 8-bit RGB without alpha");
    let resolutionFound = false;
    for (let offset = 8; offset < image.length; offset += image.readUInt32BE(offset) + 12) {
      if (image.subarray(offset + 4, offset + 8).toString() !== "pHYs") continue;
      assert.equal(image[offset + 16], 1, "Resolution must use physical units");
      assert.ok(image.readUInt32BE(offset + 8) * 0.0254 >= 72);
      assert.ok(image.readUInt32BE(offset + 12) * 0.0254 >= 72);
      resolutionFound = true;
    }
    assert.equal(resolutionFound, true);
  }
  const progress = accomplishmentProgress([], [], new Map([["win-streak-2", new Date()]]), new Date());
  const streak = progress.milestones.find(m => m.id === "win-streak-2")!;
  assert.equal(preparedAchievementPercent(streak), 100);
  const firstWin = progress.milestones.find(m => m.id === "first-win")!;
  assert.equal(preparedAchievementPercent({ ...firstWin, progress: 100 }), 100);
  assert.equal(preparedAchievementPercent({ ...firstWin, progress: -1 }), 0);
  assert.equal(preparedAchievementPercent({ ...firstWin, progress: NaN }), 0);
  assert.equal(preparedAchievementPercent({ ...firstWin, target: 0 }), 0);
  assert.equal(preparedAchievementPercent({ ...firstWin, target: 5, progress: 2 }), 40);
});
