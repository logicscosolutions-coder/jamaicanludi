import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, roomsTable, gameRoundsTable, roundResultsTable, seatAccountsTable } from "@workspace/db";
import { applyAction, createGame, join, type Game } from "@workspace/ludi-engine";
import { achievementProgress, seatAccessAllowed } from "../src/lib/record-model";
import { linkSeat, myRecord, roomView } from "../src/lib/records";
import { mutateRoom } from "../src/lib/room-store";
import { milestoneDaysTable, milestoneAwardsTable } from "@workspace/db";

const codes: string[] = [];
const run = randomUUID();
const cleanupAccounts = new Set<string>();
const account = (name: string) => {
  const id = `test-record-${run}-${name}`;
  cleanupAccounts.add(id);
  return id;
};

after(async () => {
  if (codes.length) {
    await db.delete(gameRoundsTable).where(inArray(gameRoundsTable.roomCode, codes));
    await db.delete(roomsTable).where(inArray(roomsTable.code, codes));
  }
  if (cleanupAccounts.size) {
    await db.delete(milestoneDaysTable).where(inArray(milestoneDaysTable.userId, [...cleanupAccounts]));
    await db.delete(milestoneAwardsTable).where(inArray(milestoneAwardsTable.userId, [...cleanupAccounts]));
  }
  await pool.end();
});

async function fixture(names: string[], owners: (string | null)[], cpu = false) {
  const code = `record-test-${randomUUID()}`;
  codes.push(code);
  const guests = names.map((_, i) => `${code}-guest-${i}`);
  const game = createGame(code, names[0], Math.max(2, names.length), guests[0]);
  names.slice(1).forEach((name, i) => join(game, name, guests[i + 1]));
  if (cpu) applyAction(game, guests[0], { type: "add_cpu" });
  await db.insert(roomsTable).values({ code, state: game });
  await db.transaction(async tx => {
    for (let i = 0; i < names.length; i++) if (owners[i]) await linkSeat(tx, game, guests[i], owners[i]!);
  });
  return { code, guests, game, owners };
}

async function start(f: Awaited<ReturnType<typeof fixture>>) {
  return mutateRoom(f.code, f.guests[0], f.owners[0], g => applyAction(g, f.guests[0], { type: "start" }));
}
async function nearFinish(code: string, index: number) {
  const [row] = await db.select().from(roomsTable).where(eq(roomsTable.code, code));
  const g = row.state as Game;
  g.turnIndex = index;
  g.players[index].homeUnlocked = true;
  g.players[index].pieces = [g.trackLength + 5, g.trackLength + 5, g.trackLength + 5, g.trackLength + 4];
  g.dice = [1, 2]; g.remainingDice = [0]; g.extraTurn = false;
  await db.update(roomsTable).set({ state: g }).where(eq(roomsTable.code, code));
}
async function finish(f: Awaited<ReturnType<typeof fixture>>, index: number) {
  await nearFinish(f.code, index);
  return mutateRoom(f.code, f.guests[index], f.owners[index], g => applyAction(g, f.guests[index], { type: "move", piece: 3, dice: [0] }));
}

