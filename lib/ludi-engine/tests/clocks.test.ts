import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, createGame, join, legalMoves, publicGame, type Game } from "../src/index.ts";

function playing(timed = true, count = 2): Game {
  const game = createGame("CLOCKS", "Host", count, "host");
  for (let i = 1; i < count; i++) join(game, `Friend ${i}`, `friend-${i}`);
  if (timed) applyAction(game, "host", { type: "timer", turnSeconds: 60 }, 0);
  applyAction(game, "host", { type: "start" }, 1000);
  game.turnIndex = 0;
  game.players[0].pieces = [0, 10, -1, -1];
  return game;
}

test("casual and old rooms are untimed by default", () => {
  const game = playing(false);
  assert.equal(game.turnSeconds, 0);
  assert.equal(game.turnDeadline, null);
  const before = game.events.map(e => e.id);
  applyAction(game, "host", { type: "game_tick" }, 99999999);
  assert.deepEqual(game.events.map(e => e.id), before);
  delete game.turnSeconds; delete game.paused; delete game.turnDeadline;
  const room = publicGame(game, "host", 123);
  assert.equal(room.turnSeconds, 0);
  assert.equal(room.paused, false);
  assert.equal(room.turnDeadline, null);
  assert.equal(room.serverNow, 123);
});

test("only the host can set 0 or 60 seconds in the lobby", () => {
  const game = createGame("CLOCKS", "Host", 2, "host");
  join(game, "Friend", "friend");
  assert.throws(() => applyAction(game, "friend", { type: "timer", turnSeconds: 60 }), /Only the host/);
  assert.throws(() => applyAction(game, "host", { type: "timer", turnSeconds: 30 }), /60 seconds/);
  applyAction(game, "host", { type: "timer", turnSeconds: 60 }, 0);
  assert.equal(game.turnDeadline, null);
  applyAction(game, "host", { type: "timer", turnSeconds: 0 }, 0);
  assert.equal(game.turnSeconds, 0);
  applyAction(game, "host", { type: "timer", turnSeconds: 60 }, 0);
  applyAction(game, "host", { type: "start" }, 1000);
  assert.equal(game.turnDeadline, 61000);
  assert.throws(() => applyAction(game, "host", { type: "timer", turnSeconds: 0 }, 2000), /before starting/);
});

test("one deadline covers the roll and both dice; partial moves remain after timeout", () => {
  let game = playing();
  game = applyAction(game, "host", { type: "roll" }, 5000);
  assert.equal(game.turnDeadline, 61000);
  game.dice = [6, 3]; game.remainingDice = [0, 1]; game.extraTurn = true;
  game = applyAction(game, "host", { type: "move", piece: 0, dice: [0] }, 11000);
  assert.equal(game.players[0].pieces[0], 6);
  assert.deepEqual(game.remainingDice, [1]);
  assert.equal(game.turnDeadline, 61000);
  game = applyAction(game, "friend-1", { type: "game_tick" }, 61000);
  assert.equal(game.players[0].pieces[0], 6);
  assert.deepEqual(game.remainingDice, []);
  assert.equal(game.extraTurn, false);
  assert.equal(game.turnIndex, 1);
  assert.equal(game.turnDeadline, 121000);
  assert.equal(game.events.filter(e => e.text.includes("ran out of time")).length, 1);
  applyAction(game, "host", { type: "game_tick" }, 61000);
  assert.equal(game.events.filter(e => e.text.includes("ran out of time")).length, 1);
});

test("a move arriving at the deadline expires the turn without applying that move", () => {
  let game = playing();
  game.dice = [3, 2]; game.remainingDice = [0, 1];
  const pieces = [...game.players[0].pieces];
  game = applyAction(game, "host", { type: "move", piece: 0, dice: [0] }, 61000);
  assert.deepEqual(game.players[0].pieces, pieces);
  assert.equal(game.turnIndex, 1);
  assert.equal(game.turnDeadline, 121000);
});

test("new turns and earned six extra turns get a fresh clock", () => {
  for (const extra of [false, true]) {
    let game = playing();
    game.dice = [6, 3]; game.remainingDice = [0, 1]; game.extraTurn = extra;
    game = applyAction(game, "host", { type: "move", piece: 0, dice: [0, 1] }, 2000);
    assert.equal(game.turnIndex, extra ? 0 : 1);
    assert.equal(game.turnDeadline, 62000);
  }
});

