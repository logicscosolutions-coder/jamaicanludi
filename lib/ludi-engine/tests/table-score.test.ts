import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, createGame, join } from "../src/index.ts";

test("the table score counts each win once and survives a rematch", () => {
  let game = createGame("SCORE", "A", 2, "a");
  join(game, "B", "b");
  for (let round = 1; round <= 2; round++) {
    applyAction(game, "a", { type: "start" });
    const heaven = game.trackLength + 5;
    game.players[0]!.pieces = [heaven - 1, heaven, heaven, heaven];
    game.players[0]!.homeUnlocked = true;
    game.dice = [1, 2];
    game.remainingDice = [0];
    game = applyAction(game, "a", { type: "move", piece: 0, dice: [0] });
    assert.equal(game.status, "finished");
    applyAction(game, "a", { type: "corner", cornerName: "Yard" });
    assert.equal(game.players[0]!.wins, round);
    assert.equal(game.players[1]!.wins, undefined);
    game = applyAction(game, "a", { type: "rematch" });
    assert.equal(game.players[0]!.wins, round);
  }
});
