import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, chooseCpuMove, CPU_TURN_DELAY, createGame, join, legalMoves, publicGame, type Game } from "../src/index.ts";
import { legacyPlaying } from "./legacy-fixture.ts";

function playing(count = 4): Game {
  if (count > 6) return legacyPlaying(count, i => i === 0 ? "human" : `bot-${i}`);
  const game = createGame("DEMO", "Player", count, "human", "Jamaica");
  for (let i = 1; i < count; i++) join(game, `Bot ${i}`, `bot-${i}`, `Corner ${i}`);
  applyAction(game, "human", { type: "start" });
  game.turnIndex = 0;
  return game;
}

test("new tables keep every piece in base and start clockwise without an opening contest, for 2–6 players", () => {
  for (let count = 2; count <= 6; count++) {
    const game = createGame("START", "Host", count, "host");
    for (let i = 1; i < count; i++) join(game, `Player ${i}`, `guest-${i}`);
    applyAction(game, "host", { type: "start" });
    assert.equal(game.turnIndex, 0);
    assert.deepEqual(game.openingRolls, []);
    assert.deepEqual(game.dice, []);
    assert.deepEqual(game.remainingDice, []);
    assert.ok(game.players.every(p => p.pieces.every(pos => pos === -1)));
    assert.ok(!game.events.some(e => /highest|tied|won the opening/i.test(e.text)));
  }
});

test("clockwise rolls keep everyone in base until their own six, with no automatic birth", (t) => {
  let game = createGame("SIX", "Host", 4, "host");
  for (let i = 1; i < 4; i++) join(game, `Player ${i}`, `guest-${i}`);
  const samples = [1, 2, 5, 1]; // Actual dice: 2,3 then 6,2.
  let draws = 0;
  t.mock.method(globalThis.crypto, "getRandomValues", (array: Uint32Array) => {
    assert.ok(draws < samples.length, "Starting must not secretly roll dice to choose a winner.");
    array[0] = samples[draws++];
    return array;
  });
  applyAction(game, "host", { type: "start" });
  assert.equal(draws, 0);
  applyAction(game, "host", { type: "roll" });
  assert.equal(game.turnIndex, 1);
  assert.ok(game.players.every(p => p.pieces.every(pos => pos === -1)));
  applyAction(game, "guest-1", { type: "roll" });
  assert.deepEqual(game.dice, [6, 2]);
  assert.ok(game.players.every(p => p.pieces.every(pos => pos === -1)));
  game = applyAction(game, "guest-1", { type: "move", piece: 0, dice: [0] });
  assert.equal(game.players[1].pieces[0], 1, "Born on the next track square with the player's own six.");
  assert.ok(game.players.filter((_, i) => i !== 1).every(p => p.pieces.every(pos => pos === -1)));
  game = applyAction(game, "guest-1", { type: "move", piece: 0, dice: [1] });
  assert.equal(game.turnIndex, 1, "A six still earns the usual extra turn.");
});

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
  assert.equal(game.players[0].pieces[0], 4);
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

test("a lone piece enters home directly, even with an old locked flag, and finishes exactly", () => {
  let game = playing();
  game.players[0].pieces = [51, -1, -1, -1];
  game.dice = [1, 2]; game.remainingDice = [0, 1];
  assert.ok(legalMoves(game).some(m => m.piece === 0 && m.destination === 52));
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0] });
  assert.equal(game.players[0].homeUnlocked, true);
  assert.equal(game.players[0].pieces[0], 52);
  assert.ok(legalMoves(game).some(m => m.destination === 54));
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

function cpuTable(count = 1) {
  let game = createGame("CPUTEST", "Host", 2, "host");
  for (let i = 0; i < count; i++) game = applyAction(game, "host", { type: "add_cpu" });
  return game;
}

