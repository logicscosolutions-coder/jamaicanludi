import { findTauntPreset, TAUNT_COOLDOWN_MS } from "./taunts.ts";

export type DraftSide = "dark" | "light";
export type DraftDifficulty = "easy" | "standard" | "hard" | "champion";
export type DraftStatus = "lobby" | "playing" | "finished";
export type DraftSquareLayout = "traditional" | "legacy";

export interface DraftDifficultyMeta {
  id: DraftDifficulty;
  label: string;
  tagline: string;
  badge?: string;
}

export const DRAFT_DIFFICULTIES: readonly DraftDifficultyMeta[] = [
  { id: "easy", label: "Easy", tagline: "Verandah warm-up" },
  { id: "standard", label: "Standard", tagline: "Yard regular" },
  { id: "hard", label: "Hard", tagline: "Corner boss" },
  { id: "champion", label: "Champion", tagline: "Grand Master", badge: "EXTREME" },
];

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
  kind?: "move" | "capture" | "king" | "huff" | "win" | "taunt" | "draw" | "timeout";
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
  /** Optional 60-second turn timer; off (0) by default. */
  turnSeconds?: 0 | 60;
  /** Epoch ms when the active turn expires (only set when playing with turnSeconds = 60). */
  turnDeadline?: number | null;
  squareLayout?: DraftSquareLayout;
  board: DraftBoard;
  turn: DraftSide;
  mustContinueAt: DraftCoord | null;
  pendingHuff: DraftPendingHuff | null;
  winner: DraftSide | null;
  winReason: "captured_all" | "no_moves" | "forfeit" | null;
  /** "expired": nobody played for a week. It has no winner and is not a draw. */
  drawReason?: "agreement" | "threefold_repetition" | "three_kings_limit" | "king_only_limit" | "bare_kings" | "expired" | null;
  drawOfferBy?: DraftSide | null;
  positionCounts?: Record<string, number>;
  kingOnlyMoves?: number;
  kingChase?: { attacker: DraftSide; moves: number } | null;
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
  | { type: "set_timer"; turnSeconds: 0 | 60 }
  | { type: "tick" }
  | { type: "move"; from: DraftCoord; to: DraftCoord }
  | { type: "huff"; target?: DraftCoord }
  | { type: "offer_draw" }
  | { type: "accept_draw" }
  | { type: "decline_draw" }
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

export function isDarkSquare(r: number, c: number, layout: DraftSquareLayout = "traditional"): boolean {
  // Traditional Jamaican setup keeps the bottom-left light and Black's bottom-right playable.
  return (r + c) % 2 === (layout === "traditional" ? 0 : 1);
}

export function otherSide(side: DraftSide): DraftSide {
  return side === "dark" ? "light" : "dark";
}