test("pause freezes dice, pieces, the deadline and permitted actions until resume", () => {
  let game = playing();
  game.dice = [3, 2]; game.remainingDice = [0, 1];
  game = applyAction(game, "host", { type: "pause" }, 11000);
  assert.equal(game.paused, true);
  assert.equal(game.pausedBy, game.hostId);
  assert.equal(game.turnDeadline, null);
  assert.equal(game.pausedRemainingMs, 50000);
  assert.deepEqual(legalMoves(game), []);
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "host", { type: "roll" }, 12000), /paused/);
  assert.throws(() => applyAction(game, "host", { type: "move", piece: 0, dice: [0] }, 12000), /paused/);
  game = applyAction(game, "friend-1", { type: "game_tick" }, 9999999);
  assert.deepEqual(game, before);
  game = applyAction(game, "host", { type: "resume" }, 90000);
  assert.equal(game.paused, false);
  assert.equal(game.turnDeadline, 140000);
  assert.deepEqual(game.dice, [3, 2]);
  assert.deepEqual(game.remainingDice, [0, 1]);
  assert.ok(legalMoves(game).length);
});

test("pause and resume are host-only, in-game, and idempotent", () => {
  const game = playing();
  assert.throws(() => applyAction(game, "friend-1", { type: "pause" }, 2000), /Only the host/);
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "outsider", { type: "game_tick" }, 999999), /Join/);
  assert.deepEqual(game, before);
  applyAction(game, "host", { type: "pause" }, 3000);
  const events = game.events.length;
  applyAction(game, "host", { type: "pause" }, 999999);
  assert.equal(game.events.length, events);
  assert.equal(game.pausedRemainingMs, 58000);
  assert.throws(() => applyAction(game, "friend-1", { type: "resume" }, 999999), /Only the host/);
  applyAction(game, "host", { type: "resume" }, 1000000);
  assert.equal(game.turnDeadline, 1058000);
  applyAction(game, "host", { type: "resume" }, 1001000);
  assert.equal(game.turnDeadline, 1058000);
});

test("CPU pause preserves its remaining delay across saved snapshots", () => {
  let game = createGame("CPUCLOCK", "Host", 2, "host");
  applyAction(game, "host", { type: "add_cpu" }, 0);
  applyAction(game, "host", { type: "timer", turnSeconds: 60 }, 0);
  applyAction(game, "host", { type: "start" }, 0);
  game.turnIndex = 1; game.cpuNextActionAt = 1100;
  applyAction(game, "host", { type: "pause" }, 500);
  assert.equal(game.cpuPausedRemainingMs, 600);
  const before = game.events.map(e => e.id);
  game = JSON.parse(JSON.stringify(game)) as Game;
  applyAction(game, "host", { type: "game_tick" }, 99999);
  assert.deepEqual(game.events.map(e => e.id), before);
  applyAction(game, "host", { type: "resume" }, 100000);
  assert.equal(game.cpuNextActionAt, 100600);
  const afterResume = game.events.map(e => e.id);
  applyAction(game, "host", { type: "game_tick" }, 100599);
  assert.deepEqual(game.events.map(e => e.id), afterResume);
  game = applyAction(game, "host", { type: "game_tick" }, 100600);
  assert.ok(game.events.some(e => /Computer 1 rolled [1-6] and [1-6]\./.test(e.text)));
});

test("host departure while paused transfers resume rights without starting the next clock", () => {
  let game = playing(true, 3);
  applyAction(game, "host", { type: "pause" }, 10000);
  game = applyAction(game, "host", { type: "leave" }, 20000);
  assert.equal(game.hostId, game.players[1].id);
  assert.equal(game.paused, true);
  assert.equal(game.turnIndex, 1);
  assert.equal(game.turnDeadline, null);
  assert.equal(game.pausedRemainingMs, 60000);
  applyAction(game, "friend-1", { type: "resume" }, 1000000);
  assert.equal(game.turnDeadline, 1060000);
});

test("finishing, leaving and rematches clear frozen clocks but retain timer preference", () => {
  let game = playing();
  applyAction(game, "host", { type: "pause" }, 2000);
  game = applyAction(game, "friend-1", { type: "leave" }, 3000);
  assert.equal(game.status, "finished");
  assert.equal(game.paused, false);
  assert.equal(game.turnDeadline, null);
  game = applyAction(game, "host", { type: "rematch" }, 4000);
  assert.equal(game.status, "lobby");
  assert.equal(game.turnSeconds, 60);
  assert.equal(game.pausedRemainingMs, null);
});

test("corner changes don't restart the clock and public snapshots hide private clocks", () => {
  let game = playing();
  game = applyAction(game, "host", { type: "corner", cornerName: "Jamaica" }, 11000);
  assert.equal(game.turnDeadline, 61000);
  game = applyAction(game, "host", { type: "pause" }, 12000);
  game = applyAction(game, "friend-1", { type: "corner", cornerName: "Trinidad" }, 999999);
  assert.equal(game.pausedRemainingMs, 49000);
  const room = publicGame(game, "host", 999999);
  assert.equal(room.pausedRemainingMs, 49000);
  for (const field of ["members", "departed", "cpuNextActionAt", "cpuPausedRemainingMs", "turnSerial"]) {
    assert.ok(!(field in room));
  }
});
