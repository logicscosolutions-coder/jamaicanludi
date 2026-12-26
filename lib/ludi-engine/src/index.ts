export { QUICK_AVATARS, QUICK_PRESETS, QUICK_REPORT_REASONS } from "./quick-catalog.ts";
export { quickAvatarSvg } from "./quick-avatar-art.ts";
import type { GetRoomResponse } from "@workspace/api-zod";
import { freezeClocks, restoreClocks, syncClocks, turnExpired } from "./clocks.ts";
import { COLORS, colorIdentity, cornerColors, firstAvailableColor } from "./colors.ts";
import { isWithinPlayerLimit, MIN_PLAYERS, MAX_PLAYERS } from "./limits.ts";
export { isWithinPlayerLimit, MIN_PLAYERS, MAX_PLAYERS } from "./limits.ts";
export { committedStarts, committedCompletions, type CompletionEvent } from "./completion.ts";
export { COLORS, colorIdentity, cornerColors } from "./colors.ts";
export { TAUNT_PRESETS, TAUNT_COOLDOWN_MS, TAUNT_PHRASE_MAX, findTauntPreset, presetsForContext, type TauntPreset, type TauntCategory } from "./taunts.ts";
import { TAUNT_COOLDOWN_MS, TAUNT_PHRASE_MAX, findTauntPreset } from "./taunts.ts";

// Web Crypto is available in browsers and Node. Reject the biased tail, as
// multiplayer and practice must both use uniformly distributed dice.
function randomInt(min: number, max: number) {
  const range = max - min;
  const limit = Math.floor(0x100000000 / range) * range;
  const sample = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(sample); } while (sample[0]! >= limit);
  return min + sample[0]! % range;
}
const randomUUID = () => globalThis.crypto.randomUUID();
export type PublicRoom = typeof GetRoomResponse._output;
type Move = PublicRoom["legalMoves"][number];
export type Game = Omit<PublicRoom, "legalMoves" | "meId" | "serverNow" | "forfeitedIds" | "completionEvents"> & {
  members: Record<string, string>;
  departed: string[];
  cpuNextActionAt?: number;
  cpuPausedRemainingMs?: number;
  turnSerial?: number;
  tauntCooldowns?: Record<string, number>;
};
type CpuDifficulty = NonNullable<PublicRoom["players"][number]["cpuDifficulty"]>;
type GameAction = { type: string; piece?: number; dice?: number[]; cornerName?: string; color?: string; playerId?: string; turnSeconds?: number; homeEntranceBlock?: boolean; firstPlaceWins?: boolean; tauntId?: string; killTaunt?: string; heavenTaunt?: string; cpuDifficulty?: CpuDifficulty };
export const CPU_TURN_DELAY = 1100;
// Keep the shared-track coordinate frame (including legacy position 0) intact.
// New pieces are born one square along it; the home entrance stays at L - 1.
export const BIRTH_POSITION = 1;
export function ordinal(place: number) {
  return `${place}${place % 100 >= 11 && place % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th")}`;
}

