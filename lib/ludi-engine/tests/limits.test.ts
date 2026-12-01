import test from "node:test";
import assert from "node:assert/strict";
import { applyAction, createGame, join, MAX_PLAYERS, publicGame } from "../src/index.ts";
import { CreateRoomBody, GetRoomResponse } from "../../api-zod/src/generated/api.ts";
import { legacyLobby, legacyPlaying } from "./legacy-fixture.ts";

test("new creation is limited to integer capacities 2–6 in the engine and HTTP contract", () => {
  assert.equal(MAX_PLAYERS, 6);
  for (const count of [2, 3, 4, 5, 6]) {
    assert.equal(createGame("LIMIT", "Host", count, "host").capacity, count);
    assert.equal(CreateRoomBody.safeParse({ name: "Host", capacity: count }).success, true);
  }
  for (const count of [-1, 0, 1, 7, 8, 9, 10, 11, 2.5, NaN, Infinity]) {
    assert.throws(() => createGame("LIMIT", "Host", count, "host"), /2–6/);
    assert.equal(CreateRoomBody.safeParse({ name: "Host", capacity: count }).success, false);
  }
  assert.ok(GetRoomResponse.safeParse({ ...publicGame(legacyPlaying(10), "seat-0"), completionEvents: [{ name: "ludi_game_completed", player_count: 10, mode: "online", has_cpu: false, outcome: "normal" }] }).success,
    "historical ten-player analytics must remain valid");
});

test("a legacy lobby cannot add a seventh player, but an existing member can reconnect unchanged", () => {
  const game = legacyLobby(10, i => `seat-${i}`, "OLD", 6);
  const before = structuredClone(game);
  assert.throws(() => join(game, "Seventh", "new"), /six/);
  assert.deepEqual(game, before);
  join(game, "Different nickname", "seat-5");
  assert.deepEqual(game, before);
});

test("over-limit starts preserve every seat and colour; voluntary departures allow a new supported round", () => {
  const game = legacyLobby(10);
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "seat-0", { type: "start" }), /Nobody has been removed/);
  assert.deepEqual(game, before);
  for (let i = 6; i < 10; i++) applyAction(game, `seat-${i}`, { type: "leave" });
  const players = structuredClone(game.players);
  applyAction(game, "seat-0", { type: "start" });
  assert.equal(game.capacity, 6);
  assert.equal(game.trackLength, 78);
  assert.deepEqual(game.players, players);
  assert.ok(game.players.every(p => p.pieces.every(n => n === -1)));
});

test("over-limit rematches preserve earned rankings until players choose a supported new round", () => {
  const game = legacyPlaying(10);
  const H = game.trackLength + 5;
  game.players.forEach(p => { p.pieces = [H, H, H, H]; });
  game.finishOrder = game.players.map(p => p.id);
  game.winnerId = game.finishOrder[0]; game.status = "finished";
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "seat-0", { type: "rematch" }), /rankings are safe/);
  assert.deepEqual(game, before);
  for (let i = 6; i < 10; i++) applyAction(game, `seat-${i}`, { type: "leave" });
  assert.deepEqual(game.finishOrder, before.finishOrder);
  const retained = game.players.slice(0, 6).map(p => [p.id, p.color, p.cornerName]);
  applyAction(game, "seat-0", { type: "rematch" });
  assert.equal(game.capacity, 6);
  assert.deepEqual(game.players.map(p => [p.id, p.color, p.cornerName]), retained);
  assert.equal(game.status, "lobby");
  assert.ok(game.players.every(p => p.pieces.every(n => n === -1)));
});

test("active legacy tables keep their seats, geometry, progress and legal exact finishes", () => {
  for (const count of [7, 8, 9, 10]) {
    const game = legacyPlaying(count);
    const H = game.trackLength + 5;
    const others = structuredClone(game.players.slice(1));
    game.players[0].pieces = [H - 1, H, H, H];
    game.dice = [1, 2]; game.remainingDice = [0];
    const result = applyAction(game, "seat-0", { type: "move", piece: 0, dice: [0] });
    assert.equal(result.players.length, count);
    assert.equal(result.capacity, count);
    assert.equal(result.trackLength, count * 13);
    assert.deepEqual(result.players.slice(1), others);
    assert.equal(result.finishOrder![0], result.players[0].id);
    assert.equal(publicGame(result, "seat-0").players.length, count);
  }
});