test("host can optionally add CPUs up to four total, opening seats when needed", () => {
  let game = cpuTable(3);
  assert.equal(game.players.length, 4);
  assert.equal(game.capacity, 4);
  assert.equal(game.players.filter(p => p.isCpu).length, 3);
  assert.equal(new Set(game.players.map(p => p.color)).size, 4);
  assert.equal(new Set(Object.values(game.members)).size, 4);
  assert.throws(() => applyAction(game, "host", { type: "add_cpu" }), /four/);
  const cpu = game.players[1];
  game = applyAction(game, "host", { type: "remove_cpu", playerId: cpu.id });
  assert.equal(game.players.length, 3);
  assert.equal(game.members[cpu.id], undefined);
  game = applyAction(game, "host", { type: "add_cpu" });
  assert.equal(new Set(game.players.map(p => p.name)).size, 4);
});

test("CPU management is host-only, lobby-only, and cannot remove humans", () => {
  const game = cpuTable();
  game.capacity = 4;
  join(game, "Friend", "friend");
  for (const type of ["add_cpu", "remove_cpu"]) {
    assert.throws(() => applyAction(game, "outsider", { type, playerId: game.players[1].id }), /Join/);
    assert.throws(() => applyAction(game, "friend", { type, playerId: game.players[1].id }), /Only the host/);
  }
  assert.throws(() => applyAction(game, "host", { type: "remove_cpu", playerId: game.hostId }), /Choose a CPU/);
  assert.throws(() => applyAction(game, "host", { type: "remove_cpu" }), /Choose a CPU/);
  applyAction(game, "host", { type: "start" });
  assert.throws(() => applyAction(game, "host", { type: "add_cpu" }), /before/);
  assert.throws(() => applyAction(game, "host", { type: "remove_cpu", playerId: game.players[1].id }), /before/);
});

test("one human can start with CPUs; public snapshots never expose CPU identities or timers", () => {
  const game = cpuTable(3);
  applyAction(game, "host", { type: "start" }, 1000);
  assert.equal(game.status, "playing");
  assert.equal(game.trackLength, 52);
  assert.equal(game.hostId, game.players[0].id);
  assert.ok(game.players.every(p => p.pieces.every(v => v === -1)));
  game.turnIndex = 1;
  game.cpuNextActionAt = 2000;
  const state = publicGame(game, "host");
  assert.equal(state.players[1].isCpu, true);
  assert.equal(state.meId, game.players[0].id);
  assert.deepEqual(state.legalMoves, []);
  for (const key of ["members", "departed", "cpuNextActionAt"]) assert.ok(!(key in state));
  assert.throws(() => applyAction(game, "host", { type: "roll" }), /Wait for your turn/);
});

test("CPU ticks use real dice and enforce a saved deadline across clients and reloads", () => {
  let game = cpuTable();
  applyAction(game, "host", { type: "start" }, 1000);
  game.turnIndex = 1;
  game.cpuNextActionAt = 5000;
  const before = game.events.map(e => e.id);
  applyAction(game, "host", { type: "cpu_tick" }, 4999);
  assert.deepEqual(game.events.map(e => e.id), before);
  assert.throws(() => applyAction(game, "outsider", { type: "cpu_tick" }, 5000), /Join/);
  assert.throws(() => applyAction(game, game.members[game.players[1].id], { type: "cpu_tick" }, 5000), /Join/);
  game = applyAction(game, "host", { type: "cpu_tick", dice: [99, 99], piece: 99 }, 5000);
  assert.equal(game.dice.length, 2);
  assert.ok(game.dice.every(v => v >= 1 && v <= 6));
  const after = game.events.map(e => e.id);
  game = JSON.parse(JSON.stringify(game)) as Game;
  applyAction(game, "host", { type: "cpu_tick" }, 5000);
  applyAction(game, "host", { type: "cpu_tick" }, 5001);
  assert.deepEqual(game.events.map(e => e.id), after);
});

test("CPU moves are legal and play returns to the person automatically", () => {
  let game = cpuTable();
  applyAction(game, "host", { type: "start" }, 0);
  game.turnIndex = 1;
  game.players[1].pieces = [0, -1, -1, -1];
  game.dice = [2, 3]; game.remainingDice = [0, 1]; game.extraTurn = false;
  game.cpuNextActionAt = 1000;
  const selected = chooseCpuMove(game)!;
  assert.ok(legalMoves(game).some(m => JSON.stringify(m) === JSON.stringify(selected)));
  game = applyAction(game, "host", { type: "cpu_tick" }, 1000);
  assert.equal(game.players[1].pieces[0], 5);
  assert.equal(game.turnIndex, 0);
  assert.equal(game.cpuNextActionAt, undefined);
  const events = game.events.map(e => e.id);
  applyAction(game, "host", { type: "cpu_tick" }, 99999);
  assert.deepEqual(game.events.map(e => e.id), events);
});

