import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, BIRTH_POSITION, chooseCpuMove, createGame, join, legalMoves, type Game } from "../src/index.ts";
import { legacyPlaying } from "./legacy-fixture.ts";

function table(count: number, seat = 0): Game {
  if (count > 4) { const game = legacyPlaying(count); game.turnIndex = seat; return game; }
  const game = createGame("BIRTH", "Host", count, "seat-0");
  game.homeEntranceBlock = false;
  for (let i = 1; i < count; i++) join(game, `Player ${i}`, `seat-${i}`);
  applyAction(game, "seat-0", { type: "start" }, 1000);
  game.turnIndex = seat;
  return game;
}
const offset = (count: number, seat: number) => Math.floor(seat * Math.max(4, count) / count) * 13;
function opponentPosition(game: Game, seat: number, opponent: number, relative: number) {
  return (offset(game.players.length, seat) + relative - offset(game.players.length, opponent) + game.trackLength) % game.trackLength;
}
function move(game: Game, seat: number, piece: number, dice: number[], order = [0]): Game {
  game.turnIndex = seat;
  game.dice = dice;
  game.remainingDice = dice.map((_, i) => i);
  if (order.length === 1) game.remainingDice = order;
  game.extraTurn = false;
  return applyAction(game, `seat-${seat}`, { type: "move", piece, dice: order }, 2000);
}

test("all 2–10 player seats release one square forward and check only the real birth gate", () => {
  for (let count = 2; count <= 10; count++) for (let seat = 0; seat < count; seat++) {
    const other = (seat + 1) % count;
    let game = table(count, seat);
    const previous = opponentPosition(game, seat, other, 0);
    const birth = opponentPosition(game, seat, other, BIRTH_POSITION);
    game.players[other].pieces = [previous, previous, -1, -1];
    game.dice = [6, 3]; game.remainingDice = [0, 1];
    assert.ok(legalMoves(game).some(m => m.piece === 0 && m.destination === 1));
    assert.ok(legalMoves(game).some(m => m.piece === 0 && m.destination === 4));
    assert.ok(!legalMoves(game).some(m => m.piece === 0 && m.destination === 0));
    const snapshot = structuredClone(game);
    const released = move(structuredClone(game), seat, 0, [6]);
    assert.equal(released.players[seat].pieces[0], 1);
    assert.deepEqual(released.players[other].pieces, [previous, previous, -1, -1]);
    assert.deepEqual(game, snapshot, "searching legal births must not mutate the room");

    game.players[other].pieces = [birth, birth, -1, -1];
    assert.equal(legalMoves(game).length, 0, `${count}/${seat}: opposing birth block must stop release`);
    game.players[other].pieces = [birth, previous, -1, -1];
    game = move(game, seat, 0, [6]);
    assert.equal(game.players[other].pieces[0], -1, "release kills a single opponent at the actual birth square");
    assert.equal(game.players[other].pieces[1], previous, "release must not capture on the unused corner");
  }
});

test("birth respects dice order and own blocks do not prevent release", () => {
  let game = table(4);
  game.players[0].pieces = [-1, 1, 1, -1];
  game.dice = [3, 6]; game.remainingDice = [0, 1];
  assert.ok(!legalMoves(game).some(m => m.piece === 0 && JSON.stringify(m.dice) === "[0,1]"));
  assert.ok(legalMoves(game).some(m => m.piece === 0 && m.destination === 4 && JSON.stringify(m.dice) === "[1,0]"));
  game = move(game, 0, 0, [6]);
  assert.equal(game.players[0].pieces[0], 1);
  assert.equal(game.events.filter(e => e.kind === "block").length, 0, "adding a third piece must not celebrate a new block");
});

test("every seat completes its lap and continues through its arrow without a partner or stop", () => {
  for (let count = 2; count <= 10; count++) for (let seat = 0; seat < count; seat++) {
    let game = table(count, seat);
    const L = game.trackLength;
    game = move(game, seat, 0, [6]);
    assert.equal(game.players[seat].pieces[0], 1);
    while (game.players[seat].pieces[0] < L - 2) {
      const steps = Math.min(6, L - 2 - game.players[seat].pieces[0]);
      game = move(game, seat, 0, [steps]);
    }
    assert.equal(game.players[seat].homeUnlocked, false, "legacy flag must not block the next move");
    game = move(game, seat, 0, [3, 4], [0, 1]);
    assert.equal(game.players[seat].pieces[0], L + 5);
    assert.deepEqual(game.players[seat].pieces.slice(1), [-1, -1, -1]);
    assert.equal(game.events.filter(e => e.kind === "block").length, 0);
    game.players[seat].pieces[0] = L + 4;
    game.turnIndex = seat; game.dice = [2, 1]; game.remainingDice = [0, 1];
    assert.ok(!legalMoves(game).some(m => m.piece === 0 && m.dice.includes(0)), "overshooting Heaven is still forbidden");
    game = move(game, seat, 0, [1]);
    assert.equal(game.players[seat].pieces[0], L + 5);
  }
});

