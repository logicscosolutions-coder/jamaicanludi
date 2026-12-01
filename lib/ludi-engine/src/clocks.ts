import type { Game } from "./index.ts";

export function turnExpired(game: Game, now: number) {
  return game.status === "playing" && !game.paused && game.turnSeconds === 60
    && game.turnDeadline != null && now >= game.turnDeadline;
}

export function syncClocks(game: Game, now: number, previousTurn: number, cpuDelay: number): Game {
  if (game.status !== "playing") {
    game.turnDeadline = null;
    game.paused = false;
    game.pausedBy = null;
    game.pausedRemainingMs = null;
    delete game.cpuNextActionAt;
    delete game.cpuPausedRemainingMs;
    return game;
  }
  const changed = (game.turnSerial ?? 0) !== previousTurn;
  const cpu = game.players[game.turnIndex]?.isCpu;
  if (game.paused) {
    game.turnDeadline = null;
    delete game.cpuNextActionAt;
    if (changed) {
      game.pausedRemainingMs = game.turnSeconds === 60 ? 60_000 : null;
      if (cpu) game.cpuPausedRemainingMs = cpuDelay;
      else delete game.cpuPausedRemainingMs;
    }
    return game;
  }
  game.turnDeadline = game.turnSeconds === 60
    ? changed || game.turnDeadline == null ? now + 60_000 : game.turnDeadline
    : null;
  if (cpu) {
    if (changed || game.cpuNextActionAt === undefined) game.cpuNextActionAt = now + cpuDelay;
  } else {
    delete game.cpuNextActionAt;
  }
  return game;
}

export function freezeClocks(game: Game, now: number) {
  game.pausedRemainingMs = game.turnSeconds === 60 && game.turnDeadline != null
    ? Math.max(0, game.turnDeadline - now) : null;
  if (game.cpuNextActionAt !== undefined) {
    game.cpuPausedRemainingMs = Math.max(0, game.cpuNextActionAt - now);
  }
  game.turnDeadline = null;
  delete game.cpuNextActionAt;
}

export function restoreClocks(game: Game, now: number, cpuDelay: number) {
  game.turnDeadline = game.turnSeconds === 60 ? now + (game.pausedRemainingMs ?? 60_000) : null;
  if (game.players[game.turnIndex]?.isCpu) {
    game.cpuNextActionAt = now + (game.cpuPausedRemainingMs ?? cpuDelay);
  }
  game.pausedRemainingMs = null;
  delete game.cpuPausedRemainingMs;
}
