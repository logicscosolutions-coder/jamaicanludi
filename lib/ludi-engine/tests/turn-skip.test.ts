import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, BIRTH_POSITION, createGame, join } from "../src/index.ts";

// B sits one third of the way round a 3-player, 52-square table.
const B_START = 13;

function table() {
  const game = createGame("SKIP", "A", 3, "a");
  join(game, "B", "b");
  join(game, "C", "c");
  applyAction(game, "a", { type: "start" });
  return game;
}
// A uses both dice on one man, ending A's turn.
function endTurnOfA(game: ReturnType<typeof table>) {
  game.dice = [1, 2];
  game.remainingDice = [0, 1];
  return applyAction(game, "a", { type: "move", piece: 0, dice: [0, 1] });
}
const skipped = "B has no possible move. Turn skipped.";

test("a player with everyone in base still gets a turn, because a six can free them", () => {
  const game = table();
  game.players[0]!.pieces = [5, -1, -1, -1];
  const next = endTurnOfA(game);
  assert.equal(next.turnIndex, 1);
  assert.deepEqual(next.remainingDice, []);
});

test("a block on your gate skips you when nothing else can move", () => {
  const game = table();
  const gate = B_START + BIRTH_POSITION;
  game.players[0]!.pieces = [5, gate, gate, -1];
  const next = endTurnOfA(game);
  assert.equal(next.turnIndex, 2);
  assert.ok(next.events.some(e => e.text === skipped));
});

test("a block right in front skips you", () => {
  const game = table();
  const finished = game.trackLength + 5;
  game.players[1]!.pieces = [10, finished, finished, finished];
  game.players[0]!.pieces = [5, B_START + 11, B_START + 11, -1];
  const next = endTurnOfA(game);
  assert.equal(next.turnIndex, 2);
  assert.ok(next.events.some(e => e.text === skipped));
});

test("a block further ahead leaves you your turn", () => {
  const game = table();
  const finished = game.trackLength + 5;
  game.players[1]!.pieces = [10, finished, finished, finished];
  game.players[0]!.pieces = [5, B_START + 13, B_START + 13, -1];
  assert.equal(endTurnOfA(game).turnIndex, 1);
});

test("a player with every man in Heaven is skipped", () => {
  const game = table();
  game.players[1]!.pieces = Array(4).fill(game.trackLength + 5);
  game.finishOrder = [game.players[1]!.id];
  game.players[0]!.pieces = [5, -1, -1, -1];
  assert.equal(endTurnOfA(game).turnIndex, 2);
});
