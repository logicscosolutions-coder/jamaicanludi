import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, autoRollDue, createGame, join } from "../src/index.ts";

function table() {
  const game = createGame("SKIP", "A", 3, "a");
  join(game, "B", "b");
  join(game, "C", "c");
  applyAction(game, "a", { type: "start" });
  return game;
}

test("a player no roll could move is skipped without rolling", () => {
  const game = table();
  const [a, b] = game.players;
  // B's only man waits at a locked home entrance, with the rest in Heaven.
  b!.pieces = [game.trackLength - 1, game.trackLength + 5, game.trackLength + 5, game.trackLength + 5];
  a!.pieces = [5, -1, -1, -1];
  game.dice = [1, 2];
  game.remainingDice = [0, 1];
  const next = applyAction(game, "a", { type: "move", piece: 0, dice: [0, 1] });
  assert.equal(next.turnIndex, 2);
  assert.ok(next.events.some(e => e.text === "B has no possible move. Turn skipped."));
});

test("auto roll is due only with nothing on the board", () => {
  const game = table();
  assert.equal(autoRollDue(game), true);
  game.players[0]!.pieces = [1, -1, -1, -1];
  assert.equal(autoRollDue(game), false);
});
