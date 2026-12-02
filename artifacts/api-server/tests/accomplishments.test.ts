import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, roomsTable, gameRoundsTable, roundResultsTable, milestoneDaysTable, milestoneAwardsTable, milestoneMovesTable, seatAccountsTable } from "@workspace/db";
import { applyAction, createGame, join, legalMoves, type Game } from "@workspace/ludi-engine";
import { accomplishmentProgress, jamaicaDay, type DayActivity, type ResolvedRound } from "../src/lib/accomplishment-model";
import { linkSeat, roomView } from "../src/lib/records";
import { commitAccomplishments, myAccomplishments } from "../src/lib/accomplishments";
import { mutateRoom } from "../src/lib/room-store";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash } from "../src/lib/account-guard";
import { deletedAccountsTable } from "@workspace/db";
import { GetMyAccomplishmentsResponse, GetRoomResponse } from "@workspace/api-zod";
import { accountSettingsTable } from "@workspace/db";
import { mySettings, updateSettings } from "../src/lib/account-settings";

const now = new Date("2026-12-02T17:00:00Z");
const day = (value: string, moves = 1): DayActivity => ({ day: value, moves, kills: 0, blocks: 0, heaven: 0, firstAt: new Date(`${value}T12:00:00Z`) });
const round = (id: string, at: string, finishKind = "home", place: number | null = 1): ResolvedRound => ({ roundId: id, securedAt: new Date(at), finishKind, place });

test("Jamaica day boundaries ignore device zones and US daylight saving", () => {
  assert.equal(jamaicaDay(new Date("2026-12-02T04:59:59Z")), "2026-12-01");
  assert.equal(jamaicaDay(new Date("2026-12-02T05:00:00Z")), "2026-12-02");
  assert.equal(jamaicaDay(new Date("2026-07-02T04:30:00Z")), "2026-07-01");
});

test("daily activity stays alive yesterday, expires after a gap and preserves best/earned badges", () => {
  const activity = ["2026-11-29", "2026-11-30", "2026-12-01"].map(d => day(d, 2));
  const earned = new Date("2026-12-01T14:00:00Z");
  const awards = new Map([["daily-streak-3", earned]]);
  const a = accomplishmentProgress(activity, [], awards, now);
  assert.equal(a.streaks.currentDays, 3);
  assert.equal(a.daily.playedToday, false);
  assert.equal(a.daily.resetAt, "2026-12-03T05:00:00.000Z");
  assert.equal(a.daily.goals[0].progress, 0);
  const b = accomplishmentProgress(activity, [], awards, new Date("2026-12-03T17:00:00Z"));
  assert.equal(b.streaks.currentDays, 0);
  assert.equal(b.streaks.bestDays, 3);
  assert.equal(b.milestones.find(m => m.id === "daily-streak-3")?.earnedAt, earned.toISOString());
  assert.equal(b.summary.points, a.summary.points);
  assert.equal(b.daily.week.length, 7);
  assert.equal(b.daily.week.filter(d => d.active).length, 3);
});

test("wins are resolved in server time order; unfinished rounds do not break a streak, forfeits do", () => {
  const rounds = [
    round("b", "2026-12-01T12:00:00Z"), round("a", "2026-12-01T11:00:00Z"),
    { ...round("unfinished", "2026-12-01T13:00:00Z"), finishKind: "unfinished", securedAt: null },
  ];
  const a = accomplishmentProgress([], rounds, new Map(), now);
  assert.equal(a.streaks.currentWins, 2);
  assert.ok(a.milestones.find(m => m.id === "win-streak-2")?.earnedAt);
  for (const kind of ["last", "forfeited", "forfeit-win"]) {
    const b = accomplishmentProgress([], [...rounds, round("lost", "2026-12-01T14:00:00Z", kind)], new Map(), now);
    assert.equal(b.streaks.currentWins, 0);
    assert.equal(b.streaks.bestWins, 2);
    assert.ok(b.milestones.find(m => m.id === "win-streak-2")?.earnedAt);
    assert.equal(b.totals.wins, 2);
  }
  assert.equal(a.milestones.find(m => m.id === "first-win")?.earnedAt, "2026-12-01T11:00:00.000Z");
});