export class GameError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function event(game: Game, text: string, details: Omit<PublicRoom["events"][number], "id" | "text"> = {}) {
  game.events.push({ id: randomUUID(), text, ...details });
  game.events = game.events.slice(-40);
}
export function createGame(code: string, name: string, capacity: number, guest: string, cornerName = "", preferredColor?: string): Game {
  if (!Number.isInteger(capacity) || capacity < MIN_PLAYERS || capacity > MAX_PLAYERS) {
    throw new GameError("Choose 2–4 players for a new game.");
  }
  const id = randomUUID();
  const game: Game = {
    code, capacity, status: "lobby", hostId: id,
    players: [{ id, name, cornerName: cornerName.trim(), color: firstAvailableColor(capacity, [], preferredColor), pieces: [-1, -1, -1, -1], homeUnlocked: false }],
    turnIndex: 0, dice: [], remainingDice: [], events: [], trackLength: 52,
    winnerId: null, finishOrder: [], extraTurn: false, openingRolls: [], members: { [id]: guest }, departed: [],
    turnSeconds: 0, homeEntranceBlock: true, firstPlaceWins: false, turnDeadline: null, paused: false, pausedBy: null, pausedRemainingMs: null, revision: 0,
  };
  event(game, `${name} created the room.`);
  return game;
}
export function playerFor(game: Game, guest: string) {
  return game.players.find(p => game.members[p.id] === guest && !game.departed.includes(p.id));
}
export function join(game: Game, name: string, guest: string, cornerName = "", preferredColor?: string) {
  if (!isWithinPlayerLimit(game.capacity, game.players.length)) {
    throw new GameError("This table has more than four seats and is no longer playable. Its saved data has not been deleted.", 410);
  }
  if (playerFor(game, guest)) return;
  if (game.status !== "lobby") throw new GameError("This game has already started. Ask the host for a new game.");
  if (game.players.length >= game.capacity) throw new GameError(game.players.some(p => p.isCpu)
    ? "This table is full. Ask the host to remove a CPU to make room."
    : "This room is full.");
  if (game.players.length >= MAX_PLAYERS) throw new GameError("Jamaican Ludi supports up to four players.");
  const id = randomUUID();
  const color = firstAvailableColor(game.capacity, game.players, preferredColor);
  game.players.push({ id, name, cornerName: cornerName.trim(), color, pieces: [-1, -1, -1, -1], homeUnlocked: false });
  game.members[id] = guest;
  if (!game.hostId) game.hostId = id;
  event(game, `${name} joined the room.`);
}
function startOffset(game: Game, playerIndex: number) {
  const sectors = game.trackLength / 13;
  return Math.floor(playerIndex * sectors / game.players.length) * 13;
}
function globalSquare(game: Game, playerIndex: number, position: number) {
  return (startOffset(game, playerIndex) + position) % game.trackLength;
}
function occupancy(game: Game, square: number, exclude: number) {
  return game.players.flatMap((p, i) => i === exclude ? [] : [{
    index: i,
    count: p.pieces.filter(v => v >= 0 && v < game.trackLength && globalSquare(game, i, v) === square).length,
  }]).filter(x => x.count > 0);
}
// Simulate each selected die in order, including intermediate captures and gates.
function simulate(game: Game, piece: number, dice: number[]): Game | null {
  const copy = structuredClone(game);
  const player = copy.players[copy.turnIndex]!;
  for (const die of dice) {
    const steps = copy.dice[die];
    const from = player.pieces[piece];
    if (steps === undefined || from === undefined || from === copy.trackLength + 5) return null;
    let destination: number;
    if (from === -1) {
      if (steps !== 6) return null;
      destination = BIRTH_POSITION;
    } else {
      destination = from + steps;
      if (destination > copy.trackLength + 5) return null;
      if (copy.homeEntranceBlock && !player.homeUnlocked && destination >= copy.trackLength) return null;
    }
    // A release lands directly on the birth square; it does not pass through
    // the preceding corner square, even when an opponent has a block there.
    for (let at = from === -1 ? destination : from + 1; at <= Math.min(destination, copy.trackLength - 1); at++) {
      if (occupancy(copy, globalSquare(copy, copy.turnIndex, at), copy.turnIndex).some(o => o.count >= 2)) return null;
    }
    if (destination < copy.trackLength) {
      const square = globalSquare(copy, copy.turnIndex, destination);
      for (const occupant of occupancy(copy, square, copy.turnIndex)) {
        const opponent = copy.players[occupant.index]!;
        opponent.pieces = opponent.pieces.map(pos => pos >= 0 && pos < copy.trackLength && globalSquare(copy, occupant.index, pos) === square ? -1 : pos);
        const killLine = player.killTaunt?.trim();
        event(copy, `${player.name} killed a piece from ${opponent.name}. ${killLine ? `“${killLine}”` : "Back to base!"}`, {
          kind: "kill", actorId: player.id, targetId: opponent.id, piece,
        });
      }
    }
    player.pieces[piece] = destination;
    if (destination < copy.trackLength && player.pieces.filter(pos => pos === destination).length === 2) {
      event(copy, `${player.name} formed a block. No passing!`, { kind: "block", actorId: player.id, piece });
    }
    if (copy.homeEntranceBlock) {
      if (!player.homeUnlocked && destination === copy.trackLength - 1 && player.pieces.filter(pos => pos === copy.trackLength - 1).length >= 2) {
        player.homeUnlocked = true;
        event(copy, `${player.name} formed a Home Entrance Block! Home lane unlocked.`);
      }
    } else if (destination >= copy.trackLength) {
      // Standard play: no entrance block required; flag retained for saved-room compatibility.
      player.homeUnlocked = true;
    }
    if (destination === copy.trackLength + 5) {
      const heavenLine = player.heavenTaunt?.trim();
      event(copy, `${player.name} reached Heaven at the Jamaican flag with piece ${piece + 1}!${heavenLine ? ` “${heavenLine}”` : ""}`, {
        kind: "heaven", actorId: player.id, piece,
      });
    }
  }
  return copy;
}
export function legalMoves(game: Game): Move[] {
  if (game.status !== "playing" || game.paused || !game.remainingDice.length) return [];
  if (game.finishOrder?.includes(game.players[game.turnIndex]!.id)) return [];
  const choices = game.remainingDice.map(i => [i]);
  if (game.remainingDice.length === 2) choices.push([...game.remainingDice], [...game.remainingDice].reverse());
  const moves: Move[] = [];
  for (let piece = 0; piece < 4; piece++) {
    for (const dice of choices) {
      const result = simulate(game, piece, dice);
      if (result) moves.push({ piece, dice, destination: result.players[result.turnIndex]!.pieces[piece]! });
    }
  }
  return moves;
}
export function publicGame(game: Game, guest: string, now = Date.now()): PublicRoom {
  const { members: _members, departed: _departed, cpuNextActionAt: _cpuClock,
    cpuPausedRemainingMs: _cpuPausedClock, turnSerial: _serial, tauntCooldowns: _taunts, ...state } = game;
  const me = playerFor(game, guest);
  return { ...state, turnSeconds: game.turnSeconds ?? 0, homeEntranceBlock: game.homeEntranceBlock ?? false, firstPlaceWins: game.firstPlaceWins ?? false, paused: game.paused ?? false,
    turnDeadline: game.turnDeadline ?? null, pausedBy: game.pausedBy ?? null,
    pausedRemainingMs: game.pausedRemainingMs ?? null, serverNow: now, revision: game.revision ?? 0,
    forfeitedIds: game.departed.filter(id => !game.finishOrder?.includes(id)),
    meId: me?.id ?? null, legalMoves: me?.id === game.players[game.turnIndex]?.id ? legalMoves(game) : [] };
}
// A ranked player remains seated (and may host/tick CPUs), but never rolls again.
function settlePlacings(game: Game) {
  const order = game.finishOrder ??= [];
  const remaining = game.players.filter(p => !game.departed.includes(p.id) && !order.includes(p.id));
  if (remaining.length <= 1 || !game.players.some(p => !p.isCpu && !game.departed.includes(p.id))) {
    if (remaining.length === 1) {
      order.push(remaining[0]!.id);
      event(game, `${remaining[0]!.name} takes ${ordinal(order.length)} place as the last remaining player.`);
    }
    game.winnerId ??= order[0] ?? null;
    game.status = "finished";
    game.remainingDice = [];
    game.extraTurn = false;
    // A finished table cannot be resumed, so it must not stay paused.
    game.paused = false;
    game.pausedBy = null;
    game.pausedRemainingMs = null;
    return true;
  }
  return false;
}
// Single dice are enough to test: a two-dice move always starts with a legal
// single die.
function canMoveWithSomeRoll(game: Game, turnIndex: number) {
  return [1, 2, 3, 4, 5, 6].some(die => legalMoves({
    ...game, status: "playing", paused: false, turnIndex, dice: [die], remainingDice: [0],
  }).length > 0);
}
function nextTurn(game: Game) {
  game.turnSerial = (game.turnSerial ?? 0) + 1;
  game.remainingDice = [];
  const active = (index: number) => {
    const id = game.players[index]!.id;
    return !game.departed.includes(id) && !game.finishOrder?.includes(id);
  };
  if (game.extraTurn && active(game.turnIndex) && canMoveWithSomeRoll(game, game.turnIndex)) {
    event(game, `${game.players[game.turnIndex]!.name} rolled a six and gets another turn.`);
  } else {
    // Skip anyone no roll could move. If that is everybody, fall back to the
    // next active seat so the table never stalls.
    const order = game.players.map((_, i) => (game.turnIndex + 1 + i) % game.players.length).filter(active);
    const next = order.findIndex(index => canMoveWithSomeRoll(game, index));
    for (const index of order.slice(0, Math.max(0, next))) {
      event(game, `${game.players[index]!.name} has no possible move. Turn skipped.`);
    }
    game.turnIndex = order[Math.max(0, next)] ?? game.turnIndex;
  }
  game.extraTurn = false;
}
/**
 * Measure how close a player is to bringing all four men to Heaven.
 * Higher values mean a higher likelihood of winning from the current board.
 */
