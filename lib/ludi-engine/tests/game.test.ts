import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, createGame, join, legalMoves, publicGame, type Game } from "../src/index.ts";

function playing(count = 4): Game {
  const game = createGame("DEMO", "Player", count, "human", "Jamaica");
  for (let i = 1; i < count; i++) join(game, `Bot ${i}`, `bot-${i}`, `Corner ${i}`);
  applyAction(game, "human", { type: "start" });
  game.turnIndex = 0;
  return game;
}

test("corner names are trimmed and do not replace player names", () => {
  const game = createGame("ABCD", "Shanice", 4, "host", "  One Love  ");
  join(game, "Andre", "guest", "Trinidad");
  assert.equal(game.players[0].name, "Shanice");
  assert.equal(game.players[0].cornerName, "One Love");
  assert.equal(game.players[1].cornerName, "Trinidad");
  assert.equal(publicGame(game, "guest").players[0].cornerName, "One Love");
});

test("players can rename or clear only their own corner, even out of turn", () => {
  const game = playing();
  applyAction(game, "bot-1", { type: "corner", cornerName: "  Barbados  " });
  assert.equal(game.players[1].cornerName, "Barbados");
  assert.equal(game.players[0].cornerName, "Jamaica");
  applyAction(game, "bot-1", { type: "corner", cornerName: "" });
  assert.equal(game.players[1].cornerName, "");
  assert.throws(() => applyAction(game, "outsider", { type: "corner", cornerName: "No" }), /Join/);
  assert.throws(() => applyAction(game, "human", { type: "corner", cornerName: "a".repeat(25) }), /24/);
});

test("older room snapshots without corner names still work", () => {
  const game = playing();
  game.players.forEach(p => delete p.cornerName);
  assert.equal(publicGame(game, "human").players.length, 4);
  applyAction(game, "human", { type: "corner", cornerName: "Kingston" });
  assert.equal(game.players[0].cornerName, "Kingston");
});

test("only a six releases a piece; remaining die advances it", () => {
  let game = playing();
  game.dice = [6, 3]; game.remainingDice = [0, 1]; game.extraTurn = true;
  assert.ok(!legalMoves(game).some(m => m.dice.length === 1 && m.dice[0] === 1));
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0, 1] });
  assert.equal(game.players[0].pieces[0], 3);
  assert.equal(game.turnIndex, 0);
  assert.equal(game.remainingDice.length, 0);
});

test("captures send single opponents to base and blocks stop opponents", () => {
  let game = playing();
  game.players[0].pieces = [10, -1, -1, -1];
  // Player 1 starts thirteen squares ahead, so its square zero is our 13.
  game.players[1].pieces = [0, -1, -1, -1];
  game.dice = [3, 2]; game.remainingDice = [0, 1];
  assert.ok(legalMoves(game).some(m => m.piece === 0 && m.destination === 13));
  const capture = applyAction(structuredClone(game), "human", { type: "move", piece: 0, dice: [0] });
  assert.equal(capture.players[1].pieces[0], -1);
  game.players[1].pieces = [0, 0, -1, -1];
  assert.ok(!legalMoves(game).some(m => m.destination >= 13));
});

test("home needs an unlocked gate and exact final roll", () => {
  let game = playing();
  game.players[0].pieces = [51, 50, -1, -1];
  game.dice = [1, 2]; game.remainingDice = [0, 1];
  assert.ok(!legalMoves(game).some(m => m.piece === 0));
  game = applyAction(game, "human", { type: "move", piece: 1, dice: [0] });
  assert.equal(game.players[0].homeUnlocked, true);
  assert.ok(legalMoves(game).some(m => m.destination === 53));
  game.players[0].pieces[0] = 56;
  game.dice = [1, 2]; game.remainingDice = [0, 1];
  assert.ok(legalMoves(game).some(m => m.piece === 0 && m.destination === 57));
  assert.ok(!legalMoves(game).some(m => m.piece === 0 && m.dice.includes(1)));
});

test("expanded boards and repeated simulated turns use the same rules", () => {
  for (const count of [2, 4, 6, 10]) {
    let game = playing(count);
    assert.equal(game.trackLength, Math.max(4, count) * 13);
    game.players.forEach(p => { p.pieces = [0, 8, -1, -1]; });
    for (let step = 0; step < 50 && game.status === "playing"; step++) {
      const guest = game.members[game.players[game.turnIndex].id];
      if (!game.remainingDice.length) {
        game = applyAction(game, guest, { type: "roll" });
        assert.ok(game.dice.every(die => die >= 1 && die <= 6));
      } else {
        const move = legalMoves(game)[0];
        assert.ok(move);
        game = applyAction(game, guest, { type: "move", piece: move.piece, dice: move.dice });
      }
    }
    assert.equal(game.players[0].cornerName, "Jamaica");
  }
});

test("rematches retain corner names and reset pieces", () => {
  let game = playing();
  game.status = "finished"; game.winnerId = game.players[0].id;
  game = applyAction(game, "human", { type: "rematch" });
  assert.equal(game.status, "lobby");
  assert.equal(game.players[0].cornerName, "Jamaica");
  assert.deepEqual(game.players[0].pieces, [-1, -1, -1, -1]);
});