const codes: string[] = [];
const owners: string[] = [];
after(async () => {
  if (codes.length) {
    await db.delete(gameRoundsTable).where(inArray(gameRoundsTable.roomCode, codes));
    await db.delete(roomsTable).where(inArray(roomsTable.code, codes));
  }
  if (owners.length) {
    await db.delete(milestoneDaysTable).where(inArray(milestoneDaysTable.userId, owners));
    await db.delete(milestoneAwardsTable).where(inArray(milestoneAwardsTable.userId, owners));
    await db.delete(milestoneMovesTable).where(inArray(milestoneMovesTable.userId, owners));
    await db.delete(accountSettingsTable).where(inArray(accountSettingsTable.userId, owners));
    await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash, owners.map(accountHash)));
  }
  await pool.end();
});

async function fixture(linked = true, cpu = false) {
  const code = `milestone-test-${randomUUID()}`, owner = `milestone-owner-${randomUUID()}`;
  codes.push(code); owners.push(owner);
  const guest = `${code}-guest`, other = `${code}-other`;
  const game = createGame(code, "Milestone tester", 2, guest);
  if (cpu) applyAction(game, guest, { type: "add_cpu" });
  else join(game, "Milestone opponent", other);
  await db.insert(roomsTable).values({ code, state: game });
  if (linked) await db.transaction(tx => linkSeat(tx, game, guest, owner));
  const started = await mutateRoom(code, guest, linked ? owner : null, g => applyAction(g, guest, { type: "start" }));
  return { code, owner, guest, other, roundId: started.roundId! };
}
async function arrange(code: string, pieces: number[], dice = [1, 2], opponent?: number[]) {
  const [row] = await db.select().from(roomsTable).where(eq(roomsTable.code, code));
  const g = row.state as Game;
  g.turnIndex = 0; g.players[0].pieces = pieces; g.dice = dice; g.remainingDice = [0]; g.extraTurn = false;
  if (opponent) g.players[1].pieces = opponent;
  await db.update(roomsTable).set({ state: g }).where(eq(roomsTable.code, code));
  return structuredClone(g);
}

test("committed moves persist once across retries; hypothetical legal moves and reloads do not count", async () => {
  const f = await fixture();
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 0);
  const before = await arrange(f.code, [5, -1, -1, -1]);
  assert.ok(legalMoves(before).length);
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 0);
  const tries = await Promise.allSettled(Array.from({ length: 4 }, () =>
    mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }))));
  const success = tries.filter(r => r.status === "fulfilled");
  assert.equal(success.length, 1);
  const afterMove = success[0].status === "fulfilled" ? success[0].value.game : before;
  const a = await myAccomplishments(f.owner);
  assert.doesNotThrow(() => GetMyAccomplishmentsResponse.parse(a), "the real response must match both clients' generated contract");
  assert.equal(a.totals.moves, 1); assert.equal(a.totals.activeDays, 1);
  assert.equal(a.daily.playedToday, true); assert.equal(a.daily.goals[0].progress, 1);
  await db.transaction(tx => commitAccomplishments(tx, before, afterMove, f.roundId, new Date()));
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 1);
  await mutateRoom(f.code, f.guest, f.owner, g => g);
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 1);
  assert.equal((await myAccomplishments("unrelated-account")).totals.moves, 0);
});