export function playerProgress(player: { pieces: number[]; homeUnlocked?: boolean }, trackLength: number) {
  const heaven = trackLength + 5;
  const maxStepsPerPiece = heaven + 1; // base (-1) = 0, pos 0 = 1, ..., heaven = heaven + 1
  let home = 0;
  let progress = 0;
  let furthest = -1;
  for (const pos of player.pieces) {
    if (pos === heaven) home++;
    if (pos >= 0) progress += pos + 1;
    if (pos > furthest) furthest = pos;
  }
  const maxTotal = Math.max(1, player.pieces.length * maxStepsPerPiece);
  const percent = Math.round((progress / maxTotal) * 100);
  return { home, progress, furthest, unlocked: player.homeUnlocked ? 1 : 0, percent };
}

function rankRemainingByProgress(game: Game) {
  const order = game.finishOrder ??= [];
  const remaining = game.players
    .map((p, index) => ({ p, index, score: playerProgress(p, game.trackLength) }))
    .filter(({ p }) => !order.includes(p.id) && !game.departed.includes(p.id))
    .sort((a, b) =>
      b.score.home - a.score.home
      || b.score.progress - a.score.progress
      || b.score.furthest - a.score.furthest
      || b.score.unlocked - a.score.unlocked
      || a.index - b.index
    );
  for (const { p } of remaining) order.push(p.id);
}