export function createInitialDraftBoard(layout: DraftSquareLayout = "traditional"): DraftBoard {
  const board: DraftBoard = Array.from({ length: 8 }, () => Array<DraftPiece | null>(8).fill(null));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (!isDarkSquare(r, c, layout)) continue;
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
    // Jamaican Draughts: regular men capture diagonally forward AND backward!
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

function positionKey(game: DraftGame): string {
  const cells = game.board.map(row => row.map(piece => {
    if (!piece) return ".";
    return piece.side === "dark"
      ? (piece.king ? "D" : "d")
      : (piece.king ? "L" : "l");
  }).join("")).join("/");
  const continuation = game.mustContinueAt
    ? `${game.mustContinueAt.r},${game.mustContinueAt.c}`
    : "-";
  const huff = game.pendingHuff
    ? `${game.pendingHuff.bySide}:${game.pendingHuff.squares
      .map(sq => `${sq.r},${sq.c}`)
      .sort()
      .join(";")}`
    : "-";
  return `${cells}|${game.turn}|${continuation}|${huff}`;
}

function recordPosition(game: DraftGame): boolean {
  const counts = game.positionCounts ??= {};
  const key = positionKey(game);
  counts[key] = (counts[key] ?? 0) + 1;
  return counts[key] >= 3;
}

function kingChaseSide(board: DraftBoard): DraftSide | null {
  let dark = 0;
  let light = 0;
  let darkMen = 0;
  let lightMen = 0;
  for (const row of board) {
    for (const piece of row) {
      if (!piece) continue;
      if (piece.side === "dark") {
        dark++;
        if (!piece.king) darkMen++;
      } else {
        light++;
        if (!piece.king) lightMen++;
      }
    }
  }
  if (darkMen || lightMen) return null;
  if (dark >= 3 && light === 1) return "dark";
  if (light >= 3 && dark === 1) return "light";
  return null;
}

function isBareKingsDraw(board: DraftBoard): boolean {
  let darkKings = 0;
  let lightKings = 0;
  let men = 0;
  for (const row of board) {
    for (const piece of row) {
      if (!piece) continue;
      if (!piece.king) men++;
      else if (piece.side === "dark") darkKings++;
      else lightKings++;
    }
  }
  return men === 0 && darkKings === 1 && lightKings === 1;
}

function formatDraftSquare(coord: DraftCoord): string {
  const file = String.fromCharCode(65 + coord.c);
  const rank = 8 - coord.r;
  return `${file}${rank}`;
}

function freshDraftDeadline(game: DraftGame, now: number): number | null {
  return game.status === "playing" && game.turnSeconds === 60 ? now + 60_000 : null;
}

export function expireDraftTurnIfNeeded(game: DraftGame, now = Date.now()): boolean {
  if (game.status !== "playing" || game.turnSeconds !== 60 || !game.turnDeadline) return false;
  if (now < game.turnDeadline) return false;

  const timedOutSide = game.turn;
  const nextSide = otherSide(timedOutSide);
  const timedOutName = game.players.find(p => p.side === timedOutSide)?.name ?? (timedOutSide === "dark" ? "Dark" : "Light");
  const nextName = game.players.find(p => p.side === nextSide)?.name ?? (nextSide === "dark" ? "Dark" : "Light");

  game.mustContinueAt = null;
  game.pendingHuff = null;
  game.drawOfferBy = null;
  game.turn = nextSide;
  game.turnDeadline = freshDraftDeadline(game, now);
  game.revision++;
  game.updatedAt = now;
  appendEvent(
    game,
    makeEvent("timeout", now, `${timedOutName}'s 60-second turn ran out. Turn passes to ${nextName}.`, {
      kind: "timeout",
    }),
  );
  return true;
}

/** Close a game nobody played for a week. No winner, and not counted as a draw. */
export function expireDraftGame(game: DraftGame, now = Date.now()) {
  if (game.status !== "playing") return;
  finishDraw(game, "expired", "No one played for a week, so the game ended with no winner.", now);
}

function finishDraw(
  game: DraftGame,
  reason: NonNullable<DraftGame["drawReason"]>,
  text: string,
  now: number,
) {
  game.status = "finished";
  game.winner = null;
  game.winReason = null;
  game.drawReason = reason;
  game.drawOfferBy = null;
  game.turnDeadline = null;
  game.revision++;
  game.updatedAt = now;
  appendEvent(game, makeEvent("draw", now, text, { kind: "draw" }));
}

export function createDraftGame(
  code: string,
  hostName: string,
  hostGuestId: string,
  options?: { huffRule?: boolean; turnSeconds?: 0 | 60; solo?: boolean; cpuDifficulty?: DraftDifficulty; now?: number },
): DraftGame {
  const now = options?.now ?? Date.now();
  const hostId = "draft-dark";
  const players: DraftPlayer[] = [{ id: hostId, name: hostName.trim() || "Player 1", side: "dark" }];
  const members: Record<string, string> = { [hostId]: hostGuestId };
  const turnSeconds: 0 | 60 = options?.turnSeconds === 60 ? 60 : 0;

  if (options?.solo) {
    players.push({
      id: "draft-light",
      name: "Computer",
      side: "light",
      isCpu: true,
      cpuDifficulty: options.cpuDifficulty ?? "standard",
    });
    members["draft-light"] = "draft-light";
  }

  const game: DraftGame = {
    code,
    revision: 1,
    status: options?.solo ? "playing" : "lobby",
    hostId,
    huffRule: options?.huffRule ?? true,
    turnSeconds,
    turnDeadline: options?.solo && turnSeconds === 60 ? now + 60_000 : null,
    squareLayout: "traditional",
    board: createInitialDraftBoard(),
    turn: "dark",
    mustContinueAt: null,
    pendingHuff: null,
    winner: null,
    winReason: null,
    drawReason: null,
    drawOfferBy: null,
    positionCounts: {},
    kingOnlyMoves: 0,
    kingChase: null,
    players,
    members,
    tauntCooldowns: {},
    events: [
      makeEvent("ev", now, options?.solo
        ? "Jamaican Draughts started. Dark moves first."
        : `${players[0].name} opened a Jamaican Draughts table.`),
    ],
    captures: { dark: 0, light: 0 },
    lastMove: null,
    updatedAt: now,
  };
  if (game.status === "playing") recordPosition(game);
  return game;
}

export function joinDraftGame(game: DraftGame, name: string, guestId: string, now = Date.now()): DraftPlayer {
  const existing = game.players.find(p => game.members[p.id] === guestId);
  if (existing) return existing;
  if (game.status !== "lobby") throw new DraftError("This Draughts game has already started.", 409);
  if (game.players.length >= 2) throw new DraftError("This Draughts table already has two players.", 409);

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
    game.turnDeadline = null;
    const winnerName = game.players.find(p => p.side === "light")?.name ?? "Light";
    appendEvent(game, makeEvent("win", now, `${winnerName} captured every piece and won!`, { kind: "win" }));
    return;
  }
  if (counts.light === 0) {
    game.status = "finished";
    game.winner = "dark";
    game.winReason = "captured_all";
    game.turnDeadline = null;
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
    game.turnDeadline = null;
    const winnerName = game.players.find(p => p.side === victor)?.name ?? victor;
    appendEvent(game, makeEvent("win", now, `${winnerName} locked the board and won!`, { kind: "win" }));
    return;
  }

  if ((game.kingChase?.moves ?? 0) >= 13) {
    finishDraw(game, "three_kings_limit", "Draw: the lone king survived 13 moves against three or more kings.", now);
    return;
  }
  if ((game.kingOnlyMoves ?? 0) >= 15) {
    finishDraw(game, "king_only_limit", "Draw: 15 consecutive moves were made by kings without a capture.", now);
    return;
  }
  if (isBareKingsDraw(game.board)) {
    finishDraw(game, "bare_kings", "Draw: one king remains on each side.", now);
    return;
  }
  if ((game.positionCounts?.[positionKey(game)] ?? 0) >= 3) {
    finishDraw(game, "threefold_repetition", "Draw: the same position occurred three times with the same player to move.", now);
  }
}

