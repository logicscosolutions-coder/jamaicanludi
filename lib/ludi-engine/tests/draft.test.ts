import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDraftAction,
  capturesFromSquare,
  chooseDraftCpuMove,
  countPieces,
  createDraftGame,
  createInitialDraftBoard,
  joinDraftGame,
  legalDraftMoves,
  type DraftBoard,
} from "../src/draft.ts";

function emptyBoard(): DraftBoard {
  return Array.from({ length: 8 }, () => Array(8).fill(null));
}

test("initial board has 12 dark and 12 light pieces on dark squares and dark moves first", () => {
  const board = createInitialDraftBoard();
  const counts = countPieces(board);
  assert.deepEqual(counts, { dark: 12, light: 12 });

  const game = createDraftGame("DRFT01", "Host", "g1", { solo: true });
  assert.equal(game.turn, "dark");
  const moves = legalDraftMoves(game);
  assert.equal(moves.length, 7); // 7 opening moves for Dark on row 5
  assert.ok(moves.every(m => m.from.r === 5 && m.to.r === 4));
});

test("men capture both forward and backward, and captures are mandatory by default", () => {
  const game = createDraftGame("DRFT02", "Host", "g1", { solo: true, huffRule: false });
  game.board = emptyBoard();
  game.board[3][2] = { side: "dark", king: false };
  game.board[4][3] = { side: "light", king: false }; // behind dark!
  game.board[6][1] = { side: "dark", king: false }; // quiet move available elsewhere

  const moves = legalDraftMoves(game);
  // Mandatory capture: ONLY the backward capture from (3,2) -> (5,4) is legal
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0]?.from, { r: 3, c: 2 });
  assert.deepEqual(moves[0]?.to, { r: 5, c: 4 });
  assert.deepEqual(moves[0]?.captured, { r: 4, c: 3 });
});

test("opportune take allows choosing any legal capture path, not just the longest", () => {
  const game = createDraftGame("DRFT03", "Host", "g1", { solo: true, huffRule: false });
  game.board = emptyBoard();
  // Piece A can do a single jump; Piece B can do a double jump
  game.board[5][0] = { side: "dark", king: false };
  game.board[4][1] = { side: "light", king: false };

  game.board[5][4] = { side: "dark", king: false };
  game.board[4][5] = { side: "light", king: false };
  game.board[2][5] = { side: "light", king: false };

  const moves = legalDraftMoves(game);
  assert.equal(moves.length, 2);
  // Player can choose the single jump (5,0) -> (3,2)
  applyDraftAction(game, "g1", { type: "move", from: { r: 5, c: 0 }, to: { r: 3, c: 2 } }, 1000);
  assert.equal(game.turn, "light");
});

test("multi-jump continues in the same turn and passing through back row mid-jump does NOT crown", () => {
  const game = createDraftGame("DRFT04", "Host", "g1", { solo: true, huffRule: false });
  game.board = emptyBoard();
  game.board[2][1] = { side: "dark", king: false };
  game.board[1][2] = { side: "light", king: false };
  game.board[1][4] = { side: "light", king: false }; // second jump backward from (0,3) -> (2,5)!

  // Jump 1 lands on back row (0,3)
  applyDraftAction(game, "g1", { type: "move", from: { r: 2, c: 1 }, to: { r: 0, c: 3 } }, 1000);
  // Still dark's turn, must continue from (0,3), and NOT crowned!
  assert.equal(game.turn, "dark");
  assert.deepEqual(game.mustContinueAt, { r: 0, c: 3 });
  assert.equal(game.board[0][3]?.king, false);

  // Jump 2 backward from (0,3) -> (2,5)
  applyDraftAction(game, "g1", { type: "move", from: { r: 0, c: 3 }, to: { r: 2, c: 5 } }, 2000);
  assert.equal(game.board[2][5]?.king, false);
  assert.equal(game.status, "finished");
  assert.equal(game.winner, "dark");
});

test("ending a move on the back row crowns a Flying King that slides and captures across multiple squares", () => {
  const game = createDraftGame("DRFT05", "Host", "g1", { solo: true });
  game.board = emptyBoard();
  game.board[1][2] = { side: "dark", king: false };
  game.board[6][5] = { side: "light", king: false };

  // Crown dark man at (0,3)
  applyDraftAction(game, "g1", { type: "move", from: { r: 1, c: 2 }, to: { r: 0, c: 3 } }, 1000);
  assert.equal(game.board[0][3]?.king, true);

  // Put light at (3,6) and let dark flying king capture from (0,3) landing on (4,7)
  game.turn = "dark";
  game.board[3][6] = { side: "light", king: false };
  const kingCaps = capturesFromSquare(game.board, 0, 3);
  assert.equal(kingCaps.length, 1);
  assert.deepEqual(kingCaps[0]?.to, { r: 4, c: 7 });
  assert.deepEqual(kingCaps[0]?.captured, { r: 3, c: 6 });

  // Also verify flying king can choose multiple landing squares beyond captured piece
  game.board = emptyBoard();
  game.board[0][1] = { side: "dark", king: true };
  game.board[2][3] = { side: "light", king: false };
  const multiLand = capturesFromSquare(game.board, 0, 1);
  assert.equal(multiLand.length, 4); // (3,4), (4,5), (5,6), (6,7)
});

test("optional Huff rule allows skipping a jump and lets opponent huff the offending piece before moving", () => {
  const game = createDraftGame("DRFT06", "Host", "g1", { huffRule: true });
  joinDraftGame(game, "Guest", "g2", 500);
  applyDraftAction(game, "g1", { type: "start" }, 600);

  game.board = emptyBoard();
  game.board[5][2] = { side: "dark", king: false };
  game.board[4][3] = { side: "light", king: false }; // dark could jump (5,2) -> (3,4)
  game.board[5][6] = { side: "dark", king: false };

  // Dark skips the capture and moves (5,6) -> (4,7)
  applyDraftAction(game, "g1", { type: "move", from: { r: 5, c: 6 }, to: { r: 4, c: 7 } }, 1000);
  assert.equal(game.turn, "light");
  assert.ok(game.pendingHuff);
  assert.equal(game.pendingHuff?.bySide, "light");
  assert.deepEqual(game.pendingHuff?.squares, [{ r: 5, c: 2 }]);

  // Light calls Huff!
  applyDraftAction(game, "g2", { type: "huff", target: { r: 5, c: 2 } }, 1500);
  assert.equal(game.board[5][2], null);
  assert.equal(game.pendingHuff, null);
  assert.equal(game.turn, "light"); // Still light's turn after huffing!
});

test("CPU selects valid moves at all difficulty levels including Champion", () => {
  const game = createDraftGame("DRFT07", "Host", "g1", { solo: true });
  game.turn = "light";
  for (const diff of ["easy", "standard", "hard", "champion"] as const) {
    const move = chooseDraftCpuMove(game, diff);
    assert.ok(move !== null);
  }
});

test("Champion AI chooses a winning double-jump over a single capture", () => {
  const game = createDraftGame("DRFT08", "Host", "g1", { solo: true });
  game.board = emptyBoard();
  game.turn = "light";
  // Light piece at (1,2) can either jump left to (3,0) [1 capture] or right to (3,4) -> (5,6) [2 captures!]
  game.board[1][2] = { side: "light", king: false };
  game.board[2][1] = { side: "dark", king: false };
  game.board[2][3] = { side: "dark", king: false };
  game.board[4][5] = { side: "dark", king: false };

  const move = chooseDraftCpuMove(game, "champion");
  assert.ok(move !== null);
  assert.deepEqual(move?.to, { r: 3, c: 4 });
});