test("both dice orders can carry a lone piece through the arrow to Heaven in one move", () => {
  for (let count = 2; count <= 10; count++) for (let seat = 0; seat < count; seat++) {
    let game = table(count, seat);
    const L = game.trackLength;
    game.players[seat].pieces = [L - 4, -1, -1, -1];
    game.dice = [6, 3]; game.remainingDice = [0, 1];
    const moves = legalMoves(game).filter(m => m.piece === 0);
    assert.ok(moves.some(m => m.destination === L + 5 && JSON.stringify(m.dice) === "[1,0]"));
    assert.ok(moves.some(m => m.destination === L + 5 && JSON.stringify(m.dice) === "[0,1]"));
    game = move(game, seat, 0, [6, 3], [0, 1]);
    assert.equal(game.players[seat].homeUnlocked, true);
    assert.equal(game.players[seat].pieces[0], L + 5);
    assert.equal(game.events.filter(e => e.kind === "block").length, 0);
    assert.equal(game.events.filter(e => e.kind === "heaven").length, 1);
  }
});

test("all CPU levels use the corrected legal birth square and respect its opposing block", () => {
  for (const cpuDifficulty of ["easy", "standard", "hard"] as const) {
    const game = table(2, 1);
    game.players[1].isCpu = true;
    game.players[1].cpuDifficulty = cpuDifficulty;
    game.dice = [6, 3]; game.remainingDice = [0];
    const chosen = chooseCpuMove(game);
    assert.ok(chosen);
    assert.equal(chosen.destination, 1);
    game.players[0].pieces = [27, 27, -1, -1]; // CPU's birth: global 26 + 1.
    assert.equal(chooseCpuMove(game), undefined);
  }
});

test("existing position-zero pieces, seats, CPU settings and paused clock survive the correction", () => {
  let game = table(2);
  game.players[0].pieces = [0, 17, 51, -1];
  game.players[1].isCpu = true;
  game.players[1].cpuDifficulty = "hard";
  game.turnSeconds = 60;
  game.turnDeadline = 61000;
  applyAction(game, "seat-0", { type: "pause" }, 11000);
  game = JSON.parse(JSON.stringify(game)) as Game;
  const before = structuredClone(game);
  game = applyAction(game, "seat-0", { type: "corner", cornerName: "Jamaica" }, 999999);
  assert.deepEqual(game.players.map(p => [p.id, p.pieces, p.homeUnlocked, p.cpuDifficulty]),
    before.players.map(p => [p.id, p.pieces, p.homeUnlocked, p.cpuDifficulty]));
  assert.deepEqual(game.members, before.members);
  assert.equal(game.hostId, before.hostId);
  assert.equal(game.paused, true);
  assert.equal(game.pausedRemainingMs, 50000);
  assert.equal(game.turnDeadline, null);
  assert.deepEqual(game.remainingDice, before.remainingDice);
});