/** Stop an unfinished game and rank whoever is still playing by board progress. */
export function endEarly(game: Game, text: string) {
  rankRemainingByProgress(game);
  game.winnerId ??= game.finishOrder?.[0] ?? null;
  game.status = "finished";
  game.endedEarly = true;
  game.remainingDice = [];
  game.extraTurn = false;
  game.paused = false;
  game.pausedBy = null;
  game.pausedRemainingMs = null;
  game.turnDeadline = null;
  delete game.cpuNextActionAt;
  delete game.cpuPausedRemainingMs;
  event(game, text);
}

function applyPlayerAction(game: Game, guest: string, action: GameAction): Game {
  const me = playerFor(game, guest);
  if (!me) throw new GameError("Join this room before playing.", 403);
  if (action.type === "add_cpu" || action.type === "remove_cpu" || action.type === "set_cpu_difficulty") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can manage CPU players.", 403);
    if (game.status !== "lobby") throw new GameError("CPU players can only be changed before the game starts.");
    if (action.cpuDifficulty !== undefined && !["easy", "standard", "hard"].includes(action.cpuDifficulty)) {
      throw new GameError("Choose Easy, Standard, or Hard for the CPU difficulty.");
    }
    if (action.type === "add_cpu") {
      if (game.players.length >= MAX_PLAYERS) throw new GameError("CPU players can fill a table up to four players.");
      let number = 1;
      while (game.players.some(p => p.name === `Computer ${number}`)) number++;
      const id = randomUUID();
      const name = `Computer ${number}`;
      game.players.push({
        id, name, isCpu: true, cpuDifficulty: action.cpuDifficulty ?? "standard", cornerName: "",
        color: firstAvailableColor(Math.max(game.capacity, game.players.length + 1), game.players),
        pieces: [-1, -1, -1, -1], homeUnlocked: false,
      });
      // CPU seats have private identities that cannot match a browser guest hash.
      game.members[id] = `cpu:${randomUUID()}`;
      game.capacity = Math.max(game.capacity, game.players.length);
      event(game, `${name} (CPU) joined the table.`);
    } else if (action.type === "set_cpu_difficulty") {
      const cpu = game.players.find(p => p.id === action.playerId && p.isCpu);
      if (!cpu) throw new GameError("Choose a CPU player to update.");
      if (!action.cpuDifficulty) throw new GameError("Choose Easy, Standard, or Hard for the CPU difficulty.");
      cpu.cpuDifficulty = action.cpuDifficulty;
      event(game, `${cpu.name} difficulty is now ${action.cpuDifficulty}.`);
    } else {
      const cpu = game.players.find(p => p.id === action.playerId && p.isCpu);
      if (!cpu) throw new GameError("Choose a CPU player to remove.");
      game.players = game.players.filter(p => p.id !== cpu.id);
      delete game.members[cpu.id];
      event(game, `${cpu.name} (CPU) was removed by the host.`);
    }
    return game;
  }
  if (action.type === "color") {
    if (me.isCpu || (action.playerId !== undefined && action.playerId !== me.id)) {
      throw new GameError("You can only choose your own corner colour.", 403);
    }
    if (game.status !== "lobby") throw new GameError("Corner colours can only be changed before the game starts.");
    if (typeof action.color !== "string" || !cornerColors(game.capacity).some(color => color === action.color)) {
      throw new GameError("Choose an available colour from this table's palette.");
    }
    if (game.players.some(p => p.id !== me.id && colorIdentity(p.color) === action.color)) {
      throw new GameError("That colour is already taken. Choose another available colour.", 409);
    }
    if (colorIdentity(me.color) === action.color) return game;
    me.color = action.color;
    event(game, `${me.name} changed their corner colour.`);
    return game;
  }
  if (action.type === "corner") {
    if (typeof action.cornerName !== "string" || action.cornerName.length > 24) throw new GameError("Corner names can have up to 24 characters.");
    me.cornerName = action.cornerName.trim();
    event(game, me.cornerName ? `${me.name}'s corner is now ${me.cornerName}.` : `${me.name} cleared their corner name.`);
    return game;
  }
  if (action.type === "leave") {
    if (game.status === "lobby") {
      game.players = game.players.filter(p => p.id !== me.id);
      delete game.members[me.id];
      // An unattended lobby must not keep an unmanageable table of CPUs.
      if (!game.players.some(p => !p.isCpu)) {
        game.players = [];
        game.members = {};
      }
    } else {
      game.departed.push(me.id);
      // Leaving after earning a place must not erase that place or its pieces.
      if (game.status === "playing" && !game.finishOrder?.includes(me.id)) me.pieces = [-1, -1, -1, -1];
      if (game.status === "playing" && !settlePlacings(game) && game.players[game.turnIndex]?.id === me.id) {
        game.extraTurn = false;
        nextTurn(game);
      }
    }
    if (game.hostId === me.id) game.hostId = game.players.find(p => !p.isCpu && !game.departed.includes(p.id))?.id ?? "";
    event(game, `${me.name} left the room.`);
    return game;
  }
  if (action.type === "rematch") {
    if (me.id !== game.hostId || game.status !== "finished") throw new GameError("Only the host can arrange a rematch after the game.");
    if (!isWithinPlayerLimit(game.capacity, game.players.length)) {
      throw new GameError("This table has more than four seats and is no longer playable. Its saved data and rankings have not been deleted.", 410);
    }
    game.players = game.players.filter(p => !game.departed.includes(p.id));
    game.capacity = Math.min(game.capacity, MAX_PLAYERS);
    game.departed = [];
    game.status = "lobby";
    game.winnerId = null;
    game.finishOrder = [];
    delete game.endedEarly;
    game.turnIndex = 0;
    game.dice = [];
    game.remainingDice = [];
    game.openingRolls = [];
    game.extraTurn = false;
    game.paused = false;
    game.pausedBy = null;
    game.pausedRemainingMs = null;
    game.turnDeadline = null;
    delete game.cpuPausedRemainingMs;
    game.players.forEach(p => { p.pieces = [-1, -1, -1, -1]; p.homeUnlocked = false; });
    event(game, "Rematch ready. The host can start when everyone is here.");
    return game;
  }
  if (action.type === "start") {
    if (me.id !== game.hostId) throw new GameError("Only the host can start the game.", 403);
    if (game.status !== "lobby" || game.players.length < 2) throw new GameError("At least two players are needed to start.");
    if (!isWithinPlayerLimit(game.capacity, game.players.length)) {
      throw new GameError("This table has more than four seats and is no longer playable. Its saved data has not been deleted.", 410);
    }
    game.capacity = Math.min(game.capacity, MAX_PLAYERS);
    game.trackLength = Math.max(4, game.players.length) * 13;
    // There is no separate highest-roll contest or automatic birth. Begin at
    // the first seat and roll clockwise; only a player's own six can born.
    game.openingRolls = [];
    game.turnIndex = 0;
    game.status = "playing";
    game.turnSerial = (game.turnSerial ?? 0) + 1;
    event(game, `Everyone starts in base. Roll clockwise: the first player to roll a six can born a piece. ${game.players[0]!.name} rolls first.`);
    return game;
  }
  if (game.status !== "playing") throw new GameError("The game is not in play.");
  if (game.players[game.turnIndex]!.id !== me.id) throw new GameError("Wait for your turn.", 403);
  if (action.type === "roll") {
    if (game.remainingDice.length) throw new GameError("Use your remaining dice before rolling again.");
    game.dice = [randomInt(1, 7), randomInt(1, 7)];
    game.remainingDice = [0, 1];
    game.extraTurn = game.dice.includes(6);
    event(game, `${me.name} rolled ${game.dice[0]} and ${game.dice[1]}.`);
    if (!legalMoves(game).length) {
      event(game, `${me.name} has no legal moves.`);
      nextTurn(game);
    }
    return game;
  }
  if (action.type === "move") {
    const move = legalMoves(game).find(m => m.piece === action.piece && JSON.stringify(m.dice) === JSON.stringify(action.dice));
    if (!move) throw new GameError("That move is not legal. Choose one of the highlighted moves.");
    const result = simulate(game, move.piece, move.dice)!;
    const player = result.players[result.turnIndex]!;
    result.remainingDice = result.remainingDice.filter(i => !move.dice.includes(i));
    if (move.destination !== result.trackLength + 5) event(result, `${me.name} moved piece ${move.piece + 1}.`);
    if (player.pieces.every(pos => pos === result.trackLength + 5)) {
      const order = result.finishOrder ??= [];
      result.remainingDice = [];
      result.extraTurn = false;
      if (result.firstPlaceWins && order.length === 0) {
        order.push(me.id);
        rankRemainingByProgress(result);
        result.winnerId = me.id;
        result.status = "finished";
        event(result, `${me.name} brought all four pieces to Heaven and won the game! Remaining players ranked by board progress.`,
          { kind: "win", actorId: me.id });
      } else {
        order.push(me.id);
        const place = order.length;
        result.winnerId ??= me.id;
        event(result, `${me.name} brought all four pieces to Heaven and finished in ${ordinal(place)} place!`,
          place === 1 ? { kind: "win", actorId: me.id } : {});
        if (!settlePlacings(result)) nextTurn(result);
      }
    } else if (!result.remainingDice.length || !legalMoves(result).length) {
      nextTurn(result);
    }
    return result;
  }
  throw new GameError("Unknown game action.");
}