test("actual kill, block and Heaven events award permanent badges; polling and old events cannot replay them", async () => {
  const f = await fixture();
  // Two players occupy opposite corners: the opponent starts 26 squares later.
  await arrange(f.code, [5, -1, -1, -1], [1, 2], [32, -1, -1, -1]);
  const killed = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.ok(killed.game.events.some(e => e.kind === "kill"));
  assert.deepEqual(killed.milestoneAnnouncements.map(a => a.id), ["kills-1"]);
  const award = (await db.select().from(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, f.owner)))[0];
  assert.ok(award.announcementSeenAt, "account-scoped consumption commits with the earned award");
  assert.equal(killed.milestoneAnnouncements[0].earnedAt, award.earnedAt.toISOString());
  const delivered = { ...await roomView(killed.game, f.guest, f.owner, f.roundId), milestoneAnnouncements: killed.milestoneAnnouncements };
  assert.doesNotThrow(() => GetRoomResponse.parse(delivered));
  const pointsAfterKill = (await myAccomplishments(f.owner)).summary.points;
  for (const account of [f.owner, null, "another-device-account"]) {
    const view = await roomView(killed.game, f.guest, account, f.roundId);
    assert.equal(view.milestoneAnnouncements, undefined, "GET/join/reload views never carry award receipts");
  }
  const paused = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "pause" }));
  const resumed = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "resume" }));
  const poll = await mutateRoom(f.code, f.guest, f.owner, g => g);
  for (const response of [paused, resumed, poll]) assert.deepEqual(response.milestoneAnnouncements, []);
  assert.equal((await myAccomplishments(f.owner)).summary.points, pointsAfterKill, "display/resume never awards points");
  await arrange(f.code, [5, -1, -1, -1], [1, 2], [32, -1, -1, -1]);
  const secondKill = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.deepEqual(secondKill.milestoneAnnouncements, [], "the next move cannot redispatch a seen badge");
  await arrange(f.code, [5, 6, -1, -1]);
  await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  await arrange(f.code, [56, -1, -1, -1]);
  await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  const a = await myAccomplishments(f.owner);
  assert.deepEqual([a.totals.moves, a.totals.kills, a.totals.blocks, a.totals.heaven], [4, 2, 1, 1]);
  for (const id of ["kills-1", "blocks-1", "heaven-1"]) assert.ok(a.milestones.find(m => m.id === id)?.earnedAt);
  const again = await myAccomplishments(f.owner);
  assert.deepEqual(again, a);
  assert.equal(a.daily.goals.find(g => g.id === "daily-kill")?.progress, 1);
  assert.equal(a.daily.goals.find(g => g.id === "daily-heaven")?.progress, 1);
  // The same committed transaction receipt never awards a second time.
  const receipt = await db.select().from(milestoneMovesTable).where(eq(milestoneMovesTable.userId, f.owner));
  assert.equal(receipt.length, 4);
  await deleteAccountData(f.owner);
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 0);
  assert.equal((await db.select().from(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, f.owner))).length, 0);
});

test("muted milestones stay earned and consumed; enabling messages only announces future awards", async () => {
  const f = await fixture();
  assert.deepEqual(await mySettings(f.owner), { milestoneMessagesEnabled: true });
  await updateSettings(f.owner, false);
  await arrange(f.code, [5, -1, -1, -1], [1, 2], [32, -1, -1, -1]);
  const killed = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.deepEqual(killed.milestoneAnnouncements, []);
  assert.ok(killed.game.events.some(e => e.kind === "kill"), "muting cannot change the legal move");
  const progress = await myAccomplishments(f.owner);
  assert.equal(progress.totals.kills, 1);
  assert.ok(progress.summary.points > 0);
  assert.ok(progress.milestones.find(m => m.id === "kills-1")?.earnedAt);
  const [award] = await db.select().from(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, f.owner));
  assert.ok(award.announcementSeenAt, "a muted notice is consumed in the earning transaction");
  await updateSettings(f.owner, true);
  assert.deepEqual(await myAccomplishments(f.owner), progress, "settings never remove or re-award history");
  assert.equal((await roomView(killed.game, f.guest, f.owner, f.roundId)).milestoneAnnouncements, undefined);
  await arrange(f.code, [5, -1, -1, -1], [1, 2], [32, -1, -1, -1]);
  const repeated = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.deepEqual(repeated.milestoneAnnouncements, []);
  await arrange(f.code, [56, -1, -1, -1]);
  const future = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.deepEqual(future.milestoneAnnouncements.map(a => a.id), ["heaven-1"]);
});

