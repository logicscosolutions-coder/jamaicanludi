import test from "node:test";
import assert from "node:assert/strict";
import { applyAction, createGame, isWithinPlayerLimit, join, MAX_PLAYERS, publicGame } from "../src/index.ts";
import { CreateRoomBody, GetRoomResponse } from "../../api-zod/src/generated/api.ts";
import { legacyLobby, legacyPlaying } from "./legacy-fixture.ts";

test("new creation is limited to integer capacities 2–4 in the engine and HTTP contract", () => {
  assert.equal(MAX_PLAYERS, 4);
  for (const count of [2, 3, 4]) {
    assert.equal(createGame("LIMIT", "Host", count, "host").capacity, count);
    assert.equal(CreateRoomBody.safeParse({ name: "Host", capacity: count }).success, true);
  }
  for (const count of [-1, 0, 1, 5, 6, 7, 8, 9, 10, 11, 2.5, NaN, Infinity]) {
    assert.throws(() => createGame("LIMIT", "Host", count, "host"), /2–4/);
    assert.equal(CreateRoomBody.safeParse({ name: "Host", capacity: count }).success, false);
  }
  assert.equal(isWithinPlayerLimit(4, 4), true);
  assert.equal(isWithinPlayerLimit(5, 4), false);
  assert.equal(isWithinPlayerLimit(4, 5), false);
  assert.ok(GetRoomResponse.safeParse({ ...publicGame(legacyPlaying(10), "seat-0"), completionEvents: [{ name: "ludi_game_completed", player_count: 10, mode: "online", has_cpu: false, outcome: "normal" }] }).success,
    "historical ten-player analytics must remain valid");
});

test("a legacy lobby blocks both joins and reconnects without changing stored data", () => {
  const game = legacyLobby(10, i => `seat-${i}`, "OLD", 6);
  const before = structuredClone(game);
  assert.throws(() => join(game, "New player", "new"), /more than four seats/);
  assert.deepEqual(game, before);
  assert.throws(() => join(game, "Existing player", "seat-5"), /more than four seats/);
  assert.deepEqual(game, before);
});

test("over-limit starts preserve every seat and colour, even after voluntary departures", () => {
  const game = legacyLobby(10);
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "seat-0", { type: "start" }), /no longer playable/);
  assert.deepEqual(game, before);
  for (let i = 6; i < 10; i++) applyAction(game, `seat-${i}`, { type: "leave" });
  const afterLeave = structuredClone(game);
  assert.throws(() => applyAction(game, "seat-0", { type: "start" }), /no longer playable/);
  assert.deepEqual(game, afterLeave);
});

test("over-limit rematches preserve earned rankings and cannot start another round", () => {
  const game = legacyPlaying(10);
  const H = game.trackLength + 5;
  game.players.forEach(p => { p.pieces = [H, H, H, H]; });
  game.finishOrder = game.players.map(p => p.id);
  game.winnerId = game.finishOrder[0]; game.status = "finished";
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "seat-0", { type: "rematch" }), /no longer playable/);
  assert.deepEqual(game, before);
  for (let i = 6; i < 10; i++) applyAction(game, `seat-${i}`, { type: "leave" });
  assert.deepEqual(game.finishOrder, before.finishOrder);
  const afterLeave = structuredClone(game);
  assert.throws(() => applyAction(game, "seat-0", { type: "rematch" }), /no longer playable/);
  assert.deepEqual(game, afterLeave);
});

test("legacy tables remain serializable for historical results but are outside the player limit", () => {
  for (const count of [7, 8, 9, 10]) {
    const game = legacyPlaying(count);
    assert.equal(isWithinPlayerLimit(game.capacity, game.players.length), false);
    assert.equal(publicGame(game, "seat-0").players.length, count);
  }
});