test("optional Home Entrance Block rule requires 2 pieces stacked on entrance before unlocking home lane", () => {
  let game = createGame("BLOCK1", "Host", 2, "seat-0");
  join(game, "Guest", "seat-1");
  assert.equal(game.homeEntranceBlock, true, "new games enable Home Entrance Block by default");
  assert.equal(game.firstPlaceWins, false, "first-place-only starts off");

  // Only host can toggle in lobby
  assert.throws(() => applyAction(game, "seat-1", { type: "home_entrance_block", homeEntranceBlock: true }));
  game = applyAction(game, "seat-0", { type: "home_entrance_block", homeEntranceBlock: false });
  assert.equal(game.homeEntranceBlock, false);
  game = applyAction(game, "seat-0", { type: "home_entrance_block", homeEntranceBlock: true });
  assert.equal(game.homeEntranceBlock, true);
  game = applyAction(game, "seat-0", { type: "start" });
  // Cannot toggle after starting
  assert.throws(() => applyAction(game, "seat-0", { type: "home_entrance_block", homeEntranceBlock: false }));

  // Piece 0 is at the entrance (51) alone; piece 1 is 3 squares back (48); piece 2 is at 49.
  game.players[0].pieces = [51, 48, 49, -1];
  game.players[0].homeUnlocked = false;
  game.turnIndex = 0;
  game.dice = [3, 2];
  game.remainingDice = [0, 1];

  // Piece 0 cannot enter home lane (52..57) yet while homeUnlocked is false
  const beforeUnlock = legalMoves(game);
  assert.equal(beforeUnlock.some(m => m.piece === 0 && m.destination >= 52), false);
  // Piece 1 can land on entrance (48 + 3 = 51) to form the block
  assert.equal(beforeUnlock.some(m => m.piece === 1 && m.destination === 51), true);
  // Combined move [0, 1] on piece 1 (48 + 3 = 51 forms block, then +2 = 53 enters home lane!) is legal
  assert.equal(beforeUnlock.some(m => m.piece === 1 && m.destination === 53), true);

  // Move piece 1 onto entrance (51) using die 0 (3) -> unlocks home lane!
  game = applyAction(game, "seat-0", { type: "move", piece: 1, dice: [0] });
  assert.equal(game.players[0].homeUnlocked, true);
  assert.equal(game.players[0].pieces[1], 51);

  // Now with remaining die 1 (2), piece 0 (at 51) AND piece 2 (at 49 -> 51) or piece 1 (at 51 -> 53) can enter home lane!
  const afterUnlock = legalMoves(game);
  assert.equal(afterUnlock.some(m => m.piece === 0 && m.destination === 53), true);
  assert.equal(afterUnlock.some(m => m.piece === 1 && m.destination === 53), true);

  // Exact count into Heaven (57) still applies after unlocking
  game.players[0].pieces = [55, 51, 49, -1];
  game.dice = [3, 2];
  game.remainingDice = [0, 1];
  const exactCheck = legalMoves(game);
  assert.equal(exactCheck.some(m => m.piece === 0 && m.destination === 57 && m.dice.length === 1 && m.dice[0] === 1), true);
  assert.equal(exactCheck.some(m => m.piece === 0 && m.dice.length === 1 && m.dice[0] === 0), false);
});

test("private room preset taunts, cooldowns, and personal Kill/Heaven catchphrases", () => {
  let game = createGame("TAUNT1", "Host", 2, "seat-0");
  join(game, "Guest", "seat-1");

  // Save personal catchphrases in lobby
  game = applyAction(game, "seat-0", { type: "taunt_phrase", killTaunt: "Go siddung!", heavenTaunt: "Yard champion!" }, 1000);
  assert.equal(game.players[0].killTaunt, "Go siddung!");
  assert.equal(game.players[0].heavenTaunt, "Yard champion!");
  // Reject overlong catchphrase
  assert.throws(() => applyAction(game, "seat-0", { type: "taunt_phrase", killTaunt: "x".repeat(37) }, 1000));
  // Taunts rejected in lobby
  assert.throws(() => applyAction(game, "seat-0", { type: "taunt", tauntId: "lick_shot" }, 1000));

  game = applyAction(game, "seat-0", { type: "start" }, 2000);

  // Send a valid preset taunt
  game = applyAction(game, "seat-0", { type: "taunt", tauntId: "lick_shot" }, 5000);
  const lastEvent = game.events[game.events.length - 1];
  assert.equal(lastEvent?.kind, "taunt");
  assert.equal(lastEvent?.tauntId, "lick_shot");
  assert.match(lastEvent?.text ?? "", /Lick shot!/);

  // Cooldown blocks immediate spam, succeeds after 3s
  assert.throws(() => applyAction(game, "seat-0", { type: "taunt", tauntId: "back_to_base" }, 6500));
  game = applyAction(game, "seat-0", { type: "taunt", tauntId: "backside" }, 8100);
  assert.equal(game.events[game.events.length - 1]?.tauntId, "backside");
  game = applyAction(game, "seat-1", { type: "taunt", tauntId: "cock_a_faat" }, 8200);
  assert.equal(game.events[game.events.length - 1]?.tauntId, "cock_a_faat");
  assert.match(game.events[game.events.length - 1]?.text ?? "", /Cock-a-faat!/);

  // Unknown tauntId rejected
  assert.throws(() => applyAction(game, "seat-1", { type: "taunt", tauntId: "not_a_real_taunt" }, 12000));

  // Heaven event includes personal heavenTaunt
  game.players[0].homeUnlocked = true;
  game.players[0].pieces = [55, -1, -1, -1];
  game.turnIndex = 0;
  game.dice = [2, 1];
  game.remainingDice = [0, 1];
  game = applyAction(game, "seat-0", { type: "move", piece: 0, dice: [0] }, 10000);
  assert.equal(game.events.some(e => e.kind === "heaven" && e.text.includes("Yard champion!")), true);
});
