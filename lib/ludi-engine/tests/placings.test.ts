import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, COLORS, createGame, join, ordinal, publicGame, type Game } from "../src/index.ts";
import { legacyPlaying } from "./legacy-fixture.ts";

function table(count = 4) {
  if (count > 4) return legacyPlaying(count);
  const game = createGame("PLACES", "Player 0", count, "seat-0");
  for (let i = 1; i < count; i++) join(game, `Player ${i}`, `seat-${i}`);
  applyAction(game, "seat-0", { type: "start" }, 1000);
  game.turnIndex = 0;
  return game;
}
function ready(game: Game, seat: number) {
  game.turnIndex = seat;
  game.players[seat]!.homeUnlocked = true;
  const H = game.trackLength + 5;
  game.players[seat].pieces = [H - 1, H, H, H];
  game.dice = [1, 6]; game.remainingDice = [0, 1]; game.extraTurn = true;
}
function finish(game: Game, seat: number, now = 2000) {
  ready(game, seat);
  return applyAction(game, `seat-${seat}`, { type: "move", piece: 0, dice: [0] }, now);
}

test("2–10 players keep first place and play through the other places, without seating order deciding ties", () => {
  for (let count = 2; count <= 10; count++) {
    let game = table(count);
    const seats = Array.from({ length: count }, (_, i) => count - i - 1);
    for (let i = 0; i < count - 1; i++) {
      game = finish(game, seats[i]);
      assert.equal(game.winnerId, game.players[seats[0]].id);
      assert.equal(game.status, i === count - 2 ? "finished" : "playing");
      if (game.status === "playing") {
        assert.equal(game.extraTurn, false, "a finisher must forfeit a pending six bonus");
        assert.equal(game.remainingDice.length, 0);
        assert.ok(!game.finishOrder!.includes(game.players[game.turnIndex].id));
        const p = publicGame(game, `seat-${seats[i]}`);
        assert.deepEqual(p.legalMoves, []);
        assert.throws(() => applyAction(game, `seat-${seats[i]}`, { type: "roll" }, 2100), /Wait/);
      }
    }
    assert.deepEqual(game.finishOrder, seats.map(s => game.players[s].id));
    assert.equal(game.players[seats.at(-1)!].pieces.filter(p => p === game.trackLength + 5).length, 0,
      "the last player is placed without having to finish all pieces");
    assert.equal(game.events.filter(e => e.kind === "win").length, 1);
    assert.equal(game.turnDeadline, null);
    assert.equal(game.cpuNextActionAt, undefined);
  }
});

test("first-place-only ends at the first Heaven finish and keeps later places unassigned", () => {
  let game = createGame("FIRST1", "Player 0", 4, "seat-0");
  for (let i = 1; i < 4; i++) join(game, `Player ${i}`, `seat-${i}`);
  assert.equal(game.firstPlaceWins, false, "the optional rule starts off");
  assert.throws(() => applyAction(game, "seat-1", { type: "first_place_wins", firstPlaceWins: true }), /Only the host/);
  game = applyAction(game, "seat-0", { type: "first_place_wins", firstPlaceWins: true });
  game = applyAction(game, "seat-0", { type: "start" }, 1000);
  assert.throws(() => applyAction(game, "seat-0", { type: "first_place_wins", firstPlaceWins: false }), /before starting/);
  game = finish(game, 2);
  const winner = game.players[2]!.id;
  assert.equal(game.status, "finished");
  assert.equal(game.winnerId, winner);
  assert.deepEqual(game.finishOrder, [winner]);
  assert.equal(game.remainingDice.length, 0);
  assert.equal(game.extraTurn, false);
  assert.ok(game.players.filter(p => p.id !== winner).every(p => !p.pieces.every(v => v === game.trackLength + 5)));
  assert.equal(publicGame(game, "seat-0").firstPlaceWins, true);
  assert.match(game.events.at(-1)!.text, /No other places are awarded/);

  game = JSON.parse(JSON.stringify(game)) as Game;
  game = applyAction(game, "seat-0", { type: "rematch" });
  assert.equal(game.firstPlaceWins, true, "the house rule carries into a rematch");
  assert.deepEqual(game.finishOrder, []);
});

test("four-player order survives serialization, skipped turns, host departure and a forfeit", () => {
  let game = finish(table(), 0);
  const winner = game.players[0].id;
  game = JSON.parse(JSON.stringify(game));
  const finishedPieces = [...game.players[0].pieces];
  game = applyAction(game, "seat-0", { type: "leave" }, 2100);
  assert.equal(game.status, "playing");
  assert.equal(game.hostId, game.players[1].id);
  assert.deepEqual(game.players[0].pieces, finishedPieces);
  assert.deepEqual(game.finishOrder, [winner]);
  assert.ok(!publicGame(game, "seat-1").forfeitedIds!.includes(winner));
  game = applyAction(game, "seat-2", { type: "leave" }, 2200);
  assert.ok(publicGame(game, "seat-1").forfeitedIds!.includes(game.players[2].id));
  game = finish(game, 3);
  assert.deepEqual(game.finishOrder, [winner, game.players[3].id, game.players[1].id]);
  assert.equal(game.winnerId, winner);
  assert.equal(game.status, "finished");
  game = applyAction(game, "seat-1", { type: "rematch" }, 3000);
  assert.deepEqual(game.finishOrder, []);
  assert.equal(game.winnerId, null);
  assert.equal(game.players.length, 2);
});

test("a finished human can pause/resume and drive remaining CPU places with fresh clocks", () => {
  let game = table();
  game.players.slice(1).forEach(p => { p.isCpu = true; });
  game.turnSeconds = 60; game.turnDeadline = 61000;
  game = finish(game, 0, 2000);
  assert.equal(game.turnDeadline, 62000);
  assert.equal(game.turnIndex, 1);
  ready(game, 1); game.cpuNextActionAt = 3100;
  applyAction(game, "seat-0", { type: "pause" }, 3000);
  const frozen = structuredClone(game);
  game = applyAction(game, "seat-0", { type: "cpu_tick" }, 100000);
  assert.deepEqual(game, frozen);
  applyAction(game, "seat-0", { type: "resume" }, 200000);
  game = applyAction(game, "seat-0", { type: "cpu_tick" }, 200100);
  assert.equal(game.status, "playing");
  assert.deepEqual(game.finishOrder, [game.players[0].id, game.players[1].id]);
  assert.equal(game.turnIndex, 2);
  assert.equal(game.turnDeadline, 260100);
  assert.equal(game.cpuNextActionAt, 201200);
});

test("old active games adopt placings and completed games stay completed", () => {
  let game = table(); delete game.finishOrder;
  game = finish(game, 1);
  assert.equal(game.status, "playing");
  assert.deepEqual(game.finishOrder, [game.players[1].id]);
  game.status = "finished"; delete game.finishOrder;
  const old = structuredClone(game);
  applyAction(game, "seat-0", { type: "game_tick" }, 5000);
  assert.equal(game.status, "finished");
  assert.deepEqual(game.players, old.players);
  assert.equal(game.winnerId, old.winnerId);
  assert.equal(game.finishOrder, undefined);
});

test("traditional seats use Jamaican colours and place labels include 10th", () => {
  assert.deepEqual(table().players.map(p => p.color), ["#e2493d", "#22965d", "#e8b936", "#242622"]);
  assert.equal(new Set(COLORS).size, 10);
  assert.deepEqual([1, 2, 3, 4, 10, 11, 12, 13].map(ordinal), ["1st", "2nd", "3rd", "4th", "10th", "11th", "12th", "13th"]);
});