test("anonymous and legacy-unattributed seats never gain official progress", async () => {
  const f = await fixture(false);
  await arrange(f.code, [5, -1, -1, -1]);
  await mutateRoom(f.code, f.guest, null, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 0);
  const linked = await fixture();
  await arrange(linked.code, [5, -1, -1, -1]);
  await db.update(roomsTable).set({ recordRoundId: null }).where(eq(roomsTable.code, linked.code));
  await mutateRoom(linked.code, linked.guest, linked.owner, g => applyAction(g, linked.guest, { type: "move", piece: 0, dice: [0] }));
  assert.equal((await myAccomplishments(linked.owner)).totals.moves, 0);
});

test("CPU piece moves never extend the human account's daily play", async () => {
  const f = await fixture(true, true);
  const g = await arrange(f.code, [-1, -1, -1, -1]);
  g.turnIndex = 1;
  g.players[1].pieces = [5, -1, -1, -1];
  g.cpuNextActionAt = Date.now() - 10000;
  await db.update(roomsTable).set({ state: g }).where(eq(roomsTable.code, f.code));
  const changed = await mutateRoom(f.code, f.guest, f.owner, game => applyAction(game, f.guest, { type: "cpu_tick" }));
  assert.deepEqual(changed.milestoneAnnouncements, []);
  assert.notDeepEqual(changed.game.players[1].pieces, g.players[1].pieces);
  assert.equal((await myAccomplishments(f.owner)).totals.moves, 0);
  assert.equal((await myAccomplishments(f.owner)).daily.playedToday, false);
});

test("concurrent rooms preserve both moves and give one cosmetic milestone award", async () => {
  const a = await fixture(), b = await fixture();
  await db.update(roundResultsTable).set({ userId: a.owner }).where(eq(roundResultsTable.userId, b.owner));
  await db.update(seatAccountsTable).set({ userId: a.owner }).where(eq(seatAccountsTable.userId, b.owner));
  await arrange(a.code, [5, -1, -1, -1]);
  await arrange(b.code, [5, -1, -1, -1]);
  // Seed only this test account's earlier counter, just below its next move badge.
  const at = new Date();
  await db.insert(milestoneDaysTable).values({ userId: a.owner, day: jamaicaDay(at), moves: 9, kills: 0, blocks: 0, heaven: 0, firstAt: at });
  const responses = await Promise.all([
    mutateRoom(a.code, a.guest, a.owner, g => applyAction(g, a.guest, { type: "move", piece: 0, dice: [0] })),
    mutateRoom(b.code, b.guest, a.owner, g => applyAction(g, b.guest, { type: "move", piece: 0, dice: [0] })),
  ]);
  assert.deepEqual(responses.flatMap(r => r.milestoneAnnouncements.map(a => a.id)), ["moves-10"]);
  const result = await myAccomplishments(a.owner);
  assert.equal(result.totals.moves, 11);
  const badges = await db.select().from(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, a.owner));
  assert.equal(badges.filter(b => b.milestoneId === "moves-10").length, 1);
});

test("historical counters are silently baselined, while the next fresh threshold is announced", async () => {
  const f = await fixture();
  const at = new Date();
  await db.insert(milestoneDaysTable).values({ userId: f.owner, day: jamaicaDay(at), moves: 99, kills: 1, firstAt: at });
  await arrange(f.code, [5, -1, -1, -1]);
  const response = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.deepEqual(response.milestoneAnnouncements.map(a => a.id), ["moves-100"]);
  const awards = await db.select().from(milestoneAwardsTable).where(eq(milestoneAwardsTable.userId, f.owner));
  assert.ok(awards.every(a => a.announcementSeenAt));
  assert.ok(awards.some(a => a.milestoneId === "moves-10"));
  assert.ok(awards.some(a => a.milestoneId === "kills-1"));
});

test("a real first-place move announces only the mover's fresh award", async () => {
  const f = await fixture();
  await arrange(f.code, [56, 57, 57, 57]);
  const response = await mutateRoom(f.code, f.guest, f.owner, g => applyAction(g, f.guest, { type: "move", piece: 0, dice: [0] }));
  assert.deepEqual(new Set(response.milestoneAnnouncements.map(a => a.id)), new Set(["first-win", "heaven-1"]));
  assert.ok(response.milestoneAnnouncements.every(a => !!a.earnedAt && !!a.title));
});
