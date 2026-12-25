import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  db, pool, roomsTable, seatAccountsTable as seats,
  gameRoundsTable as ludiRounds, roundResultsTable as ludiResults,
  draftGameRoundsTable as draftRounds, draftRoundResultsTable as draftResults,
  draftMilestoneActionsTable as actions, draftMilestoneDaysTable as days,
  draftMilestoneAwardsTable as awards, draftLeaderboardEnrollmentsTable as enrollments,
  deletedAccountsTable, accountSettingsTable,
} from "@workspace/db";
import { applyDraftAction, createDraftGame, joinDraftGame, legalDraftMoves, DraftError } from "@workspace/ludi-engine/draft";
import { draftAccomplishmentProgress, jamaicaDraftDay } from "../src/lib/draft-accomplishment-model";
import {
  draftRoomKey, draftRoomView, linkDraftSeat, recordDraftRoundStart,
  finalizeDraftRound, commitDraftRoundAction,
} from "../src/lib/draft-records";
import { commitDraftAccomplishments, myDraftAccomplishments } from "../src/lib/draft-accomplishments";
// Unique per account, without digits (long digit runs read as phone numbers).
const draftName = (account: string) => `D ${[...account.slice(-14)].map(c => "abcdefghij"[c.charCodeAt(0) % 10]).join("")}`;
import { draftLeaderboardPage, enrollDraftLeaderboard, myDraftLeaderboard } from "../src/lib/draft-leaderboard";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash } from "../src/lib/account-guard";
import { myAccomplishments } from "../src/lib/accomplishments";

const now = new Date("2026-12-02T17:00:00Z");
const owners: string[] = [];
const roomCodes: string[] = [];
const roundIds: string[] = [];
const ludiRoundIds: string[] = [];
const owner = (label: string) => {
  const id = `${label}-${randomUUID()}`;
  owners.push(id);
  return id;
};

test("Jamaica-day tracking ignores device timezone and daylight-saving changes", () => {
  assert.equal(jamaicaDraftDay(new Date("2026-12-02T04:59:59Z")), "2026-12-01");
  assert.equal(jamaicaDraftDay(new Date("2026-12-02T05:00:00Z")), "2026-12-02");
  assert.equal(jamaicaDraftDay(new Date("2026-07-02T04:30:00Z")), "2026-07-01");
});

test("draws count as completed games, while forfeit wins never count as normal wins", () => {
  const games = [
    { roundId: "win", result: "win", securedAt: new Date("2026-12-01T10:00:00Z") },
    { roundId: "draw", result: "draw", securedAt: new Date("2026-12-01T11:00:00Z") },
    { roundId: "forfeit", result: "forfeit_win", securedAt: new Date("2026-12-01T12:00:00Z") },
    { roundId: "unfinished", result: "unfinished", securedAt: null },
  ];
  const progress = draftAccomplishmentProgress([], games, new Map(), now);
  assert.equal(progress.totals.wins, 1);
  assert.equal(progress.totals.finishes, 2);
  assert.equal(progress.streaks.currentWins, 0);
  assert.equal(progress.milestones.find(m => m.id === "draft-first-win")?.earnedAt, "2026-12-01T10:00:00.000Z");
  assert.equal(progress.milestones.find(m => m.id === "draft-ten-games")?.progress, 2);
});

const testRoom = async () => {
  const code = randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase();
  const roomCode = draftRoomKey(code);
  const darkIdentity = `draft-dark-${randomUUID()}`;
  const lightIdentity = `draft-light-${randomUUID()}`;
  const darkAccount = owner("draft-player");
  const lightAccount = owner("draft-opponent");
  roomCodes.push(roomCode);
  const game = createDraftGame(code, "Dark Player", darkIdentity);
  joinDraftGame(game, "Light Player", lightIdentity);
  await db.insert(roomsTable).values({ code: roomCode, state: game });
  await db.transaction(async tx => {
    await linkDraftSeat(tx, game, darkIdentity, darkAccount);
    await linkDraftSeat(tx, game, lightIdentity, lightAccount);
  });
  const started = structuredClone(game);
  applyDraftAction(started, darkIdentity, { type: "start" });
  const roundId = await db.transaction(async tx => {
    const id = await recordDraftRoundStart(tx, started);
    await tx.update(roomsTable).set({ state: started, recordRoundId: id }).where(eq(roomsTable.code, roomCode));
    return id;
  });
  roundIds.push(roundId);
  return { code, roomCode, darkIdentity, lightIdentity, darkAccount, lightAccount, game: started, roundId };
};