// Evaluate formations on the shared track only: home-lane pieces cannot be
// captured and finished pieces must not count as a block.
function blockCount(game: Game, playerIndex: number) {
  const counts = new Map<number, number>();
  for (const position of game.players[playerIndex]!.pieces) {
    if (position >= 0 && position < game.trackLength) counts.set(position, (counts.get(position) ?? 0) + 1);
  }
  return [...counts.values()].filter(count => count >= 2).length;
}

// Count opponent dice outcomes that can capture our exposed pieces, using the
// same simulator for intervening blocks, ordered dice, and home restrictions.
function captureRisk(game: Game, playerIndex: number) {
  const player = game.players[playerIndex]!;
  const baseCount = player.pieces.filter(position => position === -1).length;
  const opponentGame = structuredClone(game);
  let risk = 0;
  for (let i = 0; i < game.players.length; i++) {
    if (i === playerIndex || game.departed.includes(game.players[i]!.id)) continue;
    opponentGame.turnIndex = i;
    for (let first = 1; first <= 6; first++) {
      for (let second = first; second <= 6; second++) {
        opponentGame.dice = [first, second];
        const choices = [[0], [1], [0, 1], [1, 0]];
        let captured = 0;
        for (let piece = 0; piece < 4; piece++) {
          // A piece never leaves base without a six.
          if (opponentGame.players[i]!.pieces[piece] === -1 && first !== 6 && second !== 6) continue;
          for (const dice of choices) {
            const result = simulate(opponentGame, piece, dice);
            if (result) captured = Math.max(captured,
              result.players[playerIndex]!.pieces.filter(position => position === -1).length - baseCount);
          }
        }
        risk += captured * (first === second ? 1 : 2);
      }
    }
  }
  return risk;
}

