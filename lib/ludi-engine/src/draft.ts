import { findTauntPreset, TAUNT_COOLDOWN_MS } from "./taunts.ts";

export type DraftSide = "dark" | "light";
export type DraftDifficulty = "easy" | "standard" | "hard";
export type DraftStatus = "lobby" | "playing" | "finished";

export interface DraftCoord {
  r: number;
  c: number;
}

export interface DraftPiece {
  side: DraftSide;
  king: boolean;
}

export type DraftBoard = (DraftPiece | null)[][];

export interface DraftMove {
  from: DraftCoord;
  to: DraftCoord;
  captured?: DraftCoord;
}

export interface DraftPendingHuff {
  bySide: DraftSide;
  squares: DraftCoord[];
}

export interface DraftEvent {
  id: string;
  at: number;
  text: string;
  kind?: "capture" | "king" | "huff" | "win" | "taunt";
  actorId?: string;
  tauntId?: string;
}

export interface DraftPlayer {
  id: string;
  name: string;
  side: DraftSide;
  isCpu?: boolean;
  cpuDifficulty?: DraftDifficulty;
}

export interface DraftGame {
  code: string;
  revision: number;
  status: DraftStatus;
  hostId: string;
  huffRule: boolean;
  board: DraftBoard;
  turn: DraftSide;
  mustContinueAt: DraftCoord | null;
  pendingHuff: DraftPendingHuff | null;
  winner: DraftSide | null;
  winReason: "captured_all" | "no_moves" | "forfeit" | null;
  players: DraftPlayer[];
  members: Record<string, string>;
  tauntCooldowns?: Record<string, number>;
  events: DraftEvent[];
  captures: { dark: number; light: number };
  lastMove: DraftMove | null;
  updatedAt: number;
}

export interface PublicDraftRoom extends Omit<DraftGame, "members" | "tauntCooldowns"> {
  meId: string | null;
  legalMoves: DraftMove[];
  canHuff: boolean;
}

export type DraftAction =
  | { type: "start" }
  | { type: "set_huff"; huffRule: boolean }
  | { type: "move"; from: DraftCoord; to: DraftCoord }
  | { type: "huff"; target?: DraftCoord }
  | { type: "taunt"; tauntId: string }
  | { type: "rematch" }
  | { type: "leave" };

export class DraftError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const DIRS: readonly [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function isDarkSquare(r: number, c: number): boolean {
  return (r + c) % 2 === 1;
}

export function otherSide(side: DraftSide): DraftSide {
  return side === "dark" ? "light" : "dark";
}

export function createInitialDraftBoard(): DraftBoard {
  const board: DraftBoard = Array.from({ length: 8 }, () => Array<DraftPiece | null>(8).fill(null));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (!isDarkSquare(r, c)) continue;
      if (r <= 2) board[r][c] = { side: "light", king: false };
      else if (r >= 5) board[r][c] = { side: "dark", king: false };
    }
  }
  return board;
}

export function cloneBoard(board: DraftBoard): DraftBoard {
  return board.map(row => row.map(cell => (cell ? { ...cell } : null)));
}

export function countPieces(board: DraftBoard): { dark: number; light: number } {
  let dark = 0;
  let light = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p?.side === "dark") dark++;
      else if (p?.side === "light") light++;
    }
  }
  return { dark, light };
}

/** Captures available from a single square (men capture forward AND backward; flying kings capture along full diagonals). */
export function capturesFromSquare(board: DraftBoard, r: number, c: number): DraftMove[] {
  const piece = board[r]?.[c];
  if (!piece) return [];
  const enemy = otherSide(piece.side);
  const moves: DraftMove[] = [];

  if (!piece.king) {
    // Jamaican Draft: regular men capture diagonally forward AND backward!
    for (const [dr, dc] of DIRS) {
      const midR = r + dr;
      const midC = c + dc;
      const landR = r + dr * 2;
      const landC = c + dc * 2;
      if (!inBounds(landR, landC)) continue;
      const mid = board[midR][midC];
      if (mid && mid.side === enemy && board[landR][landC] === null) {
        moves.push({ from: { r, c }, to: { r: landR, c: landC }, captured: { r: midR, c: midC } });
      }
    }
    return moves;
  }

  // Flying king: scan any number of empty squares to an enemy piece, then land on ANY empty square beyond it.
  for (const [dr, dc] of DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    let foundEnemy: DraftCoord | null = null;
    while (inBounds(nr, nc)) {
      const cell = board[nr][nc];
      if (!foundEnemy) {
        if (cell === null) {
          nr += dr;
          nc += dc;
          continue;
        }
        if (cell.side === enemy) {
          foundEnemy = { r: nr, c: nc };
          nr += dr;
          nc += dc;
          continue;
        }
        break; // blocked by own piece
      } else {
        if (cell === null) {
          moves.push({ from: { r, c }, to: { r: nr, c: nc }, captured: foundEnemy });
          nr += dr;
          nc += dc;
          continue;
        }
        break; // blocked by second piece
      }
    }
  }
  return moves;
}

