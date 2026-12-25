import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, createGame, join } from "../src/index.ts";

function started() {
  const game = createGame("AGAIN", "Host", 3, "h");
  join(game, "B", "b");
  join(game, "C", "c");
  return applyAction(game, "h", { type: "start" });
}

test("a game that ends on a paused table can still be run back", () => {
  let game = applyAction(started(), "h", { type: "pause" });
  game = applyAction(game, "b", { type: "leave" });
  game = applyAction(game, "c", { type: "leave" });
  assert.equal(game.status, "finished");
  assert.equal(game.paused, false);
  assert.equal(applyAction(game, "h", { type: "rematch" }).status, "lobby");
});

test("a table saved as finished and paused is unstuck by a rematch", () => {
  const game = started();
  game.status = "finished";
  game.paused = true;
  const next = applyAction(game, "h", { type: "rematch" });
  assert.equal(next.status, "lobby");
  assert.equal(next.paused, false);
});