export function applyDraftAction(game: DraftGame, guestId: string, action: DraftAction, now = Date.now()): DraftGame {
  const actor = game.players.find(p => game.members[p.id] === guestId || (p.isCpu === true && p.id === guestId));
  if (!actor) throw new DraftError("Join this Draft table first.", 403);

  if (action.type === "offer_draw") {
    if (game.status !== "playing") throw new DraftError("A draw can only be offered during a game.", 409);
    if (actor.side !== game.turn) throw new DraftError("Wait for your turn to offer a draw.", 409);
    if (game.players.length !== 2 || game.players.some(p => p.isCpu)) {
      throw new DraftError("Draw offers are available in two-player tables.", 409);
    }
    if (game.drawOfferBy) throw new DraftError("A draw offer is already waiting for a response.", 409);
    game.drawOfferBy = actor.side;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("draw-offer", now, `${actor.name} offered a draw.`, { kind: "draw", actorId: actor.id }));
    return game;
  }

  if (action.type === "accept_draw") {
    if (game.status !== "playing") throw new DraftError("The game is not in progress.", 409);
    if (!game.drawOfferBy || game.drawOfferBy === actor.side) throw new DraftError("There is no opponent draw offer to accept.", 409);
    finishDraw(game, "agreement", "Draw agreed by both players.", now);
    return game;
  }

  if (action.type === "decline_draw") {
    if (game.status !== "playing") throw new DraftError("The game is not in progress.", 409);
    if (!game.drawOfferBy || game.drawOfferBy === actor.side) throw new DraftError("There is no opponent draw offer to decline.", 409);
    game.drawOfferBy = null;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("draw-declined", now, `${actor.name} declined the draw offer.`, { kind: "draw", actorId: actor.id }));
    return game;
  }

  if (action.type === "set_huff") {
    if (game.status !== "lobby") throw new DraftError("Rules can only change before the game starts.", 409);
    if (actor.id !== game.hostId) throw new DraftError("Only the host can change table rules.", 403);
    game.huffRule = Boolean(action.huffRule);
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("rule", now, game.huffRule
      ? "Mandatory capture enabled: skipping an available capture lets the opponent remove one eligible piece."
      : "Strict mandatory capture enabled: non-capturing moves are blocked when a capture is available."));
    return game;
  }

  if (action.type === "set_timer") {
    if (game.status !== "lobby") throw new DraftError("Turn timer can only change before the game starts.", 409);
    if (actor.id !== game.hostId) throw new DraftError("Only the host can change table rules.", 403);
    const secs: 0 | 60 = action.turnSeconds === 60 ? 60 : 0;
    game.turnSeconds = secs;
    game.turnDeadline = null;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("rule", now, secs === 60
      ? "60-second turn timer enabled."
      : "Turn timer turned off (no time limit)."));
    return game;
  }

  if (action.type === "tick") {
    expireDraftTurnIfNeeded(game, now);
    return game;
  }

  if (action.type === "start") {
    if (game.status !== "lobby") throw new DraftError("Game has already started.", 409);
    if (actor.id !== game.hostId) throw new DraftError("Only the host can start the game.", 403);
    if (game.players.length < 2) throw new DraftError("Need two players to start Jamaican Draughts.", 409);
    game.status = "playing";
    game.squareLayout ??= "legacy";
    game.board = createInitialDraftBoard(game.squareLayout);
    game.turn = "dark";
    game.mustContinueAt = null;
    game.pendingHuff = null;
    game.winner = null;
    game.winReason = null;
    game.drawReason = null;
    game.drawOfferBy = null;
    game.captures = { dark: 0, light: 0 };
    game.lastMove = null;
    game.positionCounts = {};
    game.kingOnlyMoves = 0;
    game.kingChase = null;
    game.turnDeadline = freshDraftDeadline(game, now);
    recordPosition(game);
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("start", now, "Jamaican Draughts: game on! Dark moves first."));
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
    if (expireDraftTurnIfNeeded(game, now)) return game;
    if (actor.side !== game.turn) throw new DraftError("You can only remove a missed-capture piece on your turn.", 409);
    if (!game.pendingHuff || game.pendingHuff.bySide !== actor.side || game.pendingHuff.squares.length === 0) {
      throw new DraftError("There is no missed-capture piece to remove.", 409);
    }
    const target = action.target
      ? game.pendingHuff.squares.find(sq => sq.r === action.target!.r && sq.c === action.target!.c)
      : game.pendingHuff.squares[0];
    if (!target) throw new DraftError("Choose a piece that could have captured.", 400);
    if (game.drawOfferBy && game.drawOfferBy !== actor.side) {
      game.drawOfferBy = null;
      appendEvent(game, makeEvent("draw-declined", now, `${actor.name} declined the draw offer by removing a missed-capture piece.`, { kind: "draw", actorId: actor.id }));
    }
    const piece = game.board[target.r]?.[target.c];
    if (piece && piece.side === otherSide(actor.side)) {
      game.board[target.r][target.c] = null;
      game.captures[actor.side]++;
    }
    game.pendingHuff = null;
    game.revision++;
    game.updatedAt = now;
    appendEvent(game, makeEvent("huff", now, `${actor.name} removed a piece that could have captured!`, { kind: "huff", actorId: actor.id }));
    checkGameEnd(game, now);
    return game;
  }

  if (action.type === "move") {
    if (game.status !== "playing") throw new DraftError("Game is not in progress.", 409);
    if (expireDraftTurnIfNeeded(game, now)) return game;
    if (actor.side !== game.turn) throw new DraftError("Wait for your turn.", 409);
    return executeDraftMove(game, actor, action.from, action.to, now);
  }

  if (action.type === "rematch") {
    if (game.status !== "finished") throw new DraftError("Finish the current game before a rematch.", 409);
    // Swap dark/light sides on rematch so both players get to move first!
    for (const p of game.players) {
      p.side = otherSide(p.side);
    }
    game.squareLayout = "traditional";
    game.board = createInitialDraftBoard();
    game.turn = "dark";
    game.mustContinueAt = null;
    game.pendingHuff = null;
    game.winner = null;
    game.winReason = null;
    game.drawReason = null;
    game.drawOfferBy = null;
    game.captures = { dark: 0, light: 0 };
    game.lastMove = null;
    game.positionCounts = {};
    game.kingOnlyMoves = 0;
    game.kingChase = null;
    game.status = "playing";
    game.turnDeadline = freshDraftDeadline(game, now);
    recordPosition(game);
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
      game.drawOfferBy = null;
      game.turnDeadline = null;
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
  if (game.drawOfferBy && game.drawOfferBy !== actor.side) {
    game.drawOfferBy = null;
    appendEvent(game, makeEvent("draw-declined", now, `${actor.name} declined the draw offer by moving.`, { kind: "draw", actorId: actor.id }));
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
  const movedPieceWasKing = piece.king;
  const chaseBefore = kingChaseSide(game.board);
  game.board[chosen.from.r][chosen.from.c] = null;
  game.board[chosen.to.r][chosen.to.c] = piece;
  game.lastMove = chosen;

  const fromSq = formatDraftSquare(chosen.from);
  const toSq = formatDraftSquare(chosen.to);

  if (chosen.captured) {
    game.board[chosen.captured.r][chosen.captured.c] = null;
    game.captures[actor.side]++;
    appendEvent(
      game,
      makeEvent("cap", now, `${actor.name} captured (${fromSq} → ${toSq})!`, { kind: "capture", actorId: actor.id }),
    );

    // Check for mandatory multi-jump continuation BEFORE crowning (Jamaican Draughts rule:
    // passing through the back row mid-capture does NOT crown the piece).
    const nextJumps = capturesFromSquare(game.board, chosen.to.r, chosen.to.c);
    if (nextJumps.length > 0) {
      game.mustContinueAt = { r: chosen.to.r, c: chosen.to.c };
      game.revision++;
      game.updatedAt = now;
      return game;
    }
  } else {
    appendEvent(
      game,
      makeEvent(
        "move",
        now,
        `${actor.name} moved${movedPieceWasKing ? " a Flying King" : ""} ${fromSq} → ${toSq}.`,
        { kind: "move", actorId: actor.id },
      ),
    );
  }

  // Turn ends — check promotion ONLY when finishing on the opponent's back row.
  const backRow = actor.side === "dark" ? 0 : 7;
  if (!piece.king && chosen.to.r === backRow) {
    piece.king = true;
    appendEvent(game, makeEvent("king", now, `${actor.name} crowned a Flying King at ${toSq}!`, { kind: "king", actorId: actor.id }));
  }

  game.mustContinueAt = null;
  game.turn = otherSide(actor.side);
  game.turnDeadline = freshDraftDeadline(game, now);
  game.kingOnlyMoves = movedPieceWasKing && !chosen.captured
    ? (game.kingOnlyMoves ?? 0) + 1
    : 0;
  const chaseAfter = kingChaseSide(game.board);
  if (!chaseAfter) {
    game.kingChase = null;
  } else if (chosen.captured || !chaseBefore || chaseBefore !== chaseAfter) {
    game.kingChase = { attacker: chaseAfter, moves: 0 };
  } else {
    const previousMoves = game.kingChase?.attacker === chaseAfter ? game.kingChase.moves : 0;
    game.kingChase = {
      attacker: chaseAfter,
      moves: previousMoves + (actor.side === chaseAfter ? 1 : 0),
    };
  }
  if (missedCaptureSquares.length > 0) {
    game.pendingHuff = { bySide: game.turn, squares: missedCaptureSquares };
  }
  game.revision++;
  game.updatedAt = now;
  recordPosition(game);
  checkGameEnd(game, now);
  return game;
}

function evaluateBoard(board: DraftBoard, perspective: DraftSide, rich: boolean): number {
  let score = 0;
  let myCount = 0;
  let oppCount = 0;
  let oppMen = 0;
  let myMen = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.side === perspective) {
        myCount++;
        if (!p.king) myMen++;
      } else {
        oppCount++;
        if (!p.king) oppMen++;
      }
    }
  }
  if (oppCount === 0) return 50000;
  if (myCount === 0) return -50000;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const isMine = p.side === perspective;
      const sign = isMine ? 1 : -1;
      let val = p.king ? 380 : 100;

      if (!p.king) {
        // Advancement toward opponent's back row
        const rank = p.side === "dark" ? (7 - r) : r;
        val += rank * (rich ? 6.5 : 4);
        // Back-row bridge defense while enemy still has men
        const homeRow = p.side === "dark" ? 7 : 0;
        if (rich && r === homeRow && (isMine ? oppMen > 0 : myMen > 0)) {
          val += (c === 1 || c === 3 || c === 5) ? 20 : 12;
        }
      } else if (rich) {
        // Flying Kings dominate the long main diagonal (r + c === 7) and center
        if (r + c === 7) val += 22;
        if (r >= 2 && r <= 5 && c >= 2 && c <= 5) val += 14;
      }

      // Center control
      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) val += rich ? 14 : 8;
      else if (r >= 1 && r <= 6 && c >= 1 && c <= 6) val += rich ? 6 : 0;

      // Edge protection for men (cannot be jumped from off-board)
      if (rich && !p.king && (c === 0 || c === 7)) val += 6;

      score += sign * val;
    }
  }

  // Endgame advantage: trade down cleanly when ahead
  if (rich && myCount + oppCount <= 10) {
    score += (myCount - oppCount) * 18;
  }

  return score;
}