/** Non-capture moves from a single square (men move 1 diagonally forward; flying kings slide any distance). */
export function quietMovesFromSquare(board: DraftBoard, r: number, c: number): DraftMove[] {
  const piece = board[r]?.[c];
  if (!piece) return [];
  const moves: DraftMove[] = [];

  if (!piece.king) {
    const forward = piece.side === "dark" ? -1 : 1;
    for (const dc of [-1, 1] as const) {
      const nr = r + forward;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] === null) {
        moves.push({ from: { r, c }, to: { r: nr, c: nc } });
      }
    }
    return moves;
  }

  // Flying king quiet slides
  for (const [dr, dc] of DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc) && board[nr][nc] === null) {
      moves.push({ from: { r, c }, to: { r: nr, c: nc } });
      nr += dr;
      nc += dc;
    }
  }
  return moves;
}

export function allCapturesForSide(board: DraftBoard, side: DraftSide): DraftMove[] {
  const out: DraftMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.side === side) {
        out.push(...capturesFromSquare(board, r, c));
      }
    }
  }
  return out;
}

export function allQuietMovesForSide(board: DraftBoard, side: DraftSide): DraftMove[] {
  const out: DraftMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.side === side) {
        out.push(...quietMovesFromSquare(board, r, c));
      }
    }
  }
  return out;
}

export function legalDraftMoves(game: Pick<DraftGame, "status" | "board" | "turn" | "mustContinueAt" | "huffRule">): DraftMove[] {
  if (game.status !== "playing") return [];
  if (game.mustContinueAt) {
    return capturesFromSquare(game.board, game.mustContinueAt.r, game.mustContinueAt.c);
  }
  const captures = allCapturesForSide(game.board, game.turn);
  if (captures.length > 0 && !game.huffRule) {
    // Opportune take: any legal capture path is allowed, not forced to pick longest.
    return captures;
  }
  const quiet = allQuietMovesForSide(game.board, game.turn);
  return captures.length > 0 ? [...captures, ...quiet] : quiet;
}

function makeEvent(idPrefix: string, at: number, text: string, extra?: Partial<DraftEvent>): DraftEvent {
  return { id: `${idPrefix}-${at}-${Math.random().toString(36).slice(2, 6)}`, at, text, ...extra };
}

function appendEvent(game: DraftGame, ev: DraftEvent) {
  game.events.push(ev);
  if (game.events.length > 50) game.events = game.events.slice(-50);
}

export function createDraftGame(
  code: string,
  hostName: string,
  hostGuestId: string,
  options?: { huffRule?: boolean; solo?: boolean; cpuDifficulty?: DraftDifficulty; now?: number },
): DraftGame {
  const now = options?.now ?? Date.now();
  const hostId = "draft-dark";
  const players: DraftPlayer[] = [{ id: hostId, name: hostName.trim() || "Player 1", side: "dark" }];
  const members: Record<string, string> = { [hostId]: hostGuestId };

  if (options?.solo) {
    players.push({
      id: "draft-light",
      name: "Computer",
      side: "light",
      isCpu: true,
      cpuDifficulty: options.cpuDifficulty ?? "standard",
    });
  }

  return {
    code,
    revision: 1,
    status: options?.solo ? "playing" : "lobby",
    hostId,
    huffRule: Boolean(options?.huffRule),
    board: createInitialDraftBoard(),
    turn: "dark",
    mustContinueAt: null,
    pendingHuff: null,
    winner: null,
    winReason: null,
    players,
    members,
    tauntCooldowns: {},
    events: [
      makeEvent("ev", now, options?.solo
        ? "Jamaican Draft started. Dark moves first."
        : `${players[0].name} opened a Jamaican Draft table.`),
    ],
    captures: { dark: 0, light: 0 },
    lastMove: null,
    updatedAt: now,
  };
}

