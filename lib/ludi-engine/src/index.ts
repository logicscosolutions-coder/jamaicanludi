import type { GetRoomResponse } from "@workspace/api-zod";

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
export type Game = Omit<PublicRoom, "legalMoves" | "meId"> & {
  members: Record<string, string>;
  departed: string[];
};
export const COLORS = ["#e2493d", "#e8b936", "#22965d", "#3480ce", "#a16bd5", "#ef843e", "#d359a1", "#34a8ab", "#8d9b36", "#7958c6"];

export class GameError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function event(game: Game, text: string) {
  game.events.push({ id: randomUUID(), text });
  game.events = game.events.slice(-40);
}
export function createGame(code: string, name: string, capacity: number, guest: string, cornerName = ""): Game {
  const id = randomUUID();
  const game: Game = {
    code, capacity, status: "lobby", hostId: id,
    players: [{ id, name, cornerName: cornerName.trim(), color: COLORS[0]!, pieces: [-1, -1, -1, -1], homeUnlocked: false }],
    turnIndex: 0, dice: [], remainingDice: [], events: [], trackLength: 52,
    winnerId: null, extraTurn: false, openingRolls: [], members: { [id]: guest }, departed: [],
  };
  event(game, `${name} created the room.`);
  return game;
}
export function playerFor(game: Game, guest: string) {
  return game.players.find(p => game.members[p.id] === guest && !game.departed.includes(p.id));
}
export function join(game: Game, name: string, guest: string, cornerName = "") {
  if (playerFor(game, guest)) return;
  if (game.status !== "lobby") throw new GameError("This game has already started. Ask the host for a new game.");
  if (game.players.length >= game.capacity) throw new GameError("This room is full.");
  const id = randomUUID();
  const color = COLORS.find(c => !game.players.some(p => p.color === c))!;
  game.players.push({ id, name, cornerName: cornerName.trim(), color, pieces: [-1, -1, -1, -1], homeUnlocked: false });
  game.members[id] = guest;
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
      destination = 0;
    } else {
      destination = from + steps;
      if (destination > copy.trackLength + 5) return null;
      if (destination >= copy.trackLength && !player.homeUnlocked) return null;
    }
    for (let at = from === -1 ? 0 : from + 1; at <= Math.min(destination, copy.trackLength - 1); at++) {
      if (occupancy(copy, globalSquare(copy, copy.turnIndex, at), copy.turnIndex).some(o => o.count >= 2)) return null;
    }
    if (destination < copy.trackLength) {
      const square = globalSquare(copy, copy.turnIndex, destination);
      for (const occupant of occupancy(copy, square, copy.turnIndex)) {
        const opponent = copy.players[occupant.index]!;
        opponent.pieces = opponent.pieces.map(pos => pos >= 0 && pos < copy.trackLength && globalSquare(copy, occupant.index, pos) === square ? -1 : pos);
        event(copy, `${player.name} captured ${opponent.name}'s piece.`);
      }
    }
    player.pieces[piece] = destination;
    if (!player.homeUnlocked && player.pieces.filter(pos => pos === copy.trackLength - 1).length >= 2) {
      player.homeUnlocked = true;
      event(copy, `${player.name} formed a block at the home entrance. Home unlocked!`);
    }
  }
  return copy;
}
export function legalMoves(game: Game): Move[] {
  if (game.status !== "playing" || !game.remainingDice.length) return [];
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
export function publicGame(game: Game, guest: string): PublicRoom {
  const { members: _members, departed: _departed, ...state } = game;
  const me = playerFor(game, guest);
  return { ...state, meId: me?.id ?? null, legalMoves: me?.id === game.players[game.turnIndex]?.id ? legalMoves(game) : [] };
}
function nextTurn(game: Game) {
  game.remainingDice = [];
  if (game.extraTurn) {
    event(game, `${game.players[game.turnIndex]!.name} rolled a six and gets another turn.`);
  } else {
    do { game.turnIndex = (game.turnIndex + 1) % game.players.length; }
    while (game.departed.includes(game.players[game.turnIndex]!.id));
  }
  game.extraTurn = false;
}
export function applyAction(game: Game, guest: string, action: { type: string; piece?: number; dice?: number[]; cornerName?: string }): Game {
  const me = playerFor(game, guest);
  if (!me) throw new GameError("Join this room before playing.", 403);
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
    } else {
      game.departed.push(me.id);
      me.pieces = [-1, -1, -1, -1];
      const active = game.players.filter(p => !game.departed.includes(p.id));
      if (game.status === "playing" && active.length <= 1) {
        game.status = "finished";
        game.winnerId = active[0]?.id ?? null;
      } else if (game.status === "playing" && game.players[game.turnIndex]?.id === me.id) {
        game.extraTurn = false;
        nextTurn(game);
      }
    }
    if (game.hostId === me.id) game.hostId = game.players.find(p => !game.departed.includes(p.id))?.id ?? "";
    event(game, `${me.name} left the room.`);
    return game;
  }
  if (action.type === "rematch") {
    if (me.id !== game.hostId || game.status !== "finished") throw new GameError("Only the host can arrange a rematch after the game.");
    game.players = game.players.filter(p => !game.departed.includes(p.id));
    game.departed = [];
    game.status = "lobby";
    game.winnerId = null;
    game.turnIndex = 0;
    game.dice = [];
    game.remainingDice = [];
    game.openingRolls = [];
    game.extraTurn = false;
    game.players.forEach(p => { p.pieces = [-1, -1, -1, -1]; p.homeUnlocked = false; });
    event(game, "Rematch ready. The host can start when everyone is here.");
    return game;
  }
  if (action.type === "start") {
    if (me.id !== game.hostId) throw new GameError("Only the host can start the game.", 403);
    if (game.status !== "lobby" || game.players.length < 2) throw new GameError("At least two players are needed to start.");
    game.trackLength = Math.max(4, game.players.length) * 13;
    game.openingRolls = game.players.map(() => randomInt(1, 7));
    let contenders = game.players.map((_, i) => i);
    while (contenders.length > 1) {
      const highest = Math.max(...contenders.map(i => game.openingRolls[i]!));
      contenders = contenders.filter(i => game.openingRolls[i] === highest);
      if (contenders.length > 1) {
        event(game, "Opening roll tied. Tied players roll again.");
        contenders.forEach(i => { game.openingRolls[i] = randomInt(1, 7); });
      }
    }
    game.turnIndex = contenders[0]!;
    game.status = "playing";
    event(game, `${game.players[game.turnIndex]!.name} won the opening roll. Let the game begin!`);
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
    event(result, `${me.name} moved piece ${move.piece + 1}${move.destination === result.trackLength + 5 ? " home" : ""}.`);
    if (player.pieces.every(pos => pos === result.trackLength + 5)) {
      result.status = "finished";
      result.winnerId = me.id;
      result.remainingDice = [];
      event(result, `${me.name} brought all four pieces home and won!`);
    } else if (!result.remainingDice.length || !legalMoves(result).length) {
      nextTurn(result);
    }
    return result;
  }
  throw new GameError("Unknown game action.");
}