test("seat linking freezes account attribution before play and rejects late linking", async () => {
  const f = await testRoom();
  const dark = f.game.players.find(p => p.side === "dark")!;
  const view = await draftRoomView(f.game, f.darkIdentity, f.darkAccount, f.roundId);
  assert.equal(view.recordingStatus, "recording");
  assert.equal(view.meId, dark.id);
  const wrongAccountView = await draftRoomView(f.game, f.darkIdentity, owner("other-account"), f.roundId);
  assert.equal(wrongAccountView.recordingStatus, "different_account");
  assert.equal(wrongAccountView.meId, null);
  const rows = await db.select().from(draftResults).where(eq(draftResults.roundId, f.roundId));
  assert.equal(rows.find(r => r.playerId === dark.id)?.userId, f.darkAccount);
  await assert.rejects(
    db.transaction(tx => linkDraftSeat(tx, f.game, f.darkIdentity, owner("late-link"))),
    (error: unknown) => error instanceof DraftError && error.status === 409,
  );
});

test("committed moves count once and only for the linked Draughts account", async () => {
  const f = await testRoom();
  const before = structuredClone(f.game);
  const move = legalDraftMoves(f.game)[0]!;
  applyDraftAction(f.game, f.darkIdentity, { type: "move", from: move.from, to: move.to });
  const darkPlayerId = before.players.find(p => before.members[p.id] === f.darkIdentity)!.id;
  f.game.events.push(
    { id: randomUUID(), at: now.getTime(), text: "capture", kind: "capture", actorId: darkPlayerId },
    { id: randomUUID(), at: now.getTime(), text: "king", kind: "king", actorId: darkPlayerId },
  );
  await Promise.all(Array.from({ length: 4 }, () =>
    db.transaction(tx => commitDraftRoundAction(tx, before, f.game, f.roundId, "move", f.darkIdentity, f.darkAccount, now))));
  const moveProgress = await myDraftAccomplishments(f.darkAccount);
  assert.deepEqual([moveProgress.totals.moves, moveProgress.totals.captures, moveProgress.totals.kings], [1, 1, 1]);
  assert.ok(moveProgress.milestones.find(m => m.id === "draft-captures-1")?.earnedAt);
  assert.ok(moveProgress.milestones.find(m => m.id === "draft-kings-1")?.earnedAt);
  assert.equal((await myDraftAccomplishments(f.lightAccount)).totals.moves, 0);
  assert.equal((await db.select().from(actions).where(eq(actions.userId, f.darkAccount))).length, 1);

  const beforeFinish = structuredClone(f.game);
  const finished = structuredClone(f.game);
  finished.status = "finished";
  finished.winner = "dark";
  finished.winReason = "captured_all";
  finished.drawReason = undefined;
  finished.revision++;
  await db.transaction(async tx => {
    await finalizeDraftRound(tx, beforeFinish, finished, f.roundId, now);
    await commitDraftAccomplishments(tx, beforeFinish, finished, f.roundId, darkPlayerId, "finish", f.darkAccount, now);
    await tx.update(roomsTable).set({ state: finished }).where(eq(roomsTable.code, f.roomCode));
  });
  const darkProgress = await myDraftAccomplishments(f.darkAccount);
  const lightProgress = await myDraftAccomplishments(f.lightAccount);
  assert.deepEqual([darkProgress.totals.moves, darkProgress.totals.wins, darkProgress.totals.finishes], [1, 1, 1]);
  assert.deepEqual([lightProgress.totals.wins, lightProgress.totals.finishes], [0, 1]);
  assert.ok(darkProgress.milestones.find(m => m.id === "draft-first-win")?.earnedAt);

  const ludiIds = [randomUUID(), randomUUID()];
  ludiRoundIds.push(...ludiIds);
  await db.insert(ludiRounds).values(ludiIds.map(id => ({ id, roomCode: `ludi-${id}`, playerCount: 2, hasCpu: false })));
  await db.insert(ludiResults).values(ludiIds.map((id, index) => ({
    roundId: id, playerId: `player-${index}`, userId: f.darkAccount, displayName: "Private",
    color: index ? "blue" : "red", finishKind: "home", place: 1,
    securedAt: new Date(now.getTime() + index * 1000),
  })));
  assert.equal((await myAccomplishments(f.darkAccount)).totals.wins, 2);
  assert.equal((await myDraftAccomplishments(f.darkAccount)).totals.wins, 1, "Ludi results never enter Draughts totals");
});