test("CPU sixes keep the extra turn and ordinary corner edits cannot postpone it", () => {
  let game = cpuTable();
  applyAction(game, "host", { type: "start" }, 0);
  game.turnIndex = 1;
  game.players[1].pieces = [0, -1, -1, -1];
  game.dice = [6, 3]; game.remainingDice = [0, 1]; game.extraTurn = true;
  game.cpuNextActionAt = 1000;
  applyAction(game, "host", { type: "corner", cornerName: "Kingston" }, 999);
  assert.equal(game.cpuNextActionAt, 1000);
  game = applyAction(game, "host", { type: "cpu_tick" }, 1000);
  assert.equal(game.turnIndex, 1);
  assert.equal(game.remainingDice.length, 0);
  assert.equal(game.cpuNextActionAt, 1000 + CPU_TURN_DELAY);
});

test("CPU can finish with an exact roll and remains available for a rematch", () => {
  let game = cpuTable();
  applyAction(game, "host", { type: "start" }, 0);
  game.turnIndex = 1;
  const cpuId = game.players[1].id;
  game.players[1].pieces = [56, 57, 57, 57];
  game.players[1].homeUnlocked = true;
  game.dice = [1, 2]; game.remainingDice = [0, 1]; game.extraTurn = false;
  game.cpuNextActionAt = 1000;
  game = applyAction(game, "host", { type: "cpu_tick" }, 1000);
  assert.equal(game.status, "finished");
  assert.equal(game.winnerId, cpuId);
  assert.equal(game.cpuNextActionAt, undefined);
  game = applyAction(game, "host", { type: "rematch" }, 2000);
  assert.equal(game.status, "lobby");
  assert.equal(game.players[1].isCpu, true);
  assert.deepEqual(game.players[1].pieces, [-1, -1, -1, -1]);
  game = applyAction(game, "host", { type: "remove_cpu", playerId: cpuId });
  assert.equal(game.players.length, 1);
});

test("host transfers to a person, not a CPU, and unattended CPU tables stop", () => {
  let game = cpuTable();
  game.capacity = 4;
  join(game, "Friend", "friend");
  const friend = game.players[2].id;
  game = applyAction(game, "host", { type: "leave" });
  assert.equal(game.hostId, friend);
  applyAction(game, "friend", { type: "remove_cpu", playerId: game.players[0].id });
  assert.equal(game.players.length, 1);

  game = cpuTable(2);
  applyAction(game, "host", { type: "start" });
  game = applyAction(game, "host", { type: "leave" });
  assert.equal(game.status, "finished");
  assert.equal(game.hostId, "");
  assert.equal(game.cpuNextActionAt, undefined);

  game = cpuTable(2);
  game = applyAction(game, "host", { type: "leave" });
  assert.equal(game.players.length, 0);
  join(game, "New host", "new");
  assert.equal(game.hostId, game.players[0].id);
});

test("full CPU tables explain how to invite friends; human-only large rooms still work", () => {
  const game = cpuTable(3);
  assert.throws(() => join(game, "Friend", "friend"), /remove a CPU/);
  const large = createGame("LARGE", "Host", 6, "host");
  for (let i = 1; i < 6; i++) join(large, `Friend ${i}`, `friend-${i}`);
  applyAction(large, "host", { type: "start" });
  assert.equal(large.players.length, 6);
  assert.equal(large.trackLength, 78);
  assert.ok(large.players.every(p => !p.isCpu));
});