// All levels select exclusively from authoritative legal moves. Easy uses
// unbiased random choices; Standard preserves the original strategy exactly.
export function chooseCpuMove(game: Game): Move | undefined {
  const player = game.players[game.turnIndex];
  if (!player) return undefined;
  const moves = legalMoves(game);
  if (!moves.length) return undefined;
  const difficulty = player.cpuDifficulty ?? "standard";
  if (difficulty === "easy") return moves[randomInt(0, moves.length)];
  const riskCache = new Map<string, number>();
  const score = (move: Move) => {
    const result = simulate(game, move.piece, move.dice)!;
    const captures = result.players.reduce((total, p, i) => i === result.turnIndex ? total : total +
      p.pieces.filter(v => v === -1).length - game.players[i]!.pieces.filter(v => v === -1).length, 0);
    const standard = (move.destination === game.trackLength + 5 ? 1000 : 0)
      + captures * 150
      + (player.pieces[move.piece] === -1 ? 80 : 0)
      + move.destination * 0.5 + move.dice.length;
    if (difficulty !== "hard") return standard;
    // Duplicate die orders often produce identical boards. Evaluate their risk
    // once, and never mutate the authoritative position while considering moves.
    const key = JSON.stringify(result.players.map(p => [p.pieces, p.homeUnlocked]));
    let risk = riskCache.get(key);
    if (risk === undefined) {
      risk = captureRisk(result, result.turnIndex);
      riskCache.set(key, risk);
    }
    return standard
      + (blockCount(result, result.turnIndex) - blockCount(game, game.turnIndex)) * 120
      + (move.destination >= game.trackLength && player.pieces[move.piece]! < game.trackLength ? 180 : 0)
      - risk * 8;
  };
  return moves.map(move => ({ move, score: score(move) }))
    .sort((a, b) => b.score - a.score)[0]?.move;
}