test("guest seats and CPU-controlled players cannot create Draughts human-move activity", async () => {
  const code = randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase();
  const roomCode = draftRoomKey(code);
  const identity = `draft-guest-${randomUUID()}`;
  const guestAccount = owner("draft-guest-unlinked");
  roomCodes.push(roomCode);
  const game = createDraftGame(code, "Guest", identity);
  joinDraftGame(game, "Opponent", `other-${randomUUID()}`);
  await db.insert(roomsTable).values({ code: roomCode, state: game });
  const started = structuredClone(game);
  applyDraftAction(started, identity, { type: "start" });
  const roundId = await db.transaction(async tx => {
    const id = await recordDraftRoundStart(tx, started);
    await tx.update(roomsTable).set({ state: started, recordRoundId: id }).where(eq(roomsTable.code, roomCode));
    return id;
  });
  roundIds.push(roundId);
  assert.equal((await draftRoomView(started, identity, guestAccount, roundId)).recordingStatus, "next_round");
  const before = structuredClone(started);
  const move = legalDraftMoves(started)[0]!;
  applyDraftAction(started, identity, { type: "move", from: move.from, to: move.to });
  await db.transaction(tx => commitDraftRoundAction(tx, before, started, roundId, "move", identity, guestAccount, now));
  const cpuBefore = structuredClone(started);
  const actor = cpuBefore.players.find(p => cpuBefore.members[p.id] === identity)!;
  actor.isCpu = true;
  await db.transaction(tx => commitDraftRoundAction(tx, cpuBefore, started, roundId, "move", identity, guestAccount, now));
  assert.equal((await myDraftAccomplishments(guestAccount)).totals.moves, 0);
  assert.equal((await db.select().from(actions).where(eq(actions.userId, guestAccount))).length, 0);
});

test("Draughts public sharing is opt-in, uses separate aliases, and counts only Draughts wins", async () => {
  const f = await testRoom();
  const darkPlayer = f.game.players.find(p => p.side === "dark")!;
  await db.update(draftResults).set({ result: "win", securedAt: now }).where(and(
    eq(draftResults.roundId, f.roundId),
    eq(draftResults.playerId, darkPlayer.id),
  ));
  const drawAccount = owner("draft-draw");
  const forfeitAccount = owner("draft-forfeit");
  const extraRounds = [drawAccount, forfeitAccount].map(() => randomUUID());
  roundIds.push(...extraRounds);
  await db.insert(draftRounds).values(extraRounds.map((id, i) => ({
    id, roomCode: `DRAFT:${i}-${id}`, finished: true,
  })));
  await db.insert(draftResults).values([
    { roundId: extraRounds[0]!, playerId: "draw-player", userId: drawAccount, displayName: "Private", side: "dark", result: "draw", securedAt: now },
    { roundId: extraRounds[1]!, playerId: "forfeit-player", userId: forfeitAccount, displayName: "Private", side: "dark", result: "forfeit_win", securedAt: now },
  ]);
  assert.equal((await myDraftLeaderboard(f.darkAccount)).enrolled, false);
  const darkAlias = draftName(f.darkAccount);
  const drawAlias = draftName(drawAccount);
  const forfeitAlias = draftName(forfeitAccount);
  const enrolled = await enrollDraftLeaderboard(f.darkAccount, { alias: darkAlias, adultConfirmed: true, publicSharingConsent: true });
  await enrollDraftLeaderboard(drawAccount, { alias: drawAlias, adultConfirmed: true, publicSharingConsent: true });
  await enrollDraftLeaderboard(forfeitAccount, { alias: forfeitAlias, adultConfirmed: true, publicSharingConsent: true });
  assert.equal(enrolled.eligibleWins, 1);
  assert.equal((await myDraftLeaderboard(drawAccount)).eligibleWins, 0);
  assert.equal((await myDraftLeaderboard(forfeitAccount)).eligibleWins, 0);
  const page = await draftLeaderboardPage(0);
  assert.ok(page.entries.some(e => e.alias === darkAlias && e.wins === 1));
  assert.equal(page.entries.find(e => e.alias === drawAlias)?.wins, 0);
  assert.equal(page.entries.find(e => e.alias === forfeitAlias)?.wins, 0);
  assert.equal(page.entries.find(e => e.alias === darkAlias)?.wins, 1);
  assert.ok(page.entries.every(e => Object.keys(e).sort().join(",") === "alias,rank,wins"));
  assert.equal(page.entries[0]?.alias.includes("draft-player"), false);
});