export function joinDraftGame(game: DraftGame, name: string, guestId: string, now = Date.now()): DraftPlayer {
  const existing = game.players.find(p => game.members[p.id] === guestId);
  if (existing) return existing;
  if (game.status !== "lobby") throw new DraftError("This Draft game has already started.", 409);
  if (game.players.length >= 2) throw new DraftError("This Draft table already has two players.", 409);

  const player: DraftPlayer = { id: "draft-light", name: name.trim() || "Player 2", side: "light" };
  game.players.push(player);
  game.members[player.id] = guestId;
  game.revision++;
  game.updatedAt = now;
  appendEvent(game, makeEvent("join", now, `${player.name} pulled up a chair as Light.`));
  return player;
}

export function publicDraftRoom(game: DraftGame, guestId: string | null): PublicDraftRoom {
  const me = guestId ? game.players.find(p => game.members[p.id] === guestId) ?? null : null;
  const { members: _m, tauntCooldowns: _t, ...rest } = game;
  const canHuff = game.status === "playing"
    && game.pendingHuff !== null
    && game.pendingHuff.bySide === game.turn
    && (me ? me.side === game.turn : false);
  return {
    ...rest,
    meId: me?.id ?? null,
    legalMoves: legalDraftMoves(game),
    canHuff,
  };
}

function checkGameEnd(game: DraftGame, now: number) {
  const counts = countPieces(game.board);
  if (counts.dark === 0) {
    game.status = "finished";
    game.winner = "light";
    game.winReason = "captured_all";
    const winnerName = game.players.find(p => p.side === "light")?.name ?? "Light";
    appendEvent(game, makeEvent("win", now, `${winnerName} captured every piece and won!`, { kind: "win" }));
    return;
  }
  if (counts.light === 0) {
    game.status = "finished";
    game.winner = "dark";
    game.winReason = "captured_all";
    const winnerName = game.players.find(p => p.side === "dark")?.name ?? "Dark";
    appendEvent(game, makeEvent("win", now, `${winnerName} captured every piece and won!`, { kind: "win" }));
    return;
  }
  const nextMoves = legalDraftMoves(game);
  if (nextMoves.length === 0) {
    const victor = otherSide(game.turn);
    game.status = "finished";
    game.winner = victor;
    game.winReason = "no_moves";
    const winnerName = game.players.find(p => p.side === victor)?.name ?? victor;
    appendEvent(game, makeEvent("win", now, `${winnerName} locked the board and won!`, { kind: "win" }));
  }
}

