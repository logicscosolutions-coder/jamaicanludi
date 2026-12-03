import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { applyAction, chooseCpuMove, createGame, join, legalMoves } from "../src/index.ts";
import { installWorkerRandom } from "./random.mjs";

if (isMainThread) throw new Error("Seeded matches must run in an isolated worker");

function play(config) {
  const { seed, lineup, maxActions, maxNoProgress } = config;
  const using = installWorkerRandom(seed);
  let game = createGame("BENCH", lineup[0], lineup.length, "seat-0");
  for (let seat = 1; seat < lineup.length; seat++) join(game, lineup[seat], `seat-${seat}`);
  // Synthetic human seats, each driven by the real CPU selector. All-CPU
  // production rooms intentionally stop without a human. Do not bypass that
  // safeguard in src/ or call production cpu_tick with imaginary clients.
  game.players.forEach((player, seat) => { player.cpuDifficulty = lineup[seat]; });
  game = applyAction(game, "seat-0", { type: "start" }, 0);
  const timings = Object.fromEntries(lineup.map(level => [level, []]));
  const hash = createHash("sha256");
  let actions = 0;
  let rolls = 0;
  let moves = 0;
  let noProgress = 0;
  let reason = null;
  const boardKey = () => JSON.stringify([game.players.map(p => p.pieces), game.finishOrder]);
  const snapshot = () => ({
    status: game.status, turnIndex: game.turnIndex, dice: game.dice,
    remainingDice: game.remainingDice, extraTurn: game.extraTurn,
    pieces: game.players.map(p => p.pieces),
    finishSeats: (game.finishOrder ?? []).map(id => game.players.findIndex(p => p.id === id)),
  });
  const started = performance.now();
  while (game.status !== "finished") {
    if (actions >= maxActions) { reason = "action-limit"; break; }
    if (noProgress >= maxNoProgress) { reason = "no-board-progress"; break; }
    const seat = game.turnIndex;
    const level = lineup[seat];
    const before = boardKey();
    let action = { type: "roll" };
    if (game.remainingDice.length) {
      const start = performance.now();
      const move = using(`choice:${level}`, () => chooseCpuMove(game));
      timings[level].push(performance.now() - start);
      if (!move) throw new Error(`Selector returned no move with remaining dice at action ${actions}`);
      if (!legalMoves(game).some(legal => JSON.stringify(legal) === JSON.stringify(move))) {
        throw new Error(`Illegal ${level} move at action ${actions}`);
      }
      action = { type: "move", piece: move.piece, dice: move.dice };
      moves++;
    } else {
      rolls++;
    }
    game = using(`dice:${level}`, () => applyAction(game, `seat-${seat}`, action, actions + 1));
    actions++;
    noProgress = before === boardKey() ? noProgress + 1 : 0;
    hash.update(JSON.stringify([seat, action, snapshot()]));
  }
  const finishSeats = snapshot().finishSeats;
  if (!reason && (finishSeats.length !== lineup.length || new Set(finishSeats).size !== lineup.length ||
    finishSeats[0] < 0 || game.winnerId !== game.players[finishSeats[0]]?.id ||
    finishSeats.slice(0, -1).some(seat => !game.players[seat].pieces.every(p => p === game.trackLength + 5)))) {
    throw new Error("Finished match has invalid placings");
  }
  return {
    ...config, outcome: reason ? "stalled" : "completed", reason,
    actions, rolls, moves, finishSeats, winner: reason ? null : lineup[finishSeats[0]],
    winnerSeat: reason ? null : finishSeats[0],
    traceHash: hash.digest("hex"), timings, elapsedMs: performance.now() - started,
    finalState: snapshot(),
  };
}

try {
  parentPort.postMessage(play(workerData));
} catch (error) {
  parentPort.postMessage({ ...workerData, outcome: "error", reason: error.stack ?? String(error) });
}