function simulateMove(
  board: DraftBoard,
  turn: DraftSide,
  move: DraftMove,
): { board: DraftBoard; nextTurn: DraftSide; continueAt: DraftCoord | null; promoted: boolean } {
  const next = cloneBoard(board);
  const piece = next[move.from.r][move.from.c]!;
  next[move.from.r][move.from.c] = null;
  next[move.to.r][move.to.c] = piece;
  if (move.captured) {
    next[move.captured.r][move.captured.c] = null;
    if (capturesFromSquare(next, move.to.r, move.to.c).length > 0) {
      return { board: next, nextTurn: turn, continueAt: move.to, promoted: false };
    }
  }
  const backRow = turn === "dark" ? 0 : 7;
  let promoted = false;
  if (!piece.king && move.to.r === backRow) {
    piece.king = true;
    promoted = true;
  }
  return { board: next, nextTurn: otherSide(turn), continueAt: null, promoted };
}

function orderMoves(board: DraftBoard, turn: DraftSide, moves: DraftMove[]): DraftMove[] {
  if (moves.length <= 1) return moves;
  const backRow = turn === "dark" ? 0 : 7;
  return [...moves].sort((a, b) => {
    const scoreOf = (m: DraftMove) => {
      let s = 0;
      if (m.captured) {
        const victim = board[m.captured.r][m.captured.c];
        s += victim?.king ? 40 : 20;
      }
      if (m.to.r === backRow && !board[m.from.r][m.from.c]?.king) s += 15;
      if (m.to.r >= 2 && m.to.r <= 5 && m.to.c >= 2 && m.to.c <= 5) s += 4;
      return s;
    };
    return scoreOf(b) - scoreOf(a);
  });
}