test("account deletion redacts Draughts rooms and removes separate progress and sharing", async () => {
  const f = await testRoom();
  const dark = f.game.players.find(p => p.side === "dark")!;
  await db.insert(days).values({ userId: f.darkAccount, day: "2026-12-02", moves: 2, captures: 1, kings: 0, firstAt: now });
  await db.insert(awards).values({ userId: f.darkAccount, milestoneId: "draft-first-win", earnedAt: now });
  await enrollDraftLeaderboard(f.darkAccount, {
    alias: draftName(f.darkAccount),
    adultConfirmed: true,
    publicSharingConsent: true,
  });
  await deleteAccountData(f.darkAccount);
  const [result] = await db.select().from(draftResults).where(and(eq(draftResults.roundId, f.roundId), eq(draftResults.playerId, dark.id)));
  assert.equal(result?.userId, null);
  assert.equal(result?.displayName, "Deleted player");
  assert.equal((await db.select().from(seats).where(eq(seats.userId, f.darkAccount))).length, 0);
  assert.equal((await db.select().from(days).where(eq(days.userId, f.darkAccount))).length, 0);
  assert.equal((await db.select().from(awards).where(eq(awards.userId, f.darkAccount))).length, 0);
  assert.equal((await db.select().from(enrollments).where(eq(enrollments.userId, f.darkAccount))).length, 0);
  const [room] = await db.select().from(roomsTable).where(eq(roomsTable.code, f.roomCode));
  assert.equal((room.state as typeof f.game).players.find(p => p.id === dark.id)?.name, "Deleted player");
  assert.notEqual((room.state as typeof f.game).hostId, dark.id, "the remaining player can host a rematch");
  assert.ok((room.state as typeof f.game).events.every(e => !e.text.includes("Dark Player")));
});

after(async () => {
  if (ludiRoundIds.length) await db.delete(ludiRounds).where(inArray(ludiRounds.id, ludiRoundIds));
  if (roundIds.length) await db.delete(draftRounds).where(inArray(draftRounds.id, roundIds));
  if (roomCodes.length) {
    await db.delete(seats).where(inArray(seats.roomCode, roomCodes));
    await db.delete(roomsTable).where(inArray(roomsTable.code, roomCodes));
  }
  if (owners.length) {
    await db.delete(enrollments).where(inArray(enrollments.userId, owners));
    await db.delete(actions).where(inArray(actions.userId, owners));
    await db.delete(days).where(inArray(days.userId, owners));
    await db.delete(awards).where(inArray(awards.userId, owners));
    await db.delete(accountSettingsTable).where(inArray(accountSettingsTable.userId, owners));
    await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash, owners.map(accountHash)));
  }
  await pool.end();
});