test("CPU difficulty defaults to standard and hosts can configure each CPU separately", () => {
  let game = cpuTable(2);
  const first = game.players[1], second = game.players[2];
  assert.equal(first.cpuDifficulty, "standard");
  for (const cpuDifficulty of ["easy", "hard", "standard"] as const) {
    game = applyAction(game, "host", { type: "set_cpu_difficulty", playerId: first.id, cpuDifficulty });
    assert.equal(game.players[1].cpuDifficulty, cpuDifficulty);
    assert.equal(game.players[2].cpuDifficulty, "standard");
    assert.equal(publicGame(game, "host").players[1].cpuDifficulty, cpuDifficulty);
  }
  game = applyAction(game, "host", { type: "remove_cpu", playerId: second.id });
  game = applyAction(game, "host", { type: "add_cpu", cpuDifficulty: "hard" });
  assert.equal(game.players[2].cpuDifficulty, "hard");
});

test("difficulty updates are host-only, lobby-only, validated, and limited to CPUs", () => {
  const game = cpuTable();
  game.capacity = 4;
  join(game, "Friend", "friend");
  const update = { type: "set_cpu_difficulty", playerId: game.players[1].id, cpuDifficulty: "easy" as const };
  for (const guest of ["friend", game.members[game.players[1].id]]) {
    assert.throws(() => applyAction(game, guest, update), /Only the host/);
  }
  assert.throws(() => applyAction(game, "outsider", update), /Join/);
  for (const playerId of [game.hostId, "missing", undefined]) {
    assert.throws(() => applyAction(game, "host", { ...update, playerId }), /Choose a CPU/);
  }
  assert.throws(() => applyAction(game, "host", { ...update, cpuDifficulty: undefined }), /difficulty/);
  for (const type of ["add_cpu", "set_cpu_difficulty"]) {
    // Malformed persisted/practice inputs must be rejected even outside HTTP.
    assert.throws(() => applyAction(game, "host", { ...update, type, cpuDifficulty: "impossible" as "easy" }), /difficulty/);
  }
  for (const status of ["playing", "finished"] as const) {
    game.status = status;
    assert.throws(() => applyAction(game, "host", update), /before/);
  }
});

test("legacy CPU snapshots retain the exact standard move choice without mutation", () => {
  const game = playing();
  game.players[0].isCpu = true;
  game.players[0].pieces = [10, 25, 50, -1];
  game.players[1].pieces = [0, -1, -1, -1];
  game.dice = [3, 1]; game.remainingDice = [0, 1];
  const legacy = structuredClone(game);
  game.players[0].cpuDifficulty = "standard";
  assert.deepEqual(chooseCpuMove(legacy), chooseCpuMove(game));
  assert.equal(chooseCpuMove(legacy)?.destination, 14); // Capture at 13, then use the remaining die.
  assert.equal(legacy.players[0].cpuDifficulty, undefined);
});

test("easy can select every legal option without changing dice or the position", t => {
  const game = playing();
  game.players[0].cpuDifficulty = "easy";
  game.players[0].pieces = [0, 10, -1, -1];
  game.dice = [6, 2]; game.remainingDice = [0, 1];
  const before = structuredClone(game);
  const moves = legalMoves(game);
  let sample = 0;
  t.mock.method(globalThis.crypto, "getRandomValues", (array: Uint32Array) => {
    array[0] = sample;
    return array;
  });
  for (let i = 0; i < moves.length; i++) {
    sample = i;
    assert.deepEqual(chooseCpuMove(game), moves[i]);
  }
  assert.deepEqual(game, before);
});

test("hard considers captures, forming and preserving blocks, home unlock, and home entry", () => {
  const game = playing();
  game.players[0].cpuDifficulty = "hard";
  game.players[0].pieces = [10, 25, -1, -1];
  game.players[1].pieces = [0, -1, -1, -1];
  game.dice = [3, 1]; game.remainingDice = [0];
  assert.equal(chooseCpuMove(game)?.destination, 13);

  game.players[1].pieces = [-1, -1, -1, -1];
  game.players[0].pieces = [10, 13, 30, -1];
  assert.equal(chooseCpuMove(game)?.destination, 13); // Form a block, rather than advance piece 3.
  game.players[0].pieces = [10, 10, 30, -1];
  assert.equal(chooseCpuMove(game)?.piece, 2); // Keep the existing block.

  game.players[0].pieces = [50, 51, 30, -1];
  game.dice = [1, 2];
  assert.equal(chooseCpuMove(game)?.piece, 1); // Enter home directly; no entrance block is needed.
  game.players[0].pieces = [51, 30, -1, -1];
  game.players[0].homeUnlocked = true;
  assert.equal(chooseCpuMove(game)?.destination, 52);
  game.players[0].pieces = [56, 51, 30, -1];
  assert.equal(chooseCpuMove(game)?.destination, 57);
});

