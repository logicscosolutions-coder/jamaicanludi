import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, createGame, join, committedCompletions } from "../src/index.ts";

function started() {
  const game = createGame("ENDING", "Host", 2, "h");
  join(game, "B", "b");
  return applyAction(game, "h", { type: "start" });
}

test("only the host can end a game early, and nobody is credited with a win", () => {
  const game = started();
  game.players[1]!.pieces = [20, -1, -1, -1];
  assert.throws(() => applyAction(game, "b", { type: "end_game" }), /Only the host/);
  const before = structuredClone(game);
  const done = applyAction(applyAction(game, "h", { type: "pause" }), "h", { type: "end_game" });
  assert.equal(done.status, "finished");
  assert.equal(done.endedEarly, true);
  assert.equal(done.paused, false);
  assert.deepEqual(done.finishOrder, [done.players[1]!.id, done.players[0]!.id]);
  assert.ok(done.players.every(p => !p.wins));
  assert.deepEqual(committedCompletions(before, done, "online"), []);
  assert.equal(applyAction(done, "h", { type: "rematch" }).endedEarly, undefined);
});
