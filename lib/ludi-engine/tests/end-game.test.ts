import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, createGame, join, committedCompletions, endEarly } from "../src/index.ts";

function started() {
  const game = createGame("ENDING", "Host", 2, "h");
  join(game, "B", "b");
  return applyAction(game, "h", { type: "start" });
}

test("a host cannot end a game whenever they like", () => {
  const game = started();
  assert.throws(() => applyAction(game, "h", { type: "end_game" }));
  assert.throws(() => applyAction(game, "h", { type: "end_after_first" }), /1st place/);
  assert.equal(game.status, "playing");
});

test("closing an abandoned game credits nobody with a win", () => {
  const game = started();
  game.players[1]!.pieces = [20, -1, -1, -1];
  const before = structuredClone(game);
  endEarly(game, "idle");
  assert.equal(game.status, "finished");
  assert.deepEqual(game.finishOrder, [game.players[1]!.id, game.players[0]!.id]);
  assert.ok(game.players.every(p => !p.wins));
  assert.deepEqual(committedCompletions(before, game, "online"), []);
  assert.equal(applyAction(game, "h", { type: "rematch" }).endedEarly, undefined);
});