test("hard avoids an exposed landing when a safe legal advance is available", () => {
  const game = playing();
  game.players[0].pieces = [10, 24, -1, -1];
  // Opponent on our square 25 threatens the move from 24 to 27, but not 10 to 13.
  game.players[1].pieces = [12, -1, -1, -1];
  game.dice = [3, 2]; game.remainingDice = [0];
  game.players[0].cpuDifficulty = "standard";
  assert.equal(chooseCpuMove(game)?.piece, 1);
  game.players[0].cpuDifficulty = "hard";
  assert.equal(chooseCpuMove(game)?.piece, 0);
});

for (const cpuDifficulty of ["easy", "standard", "hard"] as const) {
  test(`${cpuDifficulty} obeys blocks, exact home rolls, CPU deadlines, and privacy after reload`, () => {
    let game = cpuTable();
    game = applyAction(game, "host", { type: "set_cpu_difficulty", playerId: game.players[1].id, cpuDifficulty });
    game = applyAction(game, "host", { type: "start" }, 0);
    game.turnIndex = 1;
    game.players[1].pieces = [10, 50, -1, -1];
    // With two players, CPU starts at global 26. Host 39 blocks CPU square 13.
    game.players[0].pieces = [39, 39, -1, -1];
    game.dice = [3, 1]; game.remainingDice = [0, 1];
    game.cpuNextActionAt = 1000;
    game = JSON.parse(JSON.stringify(game)) as Game;
    const before = structuredClone(game);
    const options = legalMoves(game);
    const selected = chooseCpuMove(game)!;
    assert.ok(options.some(m => JSON.stringify(m) === JSON.stringify(selected)));
    assert.deepEqual(game, before);
    assert.ok(!options.some(m => m.piece === 0 && m.dice.includes(0)));
    assert.ok(options.some(m => m.destination >= 52), "CPU may follow its arrow without an entrance block");
    game = applyAction(game, "host", { type: "cpu_tick" }, 999);
    assert.deepEqual(game, before);
    const results = options.map(move => applyAction(structuredClone(game), game.members[game.players[1].id],
      { type: "move", piece: move.piece, dice: move.dice }).players);
    game = applyAction(game, "host", { type: "cpu_tick", piece: 99, dice: [99], cpuDifficulty: "easy" }, 1000);
    assert.ok(results.some(players => JSON.stringify(players) === JSON.stringify(game.players)));
    const snapshot = publicGame(game, "host");
    assert.equal(snapshot.players[1].cpuDifficulty, cpuDifficulty);
    assert.deepEqual(snapshot.legalMoves, game.turnIndex === 0 ? legalMoves(game) : []);
    for (const secret of Object.values(game.members)) assert.ok(!JSON.stringify(snapshot).includes(JSON.stringify(secret)));
    for (const key of ["members", "departed", "cpuNextActionAt"]) assert.ok(!(key in snapshot));

    game.turnIndex = 1;
    game.players[1].pieces = [56, 57, 57, 57];
    game.players[1].homeUnlocked = true;
    game.dice = [1, 2]; game.remainingDice = [0, 1];
    game.cpuNextActionAt = 3000;
    assert.equal(chooseCpuMove(game)?.destination, 57);
    game = applyAction(game, "host", { type: "cpu_tick" }, 3000);
    assert.equal(game.status, "finished");
    game = applyAction(game, "host", { type: "rematch" });
    assert.equal(game.players[1].cpuDifficulty, cpuDifficulty);
  });
}