export function applyAction(game: Game, guest: string, action: GameAction, now = Date.now()): Game {
  const wasFinished = game.status === "finished";
  const result = resolveAction(game, guest, action, now);
  // Friendly running score for private tables. Practice saves and public
  // tables start fresh each time, so they keep none.
  if (!wasFinished && result.status === "finished" && !result.endedEarly && result.code !== "PRACTICE" && result.mode !== "quick") {
    const winner = result.players.find(p => p.id === result.winnerId);
    if (winner) winner.wins = (winner.wins ?? 0) + 1;
  }
  return result;
}
function resolveAction(game: Game, guest: string, action: GameAction, now: number): Game {
  const me = playerFor(game, guest);
  if (!me) throw new GameError("Join this room before playing.", 403);
  if ((action.type === "game_tick" || action.type === "cpu_tick") && me.isCpu) {
    throw new GameError("Join this room before advancing CPU play.", 403);
  }
  const before = game.turnSerial ?? 0;
  if (turnExpired(game, now)) {
    const name = game.players[game.turnIndex]!.name;
    event(game, `${name} ran out of time. Unused dice and the extra turn were forfeited.`);
    game.extraTurn = false;
    nextTurn(game);
    syncClocks(game, now, before, CPU_TURN_DELAY);
    // An expired move must not be applied to the next player's turn, even if
    // the same person would otherwise have earned a six/extra turn.
    if (action.type === "roll" || action.type === "move") return game;
  }
  const currentTurn = game.turnSerial ?? 0;
  if (action.type === "timer") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can change the turn timer.", 403);
    if (game.status !== "lobby") throw new GameError("Choose the turn timer before starting.");
    if (action.turnSeconds !== 0 && action.turnSeconds !== 60) throw new GameError("Choose no time limit or 60 seconds.");
    game.turnSeconds = action.turnSeconds;
    event(game, action.turnSeconds ? "The host enabled 60-second turns." : "The host chose casual play with no time limit.");
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "home_entrance_block") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can change house rules.", 403);
    if (game.status !== "lobby") throw new GameError("Choose house rules before starting.");
    if (typeof action.homeEntranceBlock !== "boolean") throw new GameError("Choose whether the Home Entrance Block rule is enabled.");
    game.homeEntranceBlock = action.homeEntranceBlock;
    event(game, action.homeEntranceBlock
      ? "The host enabled the Home Entrance Block rule."
      : "The host set standard home entry (no entrance block required).");
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "first_place_wins") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can change house rules.", 403);
    if (game.status !== "lobby") throw new GameError("Choose house rules before starting.");
    if (typeof action.firstPlaceWins !== "boolean") throw new GameError("Choose whether first place ends the game.");
    game.firstPlaceWins = action.firstPlaceWins;
    event(game, action.firstPlaceWins
      ? "The host enabled first-place-only play."
      : "The host chose to play for all available places.");
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "taunt_phrase") {
    if (me.isCpu) throw new GameError("Only human players can set catchphrases.", 403);
    if (action.killTaunt !== undefined) {
      if (typeof action.killTaunt !== "string" || action.killTaunt.length > TAUNT_PHRASE_MAX) {
        throw new GameError(`Kill catchphrase can have up to ${TAUNT_PHRASE_MAX} characters.`);
      }
      me.killTaunt = action.killTaunt.trim() || undefined;
    }
    if (action.heavenTaunt !== undefined) {
      if (typeof action.heavenTaunt !== "string" || action.heavenTaunt.length > TAUNT_PHRASE_MAX) {
        throw new GameError(`Heaven catchphrase can have up to ${TAUNT_PHRASE_MAX} characters.`);
      }
      me.heavenTaunt = action.heavenTaunt.trim() || undefined;
    }
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "taunt") {
    if (me.isCpu) throw new GameError("Only human players can send taunts.", 403);
    if (game.status === "lobby") throw new GameError("Taunts are available once the game starts.");
    const preset = findTauntPreset(action.tauntId);
    if (!preset) throw new GameError("Choose one of the available taunts.");
    const last = game.tauntCooldowns?.[me.id] ?? 0;
    if (now - last < TAUNT_COOLDOWN_MS) throw new GameError("Wait a moment before sending another taunt.", 429);
    game.tauntCooldowns = { ...(game.tauntCooldowns ?? {}), [me.id]: now };
    event(game, `${me.name}: ${preset.label}`, { kind: "taunt", tauntId: preset.id, actorId: me.id });
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "pause" || action.type === "resume") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can pause or resume the table.", 403);
    if (game.status !== "playing") throw new GameError("Only a game in progress can be paused or resumed.");
    if (action.type === "pause" && !game.paused) {
      freezeClocks(game, now);
      game.paused = true;
      game.pausedBy = me.id;
      event(game, `${me.name} paused the table.`);
    } else if (action.type === "resume" && game.paused) {
      restoreClocks(game, now, CPU_TURN_DELAY);
      game.paused = false;
      game.pausedBy = null;
      event(game, `${me.name} resumed the table.`);
    }
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "end_after_first") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can end the game early.", 403);
    if (game.status !== "playing") throw new GameError("Only a game in progress can be ended.");
    if (!(game.finishOrder && game.finishOrder.length >= 1)) {
      throw new GameError("Wait until 1st place is decided before ending the game early.");
    }
    rankRemainingByProgress(game);
    game.status = "finished";
    game.remainingDice = [];
    game.extraTurn = false;
    game.paused = false;
    game.pausedBy = null;
    game.pausedRemainingMs = null;
    game.turnDeadline = null;
    delete game.cpuNextActionAt;
    event(game, `${me.name} ended the game after 1st place. Remaining players ranked by board progress.`);
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (action.type === "end_game") {
    if (me.id !== game.hostId || me.isCpu) throw new GameError("Only the host can end the game.", 403);
    if (game.status !== "playing") throw new GameError("Only a game in progress can be ended.");
    if (game.code === "PRACTICE" || game.mode === "quick") throw new GameError("This table cannot be ended this way.");
    endEarly(game, `${me.name} ended the game. Places are ranked by board progress.`);
    return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
  }
  if (game.paused && game.status !== "finished" && action.type !== "leave" && action.type !== "corner") {
    if (action.type === "game_tick" || action.type === "cpu_tick") return game;
    throw new GameError("The table is paused. Wait for the host to resume.");
  }
  if (action.type === "cpu_tick" || action.type === "game_tick") {
    const cpu = game.players[game.turnIndex];
    if (game.status !== "playing" || !cpu?.isCpu) return syncClocks(game, now, currentTurn, CPU_TURN_DELAY);
    if (game.cpuNextActionAt === undefined) {
      game.cpuNextActionAt = now + CPU_TURN_DELAY;
      return game;
    }
    // Serialized room actions plus this saved deadline prevent several connected
    // clients (or a refresh) from rolling/moving the CPU more than once at a time.
    if (now < game.cpuNextActionAt) return game;
    let next: GameAction = { type: "roll" };
    if (game.remainingDice.length) {
      const move = chooseCpuMove(game);
      if (!move) throw new GameError("The CPU could not find a legal move.");
      next = { type: "move", piece: move.piece, dice: move.dice };
    }
    const result = applyPlayerAction(game, game.members[cpu.id]!, next);
    if (result.status === "playing" && result.players[result.turnIndex]?.isCpu) {
      result.cpuNextActionAt = now + CPU_TURN_DELAY;
    } else {
      delete result.cpuNextActionAt;
    }
    return syncClocks(result, now, currentTurn, CPU_TURN_DELAY);
  }
  const result = applyPlayerAction(game, guest, action);
  return syncClocks(result, now, currentTurn, CPU_TURN_DELAY);
}