export function applyDraftAction(game: DraftGame, guestId: string, action: DraftAction, now = Date.now()): DraftGame {
  const actor = game.players.find(p => game.members[p.id] === guestId);
  if (!actor) throw new DraftError("Join this Draft table first.", 403);

  if (action.type === "set_huff") {
    if (game.status !== "lobby") throw new DraftError("Rules can only change before the game starts.", 409);
    if (actor.id !== game.hostId) throw new DraftError("Only the host can change table rules.", 403);
    game.huffRule = Boolean(action.huffRule);
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("rule", now, game.huffRule
      ? "Huff rule enabled: missing a jump lets your opponent huff that piece."
      : "Strict mandatory capture enabled."));
    return game;
  }

  if (action.type === "start") {
    if (game.status !== "lobby") throw new DraftError("Game has already started.", 409);
    if (actor.id !== game.hostId) throw new DraftError("Only the host can start the game.", 403);
    if (game.players.length < 2) throw new DraftError("Need two players to start Jamaican Draft.", 409);
    game.status = "playing";
    game.board = createInitialDraftBoard();
    game.turn = "dark";
    game.mustContinueAt = null;
    game.pendingHuff = null;
    game.winner = null;
    game.winReason = null;
    game.captures = { dark: 0, light: 0 };
    game.lastMove = null;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("start", now, "Game on! Dark moves first."));
    return game;
  }

  if (action.type === "taunt") {
    if (game.status === "lobby") throw new DraftError("Start the game before sending taunts.", 409);
    const preset = findTauntPreset(action.tauntId);
    if (!preset) throw new DraftError("Choose a valid table taunt.", 400);
    const cooldowns = (game.tauntCooldowns ??= {});
    const last = cooldowns[actor.id] ?? 0;
    if (now - last < TAUNT_COOLDOWN_MS) throw new DraftError("Give it a second before sending another taunt.", 429);
    cooldowns[actor.id] = now;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("taunt", now, `${actor.name}: ${preset.label}`, { kind: "taunt", actorId: actor.id, tauntId: preset.id }));
    return game;
  }

  if (action.type === "huff") {
    if (game.status !== "playing") throw new DraftError("Game is not in progress.", 409);
    if (actor.side !== game.turn) throw new DraftError("You can only huff on your turn.", 409);
    if (!game.pendingHuff || game.pendingHuff.bySide !== actor.side || game.pendingHuff.squares.length === 0) {
      throw new DraftError("There is no missed capture to huff.", 409);
    }
    const target = action.target
      ? game.pendingHuff.squares.find(sq => sq.r === action.target!.r && sq.c === action.target!.c)
      : game.pendingHuff.squares[0];
    if (!target) throw new DraftError("Choose a piece that missed a capture.", 400);
    const piece = game.board[target.r]?.[target.c];
    if (piece && piece.side === otherSide(actor.side)) {
      game.board[target.r][target.c] = null;
      game.captures[actor.side]++;
    }
    game.pendingHuff = null;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("huff", now, `${actor.name} called Huff and removed a piece!`, { kind: "huff", actorId: actor.id }));
    checkGameEnd(game, now);
    return game;
  }

  if (action.type === "move") {
    if (game.status !== "playing") throw new DraftError("Game is not in progress.", 409);
    if (actor.side !== game.turn) throw new DraftError("Wait for your turn.", 409);
    return executeDraftMove(game, actor, action.from, action.to, now);
  }

  if (action.type === "rematch") {
    if (game.status !== "finished") throw new DraftError("Finish the current game before a rematch.", 409);
    // Swap dark/light sides on rematch so both players get to move first!
    for (const p of game.players) {
      p.side = otherSide(p.side);
    }
    game.board = createInitialDraftBoard();
    game.turn = "dark";
    game.mustContinueAt = null;
    game.pendingHuff = null;
    game.winner = null;
    game.winReason = null;
    game.captures = { dark: 0, light: 0 };
    game.lastMove = null;
    game.status = "playing";
    game.revision++;
    game.updatedAt = now;
    const darkPlayer = game.players.find(p => p.side === "dark");
    appendEvent(game, makeEvent("rematch", now, `Rematch! Sides swapped — ${darkPlayer?.name ?? "Dark"} moves first.`));
    return game;
  }

  if (action.type === "leave") {
    if (game.status === "playing") {
      const winner = otherSide(actor.side);
      game.status = "finished";
      game.winner = winner;
      game.winReason = "forfeit";
      game.revision++;
      game.updatedAt = now;
      appendEvent(game, makeEvent("leave", now, `${actor.name} left the table.`, { kind: "win" }));
      return game;
    }
    if (game.status === "lobby") {
      game.players = game.players.filter(p => p.id !== actor.id);
      delete game.members[actor.id];
      if (game.hostId === actor.id && game.players[0]) {
        game.hostId = game.players[0].id;
      }
      game.revision++;
      game.updatedAt = now;
    }
    return game;
  }

  throw new DraftError("Unsupported Draft action.", 400);
}

export function executeDraftMove(
  game: DraftGame,
  actor: DraftPlayer,
  from: DraftCoord,
  to: DraftCoord,
  now = Date.now(),
): DraftGame {
  const legal = legalDraftMoves(game);
  const chosen = legal.find(m => m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c);
  if (!chosen) throw new DraftError("That move is not legal.", 409);

  // If the current player had a pending huff option and chose to move instead, the huff expires.
  if (game.pendingHuff && game.pendingHuff.bySide === actor.side) {
    game.pendingHuff = null;
  }

  // Check if huffRule is on and player made a quiet move while captures existed.
  let missedCaptureSquares: DraftCoord[] = [];
  if (game.huffRule && !chosen.captured && !game.mustContinueAt) {
    const availCaps = allCapturesForSide(game.board, actor.side);
    if (availCaps.length > 0) {
      const unique = new Map<string, DraftCoord>();
      for (const cap of availCaps) {
        // If they moved one of the pieces that could have captured, point to its new square!
        const sq = (cap.from.r === chosen.from.r && cap.from.c === chosen.from.c) ? chosen.to : cap.from;
        unique.set(`${sq.r},${sq.c}`, sq);
      }
      missedCaptureSquares = [...unique.values()];
    }
  }

  const piece = game.board[chosen.from.r][chosen.from.c]!;
  game.board[chosen.from.r][chosen.from.c] = null;
  game.board[chosen.to.r][chosen.to.c] = piece;
  game.lastMove = chosen;

  if (chosen.captured) {
    game.board[chosen.captured.r][chosen.captured.c] = null;
    game.captures[actor.side]++;
    appendEvent(game, makeEvent("cap", now, `${actor.name} captured a piece!`, { kind: "capture", actorId: actor.id }));

    // Check for mandatory multi-jump continuation BEFORE crowning (Jamaican Draft rule:
    // passing through the back row mid-capture does NOT crown the piece).
    const nextJumps = capturesFromSquare(game.board, chosen.to.r, chosen.to.c);
    if (nextJumps.length > 0) {
      game.mustContinueAt = { r: chosen.to.r, c: chosen.to.c };
      game.revision++;
      game.updatedAt = now;
      return game;
    }
  }

  // Turn ends — check promotion ONLY when finishing on the opponent's back row.
  const backRow = actor.side === "dark" ? 0 : 7;
  if (!piece.king && chosen.to.r === backRow) {
    piece.king = true;
    appendEvent(game, makeEvent("king", now, `${actor.name} crowned a Flying King!`, { kind: "king", actorId: actor.id }));
  }

  game.mustContinueAt = null;
  game.turn = otherSide(actor.side);
  if (missedCaptureSquares.length > 0) {
    game.pendingHuff = { bySide: game.turn, squares: missedCaptureSquares };
  }
  game.revision++;
  game.updatedAt = now;
  checkGameEnd(game, now);
  return game;
}