test("all CPU levels return no move when nothing is legal", () => {
  for (const cpuDifficulty of ["easy", "standard", "hard"] as const) {
    const game = playing();
    game.players[0].cpuDifficulty = cpuDifficulty;
    game.dice = [2, 3]; game.remainingDice = [0, 1];
    assert.equal(chooseCpuMove(game), undefined);
  }
});

test("only committed kills emit moments, including kills on each die of a combined move", () => {
  let game = playing();
  game.players[0].pieces = [10, -1, -1, -1];
  game.players[1].pieces = [0, -1, -1, -1]; // global 13
  game.players[2].pieces = [41, -1, -1, -1]; // global 15
  game.dice = [3, 2]; game.remainingDice = [0, 1]; game.extraTurn = false;
  const before = structuredClone(game.events);
  legalMoves(game);
  chooseCpuMove(game);
  assert.deepEqual(game.events, before, "legal-move and CPU searches must not celebrate hypothetical kills");
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0, 1] });
  const kills = game.events.filter(e => e.kind === "kill");
  assert.equal(kills.length, 2);
  assert.deepEqual(kills.map(e => e.targetId), [game.players[1].id, game.players[2].id]);
  assert.ok(kills.every(e => e.actorId === game.players[0].id && e.piece === 0 && e.text.includes("killed")));
  assert.equal(game.players[1].pieces[0], -1);
  assert.equal(game.players[2].pieces[0], -1);
  assert.equal(publicGame(game, "human").events.filter(e => e.kind === "kill").length, 2);
});

test("a new shared-track block celebrates once, not when adding a third piece", () => {
  let game = playing();
  game.players[0].pieces = [9, 10, 8, -1];
  game.dice = [1, 2]; game.remainingDice = [0, 1];
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0] });
  assert.equal(game.events.filter(e => e.kind === "block").length, 1);
  game = applyAction(game, "human", { type: "move", piece: 2, dice: [1] });
  assert.equal(game.events.filter(e => e.kind === "block").length, 1);
  assert.equal(game.players[0].pieces.filter(v => v === 10).length, 3);
});

test("an optional entrance block celebrates once but does not gate home entry", () => {
  let game = playing();
  game.players[0].pieces = [51, 50, -1, -1];
  game.dice = [1, 2]; game.remainingDice = [0, 1];
  game = applyAction(game, "human", { type: "move", piece: 1, dice: [0] });
  assert.equal(game.events.filter(e => e.kind === "block").length, 1);
  assert.ok(legalMoves(game).some(m => m.destination >= 52));
  assert.ok(!game.events.some(e => e.text.includes("home gate is unlocked")));
});

test("Heaven means the exact finish, not entering or stacking in the home lane", () => {
  let game = playing();
  game.players[0].pieces = [51, 52, -1, -1];
  game.players[0].homeUnlocked = true;
  game.dice = [1, 1]; game.remainingDice = [0, 1];
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0] });
  assert.equal(game.players[0].pieces[0], 52);
  assert.equal(game.events.filter(e => e.kind).length, 0);
  game.dice = [5, 2]; game.remainingDice = [0];
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0] });
  const heaven = game.events.filter(e => e.kind === "heaven");
  assert.equal(heaven.length, 1);
  assert.equal(heaven[0].actorId, game.players[0].id);
  assert.equal(heaven[0].piece, 0);
  assert.ok(heaven[0].text.includes("Heaven at the Jamaican flag"));
  assert.equal(game.events.filter(e => e.kind === "win").length, 0);
});

test("the fourth piece records Heaven and a single winner moment", () => {
  let game = playing();
  game.players[0].pieces = [56, 57, 57, 57];
  game.players[0].homeUnlocked = true;
  game.dice = [1, 2]; game.remainingDice = [0, 1];
  game = applyAction(game, "human", { type: "move", piece: 0, dice: [0] });
  assert.equal(game.status, "playing", "the other three players keep playing for places");
  assert.deepEqual(game.finishOrder, [game.players[0].id]);
  assert.equal(game.winnerId, game.players[0].id);
  assert.equal(game.events.filter(e => e.kind === "heaven").length, 1);
  assert.equal(game.events.filter(e => e.kind === "win").length, 1);
});