export function chooseDraftCpuMove(game: DraftGame, difficulty: DraftDifficulty = "standard"): DraftMove | null {
  // CPU always takes captures when available (never intentionally triggers a huff).
  const forcedCaps = game.mustContinueAt
    ? capturesFromSquare(game.board, game.mustContinueAt.r, game.mustContinueAt.c)
    : allCapturesForSide(game.board, game.turn);
  const moves = forcedCaps.length > 0 ? forcedCaps : legalDraftMoves(game);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0]!;
  if (difficulty === "easy") {
    return moves[Math.floor(Math.random() * moves.length)]!;
  }

  const side = game.turn;
  const richEval = difficulty === "hard" || difficulty === "champion";
  const maxDepth = difficulty === "champion" ? 6 : difficulty === "hard" ? 4 : 2;
  const maxQuiesce = difficulty === "champion" ? 4 : difficulty === "hard" ? 2 : 0;
  const nodeLimit = difficulty === "champion" ? 18000 : difficulty === "hard" ? 6000 : 1200;
  let nodes = 0;

  const search = (
    board: DraftBoard,
    turn: DraftSide,
    continueAt: DraftCoord | null,
    depth: number,
    quiesce: number,
    alpha: number,
    beta: number,
  ): number => {
    nodes++;
    const caps = continueAt ? capturesFromSquare(board, continueAt.r, continueAt.c) : allCapturesForSide(board, turn);
    const hasCaps = caps.length > 0;
    const avail = hasCaps ? caps : allQuietMovesForSide(board, turn);
    if (avail.length === 0) {
      // Prefer faster wins and slower losses
      return turn === side ? (-40000 - depth * 100) : (40000 + depth * 100);
    }
    if (nodes >= nodeLimit) return evaluateBoard(board, side, richEval);
    if (depth <= 0) {
      if (hasCaps && quiesce > 0) {
        // Quiescence extension: finish tactical capture sequences so Champion never blunders into a double jump
      } else {
        return evaluateBoard(board, side, richEval);
      }
    }

    const ordered = richEval ? orderMoves(board, turn, avail) : avail;
    const maximizing = turn === side;
    if (maximizing) {
      let best = -Infinity;
      for (const m of ordered) {
        const sim = simulateMove(board, turn, m);
        const nextDepth = sim.continueAt ? depth : Math.max(0, depth - 1);
        const nextQuiesce = depth <= 0 ? quiesce - 1 : quiesce;
        const val = search(sim.board, sim.nextTurn, sim.continueAt, nextDepth, nextQuiesce, alpha, beta);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of ordered) {
        const sim = simulateMove(board, turn, m);
        const nextDepth = sim.continueAt ? depth : Math.max(0, depth - 1);
        const nextQuiesce = depth <= 0 ? quiesce - 1 : quiesce;
        const val = search(sim.board, sim.nextTurn, sim.continueAt, nextDepth, nextQuiesce, alpha, beta);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  };

  const orderedRoot = orderMoves(game.board, side, moves);
  const jitter = difficulty === "champion" ? 0 : difficulty === "hard" ? 2 : 10;
  let bestMove = orderedRoot[0]!;
  let bestScore = -Infinity;
  let alpha = -Infinity;
  for (const m of orderedRoot) {
    const sim = simulateMove(game.board, side, m);
    const val = search(sim.board, sim.nextTurn, sim.continueAt, sim.continueAt ? maxDepth : maxDepth - 1, maxQuiesce, alpha, Infinity)
      + (jitter > 0 ? Math.random() * jitter : 0);
    if (val > bestScore) {
      bestScore = val;
      bestMove = m;
    }
    if (bestScore > alpha) alpha = bestScore;
  }
  return bestMove;
}