function evaluateBoard(board: DraftBoard, perspective: DraftSide): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const sign = p.side === perspective ? 1 : -1;
      const base = p.king ? 5.5 : 1.5;
      const advance = p.king ? 0 : (p.side === "dark" ? (7 - r) * 0.08 : r * 0.08);
      const center = (c >= 2 && c <= 5 && r >= 2 && r <= 5) ? 0.15 : 0;
      score += sign * (base + advance + center);
    }
  }
  return score;
}

function simulateMove(
  board: DraftBoard,
  turn: DraftSide,
  move: DraftMove,
): { board: DraftBoard; nextTurn: DraftSide; continueAt: DraftCoord | null } {
  const next = cloneBoard(board);
  const piece = next[move.from.r][move.from.c]!;
  next[move.from.r][move.from.c] = null;
  next[move.to.r][move.to.c] = piece;
  if (move.captured) {
    next[move.captured.r][move.captured.c] = null;
    if (capturesFromSquare(next, move.to.r, move.to.c).length > 0) {
      return { board: next, nextTurn: turn, continueAt: move.to };
    }
  }
  const backRow = turn === "dark" ? 0 : 7;
  if (!piece.king && move.to.r === backRow) piece.king = true;
  return { board: next, nextTurn: otherSide(turn), continueAt: null };
}

export function chooseDraftCpuMove(game: DraftGame, difficulty: DraftDifficulty = "standard"): DraftMove | null {
  // CPU always takes captures when available (never intentionally triggers a huff).
  const forcedCaps = game.mustContinueAt
    ? capturesFromSquare(game.board, game.mustContinueAt.r, game.mustContinueAt.c)
    : allCapturesForSide(game.board, game.turn);
  const moves = forcedCaps.length > 0 ? forcedCaps : legalDraftMoves(game);
  if (moves.length === 0) return null;
  if (difficulty === "easy") {
    return moves[Math.floor(Math.random() * moves.length)]!;
  }

  const side = game.turn;
  const search = (board: DraftBoard, turn: DraftSide, continueAt: DraftCoord | null, depth: number): number => {
    const caps = continueAt ? capturesFromSquare(board, continueAt.r, continueAt.c) : allCapturesForSide(board, turn);
    const avail = caps.length > 0 ? caps : allQuietMovesForSide(board, turn);
    if (avail.length === 0) return turn === side ? -1000 : 1000;
    if (depth === 0) return evaluateBoard(board, side);

    const maximizing = turn === side;
    let best = maximizing ? -Infinity : Infinity;
    for (const m of avail) {
      const sim = simulateMove(board, turn, m);
      const val = search(sim.board, sim.nextTurn, sim.continueAt, sim.continueAt ? depth : depth - 1);
      if (maximizing) {
        if (val > best) best = val;
      } else {
        if (val < best) best = val;
      }
    }
    return best;
  };

  const depth = difficulty === "hard" ? 2 : 1;
  let bestMove = moves[0]!;
  let bestScore = -Infinity;
  for (const m of moves) {
    const sim = simulateMove(game.board, side, m);
    const val = search(sim.board, sim.nextTurn, sim.continueAt, sim.continueAt ? depth : depth - 1)
      + (Math.random() * 0.05);
    if (val > bestScore) {
      bestScore = val;
      bestMove = m;
    }
  }
  return bestMove;
}