test("verified records, private attribution and replay-safe round identities", { timeout: 30000 }, async t => {
  await t.test("concurrent starts return one transient receipt and no polling or no-op replay", async () => {
    const f = await fixture(["Guest A", "Guest B"], [null, null]);
    const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => start(f)));
    const receipts = attempts.flatMap(result => result.status === "fulfilled" ? result.value.completionEvents : []);
    assert.deepEqual(receipts, [{
      name: "ludi_game_started", player_count: 2, mode: "online", has_cpu: false, outcome: "normal",
    }]);
    const [stored] = await db.select().from(roomsTable).where(eq(roomsTable.code, f.code));
    assert.equal("completionEvents" in (stored.state as Game), false);
    assert.equal((await roomView(stored.state as Game, f.guests[0], null, stored.recordRoundId)).completionEvents, undefined);
    const noop = await mutateRoom(f.code, f.guests[0], null, game => game);
    assert.deepEqual(noop.completionEvents, []);
  });

  await t.test("account ownership always needs the original cookie and matching account", () => {
    assert.equal(seatAccessAllowed("A", "A"), true);
    assert.equal(seatAccessAllowed("A", "B"), false);
    assert.equal(seatAccessAllowed("A", null), false);
    assert.equal(seatAccessAllowed(undefined, null), true);
  });

  await t.test("first place commits live once, survives leaving, finalizes in place and rematches separately", async () => {
    const owners = ["A", "B", "C", "D"].map(account);
    const f = await fixture(["Record A", "Record B", "Record C", "Record D"], owners);
    assert.equal((await myRecord(owners[0])).summary.matchesPlayed, 0, "a linked lobby is not a played round");
    const opening = await start(f);
    assert.ok(opening.roundId);
    assert.ok(opening.game.players.every(p => p.pieces.every(n => n === -1)), "account tracking must not change the opening rule");
    assert.equal((await myRecord(owners[0])).summary.matchesPlayed, 1);
    await nearFinish(f.code, 0);
    const tries = await Promise.allSettled(Array.from({ length: 5 }, () =>
      mutateRoom(f.code, f.guests[0], owners[0], g => applyAction(g, f.guests[0], { type: "move", piece: 3, dice: [0] }))));
    assert.equal(tries.filter(r => r.status === "fulfilled").length, 1);
    let record = await myRecord(owners[0]);
    assert.equal(record.summary.normalWins, 1);
    assert.equal(record.summary.completedFinishes, 1);
    assert.equal(record.summary.podiumFinishes, 1);
    assert.equal(record.recentResults[0].tableFinished, false);
    assert.ok(record.achievements.find(a => a.id === "first-win")!.earnedAt);
    const securedAt = record.recentResults[0].securedAt;
    const [current] = await db.select().from(roomsTable).where(eq(roomsTable.code, f.code));
    for (let i = 0; i < 3; i++) {
      const view = await roomView(current.state as Game, f.guests[0], owners[0], current.recordRoundId);
      assert.equal(view.recordingStatus, "recording");
      assert.equal("members" in view, false);
      assert.equal(JSON.stringify(view).includes(owners[0]), false);
    }
    const switched = await roomView(current.state as Game, f.guests[0], owners[1], current.recordRoundId);
    assert.equal(switched.meId, null);
    assert.equal(switched.legalMoves.length, 0);
    assert.equal(switched.recordingStatus, "different_account");
    await assert.rejects(() => mutateRoom(f.code, f.guests[0], owners[1], g => g), /different account/);
    await assert.rejects(() => mutateRoom(f.code, f.guests[0], null, g => g), /different account/);
    const elsewhere = await roomView(current.state as Game, "not-the-original-cookie", owners[0], current.recordRoundId);
    assert.equal(elsewhere.meId, f.game.players[0].id, "the signed-in owner automatically reconnects to their own seat across browsers");
    assert.equal(elsewhere.recordingStatus, "recording");
    await mutateRoom(f.code, f.guests[0], owners[0], g => applyAction(g, f.guests[0], { type: "leave" }));
    assert.equal((await myRecord(owners[0])).summary.normalWins, 1, "earned places survive departure");
    await finish(f, 1);
    const final = await finish(f, 2);
    assert.equal(final.game.status, "finished");
    record = await myRecord(owners[0]);
    assert.equal(record.summary.matchesPlayed, 1);
    assert.equal(record.summary.normalWins, 1);
    assert.equal(record.recentResults[0].securedAt, securedAt);
    assert.equal(record.recentResults[0].tableFinished, true);
    assert.equal((await myRecord(owners[1])).recentResults[0].place, 2);
    assert.equal((await myRecord(owners[2])).recentResults[0].place, 3);
    const last = await myRecord(owners[3]);
    assert.equal(last.recentResults[0].finishKind, "last");
    assert.equal(last.summary.completedFinishes, 0);
    await mutateRoom(f.code, f.guests[1], owners[1], g => applyAction(g, f.guests[1], { type: "rematch" }));
    const next = await mutateRoom(f.code, f.guests[1], owners[1], g => applyAction(g, f.guests[1], { type: "start" }));
    assert.equal(next.completionEvents.filter(e => e.name === "ludi_game_started").length, 1, "a newly started rematch has its own receipt");
    assert.notEqual(next.roundId, opening.roundId);
    assert.equal((await myRecord(owners[1])).summary.matchesPlayed, 2);
    assert.equal((await myRecord(owners[0])).summary.matchesPlayed, 1);
    const links = await db.select().from(seatAccountsTable).where(eq(seatAccountsTable.roomCode, f.code));
    assert.equal(links.some(l => l.userId === owners[0]), false, "rematch removes departed-seat bindings, not old results");
  });

  await t.test("first-place-only records one home winner and ranks remaining players by board progress", async () => {
    const owners = ["FP1A", "FP1B", "FP1C", "FP1D"].map(account);
    const f = await fixture(["Only One A", "Only One B", "Only One C", "Only One D"], owners);
    await mutateRoom(f.code, f.guests[0], owners[0], g =>
      applyAction(g, f.guests[0], { type: "first_place_wins", firstPlaceWins: true }));
    const opening = await start(f);
    await nearFinish(f.code, 0);
    const final = await mutateRoom(f.code, f.guests[0], owners[0], g =>
      applyAction(g, f.guests[0], { type: "move", piece: 3, dice: [0] }));
    assert.equal(final.game.status, "finished");
    assert.equal(final.game.finishOrder![0], final.game.players[0]!.id);
    assert.equal(final.game.finishOrder!.length, 4);
    assert.equal(final.roundId, opening.roundId);
    const winner = await myRecord(owners[0]);
    assert.equal(winner.recentResults[0]!.place, 1);
    assert.equal(winner.recentResults[0]!.finishKind, "home");
    assert.equal(winner.recentResults[0]!.tableFinished, true);
    for (const [idx, owner] of owners.slice(1).entries()) {
      const rec = await myRecord(owner);
      const result = rec.recentResults[0]!;
      assert.equal(result.place, idx + 2);
      assert.equal(result.finishKind, "last");
      assert.equal(result.tableFinished, true);
      assert.equal(rec.summary.normalWins, 0);
      assert.equal(rec.summary.completedFinishes, 0);
    }
  });

  await t.test("forfeit wins, forfeits and CPU games are labelled without normal-win badges", async () => {
    const f = await fixture(["Forfeiter", "Remaining"], [account("forfeiter"), account("remaining")]);
    await start(f);
    await mutateRoom(f.code, f.guests[0], f.owners[0], g => applyAction(g, f.guests[0], { type: "leave" }));
    const winner = await myRecord(f.owners[1]!);
    assert.equal(winner.summary.normalWins, 0);
    assert.equal(winner.summary.forfeitWins, 1);
    assert.equal(winner.summary.completedFinishes, 0);
    assert.equal(winner.achievements[0].earnedAt, null);
    assert.equal(winner.recentResults[0].finishKind, "forfeit-win");
    assert.equal((await myRecord(f.owners[0]!)).recentResults[0].finishKind, "forfeited");
    const cpu = await fixture(["CPU host"], [account("cpu")], true);
    await start(cpu);
    const cpuRecord = await myRecord(cpu.owners[0]!);
    assert.equal(cpuRecord.recentResults[0].hasCpu, true);
    assert.equal(cpuRecord.summary.normalWins, 0);
  });

  await t.test("anonymous/legacy rounds, mid-round sign-in and duplicate account seats cannot claim credit", async () => {
    const owner = account("late");
    const f = await fixture(["Guest", "Other"], [null, null]);
    const round = await start(f);
    await assert.rejects(() => db.transaction(tx => linkSeat(tx, round.game, f.guests[0], owner)), /running round cannot be claimed/);
    const outcome = await finish(f, 0);
    assert.equal((await myRecord(owner)).summary.matchesPlayed, 0);
    assert.equal((await roomView(outcome.game, f.guests[0], owner, outcome.roundId)).recordingStatus, "next_round");
    const frozen = await db.select().from(roundResultsTable).where(eq(roundResultsTable.roundId, round.roundId!));
    assert.ok(frozen.every(r => r.userId === null));
    const legacy = await fixture(["Old A", "Old B"], [null, null]);
    applyAction(legacy.game, legacy.guests[0], { type: "start" });
    await db.update(roomsTable).set({ state: legacy.game }).where(eq(roomsTable.code, legacy.code));
    const legacyFinish = await finish(legacy, 0);
    assert.equal(legacyFinish.roundId, null);
    assert.equal((await myRecord(owner)).summary.matchesPlayed, 0);
    const lobby = await fixture(["One", "Two"], [owner, null]);
    await assert.rejects(() => db.transaction(tx => linkSeat(tx, lobby.game, lobby.guests[1], owner)), /already has a seat/);
    const linkedView = await roomView(lobby.game, lobby.guests[0], owner, null);
    assert.equal(linkedView.recordingStatus, "linked");
    await assert.rejects(() => db.transaction(tx => linkSeat(tx, lobby.game, lobby.guests[0], account("thief"))), /already linked/);
  });

  await t.test("badges use earned normal wins and completed personal finishes, with exact unlock dates", () => {
    const dates = Array.from({ length: 10 }, (_, i) => new Date(`2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`));
    const badges = achievementProgress(5, 10, dates.slice(0, 5), dates);
    assert.deepEqual(badges.map(b => b.progress), [1, 5, 10]);
    assert.deepEqual(badges.map(b => b.earnedAt), [dates[0], dates[4], dates[9]].map(d => d.toISOString()));
    const locked = achievementProgress(0, 9, [], dates.slice(0, 9));
    assert.deepEqual(locked.map(b => b.earnedAt), [null, null, null]);
    assert.equal(locked[2].progress, 9);
  });
});
