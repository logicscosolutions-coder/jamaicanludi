import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDraftAction,
  capturesFromSquare,
  chooseDraftCpuMove,
  countPieces,
  createDraftGame,
  createInitialDraftBoard,
  executeDraftMove,
  isDarkSquare,
  joinDraftGame,
  legalDraftMoves,
  type DraftBoard,
} from "../src/draft.ts";

function emptyBoard(): DraftBoard {
  return Array.from({ length: 8 }, () => Array(8).fill(null));
}

test("Traditional Jamaican board uses black squares with Black's bottom-right playable corner", () => {
  const board = createInitialDraftBoard();
  const counts = countPieces(board);
  assert.deepEqual(counts, { dark: 12, light: 12 });

  const game = createDraftGame("DRFT01", "Host", "g1", { solo: true });
  assert.equal(game.squareLayout, "traditional");
  assert.equal(game.turn, "dark");
  assert.equal(isDarkSquare(7, 0), false); // bottom-left is a light square
  assert.equal(isDarkSquare(7, 7), true); // Black's bottom-right is playable
  assert.equal(board[7]?.[0], null);
  assert.equal(board[7]?.[7]?.side, "dark");
  assert.equal(board[0]?.[0]?.side, "light");
  assert.equal(board[0]?.[1], null);
  const moves = legalDraftMoves(game);
  assert.equal(moves.length, 7); // 7 opening moves for Dark on row 5
  assert.ok(moves.every(m => m.from.r === 5 && m.to.r === 4));
});

test("new Draughts games enable Huff by default and allow strict mandatory captures", () => {
  assert.equal(createDraftGame("DRFT16", "Host", "g1").huffRule, true);
  assert.equal(createDraftGame("DRFT17", "Host", "g1", { huffRule: false }).huffRule, false);
});

test("saved pre-orientation rooms keep their square colors until rematch", () => {
  const game = createDraftGame("DRFT15", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  delete game.squareLayout; // Pre-update persisted snapshots have no layout marker.
  game.board = createInitialDraftBoard("legacy");
  applyDraftAction(game, "g1", { type: "start" }, 100);
  assert.equal(game.squareLayout, "legacy");
  assert.equal(game.board[7]?.[0]?.side, "dark");
  assert.equal(game.board[7]?.[7], null);

  game.status = "finished";
  game.winner = "dark";
  game.winReason = "captured_all";
  applyDraftAction(game, "g2", { type: "rematch" }, 200);
  assert.equal(game.squareLayout, "traditional");
  assert.equal(game.board[7]?.[0], null);
  assert.equal(game.board[7]?.[7]?.side, "dark");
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

test("a flying king must continue capturing a second piece on the same diagonal", () => {
  const game = createDraftGame("DRFT18", "Host", "g1", { huffRule: true });
  joinDraftGame(game, "Guest", "g2", 500);
  applyDraftAction(game, "g1", { type: "start" }, 600);

  game.board = emptyBoard();
  game.board[6][1] = { side: "dark", king: true };
  game.board[4][3] = { side: "light", king: false };
  game.board[2][5] = { side: "light", king: false };

  applyDraftAction(game, "g1", { type: "move", from: { r: 6, c: 1 }, to: { r: 3, c: 4 } }, 1000);
  assert.deepEqual(game.mustContinueAt, { r: 3, c: 4 });
  assert.equal(game.turn, "dark");
  const continuations = legalDraftMoves(game);
  assert.equal(continuations.length, 2);
  assert.ok(continuations.every(move => move.captured?.r === 2 && move.captured?.c === 5));

  applyDraftAction(game, "g1", { type: "move", from: { r: 3, c: 4 }, to: { r: 1, c: 6 } }, 1500);
  assert.equal(game.mustContinueAt, null);
  assert.equal(game.turn, "light");
  assert.equal(game.captures.dark, 2);
  assert.equal(game.board[2][5], null);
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

test("the missed-capture penalty can remove a flying king that skipped its diagonal capture", () => {
  const game = createDraftGame("DRFT19", "Host", "g1", { huffRule: true });
  joinDraftGame(game, "Guest", "g2", 500);
  applyDraftAction(game, "g1", { type: "start" }, 600);

  game.board = emptyBoard();
  game.board[6][1] = { side: "dark", king: true };
  game.board[4][3] = { side: "light", king: false };
  game.board[2][5] = { side: "light", king: false };
  game.board[5][6] = { side: "dark", king: false };

  applyDraftAction(game, "g1", { type: "move", from: { r: 5, c: 6 }, to: { r: 4, c: 5 } }, 1000);
  assert.deepEqual(game.pendingHuff?.squares, [{ r: 6, c: 1 }]);
  applyDraftAction(game, "g2", { type: "huff", target: { r: 6, c: 1 } }, 1500);
  assert.equal(game.board[6][1], null);
});

test("opponent can choose only among pieces that had a missed capture", () => {
  const game = createDraftGame("DRFT20", "Host", "g1", { huffRule: true });
  joinDraftGame(game, "Guest", "g2", 500);
  applyDraftAction(game, "g1", { type: "start" }, 600);

  game.board = emptyBoard();
  game.board[5][2] = { side: "dark", king: false };
  game.board[4][3] = { side: "light", king: false };
  game.board[5][6] = { side: "dark", king: false };
  game.board[4][5] = { side: "light", king: false };
  game.board[5][0] = { side: "dark", king: false }; // quiet mover, not a capturer

  applyDraftAction(game, "g1", { type: "move", from: { r: 5, c: 0 }, to: { r: 4, c: 1 } }, 1000);
  assert.deepEqual(game.pendingHuff?.squares, [{ r: 5, c: 2 }, { r: 5, c: 6 }]);
  assert.throws(() => applyDraftAction(game, "g2", { type: "huff", target: { r: 4, c: 1 } }, 1200));

  applyDraftAction(game, "g2", { type: "huff", target: { r: 5, c: 6 } }, 1500);
  assert.equal(game.board[5][6], null);
  assert.ok(game.board[5][2]);
  assert.ok(game.board[4][1]);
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

test("threefold repetition draws only when the same side faces the same position three times", () => {
  const game = createDraftGame("DRFT09", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  applyDraftAction(game, "g1", { type: "start" }, 100);
  game.board = emptyBoard();
  game.board[7][0] = { side: "dark", king: true };
  game.board[7][2] = { side: "dark", king: false };
  game.board[0][1] = { side: "light", king: true };
  game.board[0][5] = { side: "light", king: false };
  game.turn = "dark";
  game.positionCounts = {};

  const cycle = [
    { guest: "g1", from: { r: 7, c: 0 }, to: { r: 6, c: 1 } },
    { guest: "g2", from: { r: 0, c: 1 }, to: { r: 1, c: 0 } },
    { guest: "g1", from: { r: 6, c: 1 }, to: { r: 7, c: 0 } },
    { guest: "g2", from: { r: 1, c: 0 }, to: { r: 0, c: 1 } },
  ] as const;

  for (let repetition = 0; repetition < 3 && game.status === "playing"; repetition++) {
    for (const step of cycle) {
      applyDraftAction(game, step.guest, { type: "move", from: step.from, to: step.to }, 200 + repetition);
      if (game.status !== "playing") break;
    }
  }
  assert.equal(game.status, "finished");
  assert.equal(game.winner, null);
  assert.equal(game.drawReason, "threefold_repetition");
});

test("three or more kings must capture a lone king within 13 of their own moves", () => {
  const game = createDraftGame("DRFT10", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  applyDraftAction(game, "g1", { type: "start" }, 100);
  game.board = emptyBoard();
  game.board[7][0] = { side: "dark", king: true };
  game.board[7][2] = { side: "dark", king: true };
  game.board[7][4] = { side: "dark", king: true };
  game.board[0][1] = { side: "light", king: true };
  game.turn = "dark";
  game.kingChase = null;
  game.kingOnlyMoves = 0;
  game.positionCounts = {};

  const dark = game.players.find(p => p.side === "dark")!;
  const chaseCycle = [
    { from: { r: 7, c: 0 }, to: { r: 6, c: 1 } },
    { from: { r: 6, c: 1 }, to: { r: 7, c: 0 } },
  ] as const;
  for (let ply = 0; ply < 13 && game.status === "playing"; ply++) {
    game.turn = "dark";
    const step = chaseCycle[ply % chaseCycle.length]!;
    const move = legalDraftMoves(game).find(candidate => !candidate.captured);
    assert.ok(move, `expected a quiet move on ply ${ply + 1}`);
    executeDraftMove(game, dark, step.from, step.to, 200 + ply);
    // Keep this test focused on the special material limit, not the separate repetition rule.
    if (game.status === "playing") game.positionCounts = {};
  }

  assert.equal(game.status, "finished");
  assert.equal(game.winner, null);
  assert.equal(game.drawReason, "three_kings_limit");
  assert.equal(game.kingChase?.moves, 13);
});

test("15 consecutive king-only moves draw", () => {
  const game = createDraftGame("DRFT11", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  applyDraftAction(game, "g1", { type: "start" }, 100);
  game.board = emptyBoard();
  game.board[7][0] = { side: "dark", king: true };
  game.board[7][2] = { side: "dark", king: false };
  game.board[0][1] = { side: "light", king: true };
  game.board[0][5] = { side: "light", king: false };
  game.turn = "dark";
  game.kingChase = null;
  game.kingOnlyMoves = 0;
  game.positionCounts = {};
  const cycle = [
    { from: { r: 7, c: 0 }, to: { r: 6, c: 1 } },
    { from: { r: 6, c: 1 }, to: { r: 7, c: 0 } },
  ] as const;
  const dark = game.players.find(p => p.side === "dark")!;

  for (let ply = 0; ply < 15; ply++) {
    const step = cycle[ply % cycle.length]!;
    game.turn = "dark";
    executeDraftMove(game, dark, step.from, step.to, 300 + ply);
    if (game.status === "playing") game.positionCounts = {};
  }

  assert.equal(game.status, "finished");
  assert.equal(game.drawReason, "king_only_limit");
});

test("a player with no legal moves loses instead of drawing", () => {
  const game = createDraftGame("DRFT14", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  applyDraftAction(game, "g1", { type: "start" }, 100);
  game.board = emptyBoard();
  for (const r of [0, 1]) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) game.board[r]![c] = { side: "dark", king: false };
    }
  }
  game.board[5][0] = { side: "light", king: false };
  game.turn = "light";
  applyDraftAction(game, "g2", { type: "move", from: { r: 5, c: 0 }, to: { r: 6, c: 1 } }, 200);
  assert.equal(game.status, "finished");
  assert.equal(game.winReason, "no_moves");
  assert.equal(game.winner, "light");
  assert.equal(game.drawReason, null);
});

test("bare kings draw and private players can agree to a draw", () => {
  const bare = createDraftGame("DRFT12", "Host", "g1", { solo: true });
  bare.board = emptyBoard();
  bare.board[7][0] = { side: "dark", king: true };
  bare.board[0][7] = { side: "light", king: true };
  bare.turn = "dark";
  const move = legalDraftMoves(bare)[0]!;
  applyDraftAction(bare, "g1", { type: "move", from: move.from, to: move.to }, 100);
  assert.equal(bare.drawReason, "bare_kings");
  assert.equal(bare.winner, null);

  const agreed = createDraftGame("DRFT13", "Host", "g1");
  joinDraftGame(agreed, "Guest", "g2");
  applyDraftAction(agreed, "g1", { type: "start" }, 100);
  applyDraftAction(agreed, "g1", { type: "offer_draw" }, 200);
  assert.equal(agreed.drawOfferBy, "dark");
  applyDraftAction(agreed, "g2", { type: "accept_draw" }, 300);
  assert.equal(agreed.status, "finished");
  assert.equal(agreed.drawReason, "agreement");
  assert.equal(agreed.winner, null);
});

test("ordinary moves are recorded in events and untimed games never skip turns", () => {
  const game = createDraftGame("DRFT14", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  applyDraftAction(game, "g1", { type: "start" }, 1_000);
  assert.equal(game.turnSeconds, 0);
  assert.equal(game.turnDeadline, null);

  // Even hours later, tick must NOT skip an untimed turn
  applyDraftAction(game, "g1", { type: "tick" }, 1_000 + 3_600_000);
  assert.equal(game.turn, "dark");

  // Make an ordinary non-capturing move and verify it is logged in events
  const move = legalDraftMoves(game)[0]!;
  applyDraftAction(game, "g1", { type: "move", from: move.from, to: move.to }, 2_000);
  assert.equal(game.turn, "light");
  const lastEvent = game.events[game.events.length - 1];
  assert.equal(lastEvent?.kind, "move");
  assert.match(lastEvent?.text ?? "", /Host moved [A-H][1-8] → [A-H][1-8]\./);
});

test("optional 60-second turn timer is off by default and expires cleanly after 60s", () => {
  const game = createDraftGame("DRFT15", "Host", "g1");
  joinDraftGame(game, "Guest", "g2");
  assert.equal(game.turnSeconds, 0);

  // Host enables optional 60s timer in lobby
  applyDraftAction(game, "g1", { type: "set_timer", turnSeconds: 60 }, 500);
  assert.equal(game.turnSeconds, 60);

  applyDraftAction(game, "g1", { type: "start" }, 10_000);
  assert.equal(game.turn, "dark");
  assert.equal(game.turnDeadline, 70_000);

  // Before 60s: tick does nothing
  applyDraftAction(game, "g1", { type: "tick" }, 69_999);
  assert.equal(game.turn, "dark");

  // At 60s: turn passes cleanly to Light with a fresh 60s deadline
  applyDraftAction(game, "g2", { type: "tick" }, 70_000);
  assert.equal(game.turn, "light");
  assert.equal(game.turnDeadline, 130_000);
  assert.equal(game.events[game.events.length - 1]?.kind, "timeout");
});

test("solo computer can apply missed-capture penalty without throwing membership error", () => {
  const game = createDraftGame("SOLO", "You", "solo-human", { solo: true, huffRule: true });
  game.board = emptyBoard();
  game.board[5][2] = { side: "dark", king: false };
  game.board[4][3] = { side: "light", king: false };
  game.board[5][6] = { side: "dark", king: false };
  game.turn = "dark";

  // Human skips the capture at (5,2) -> (3,4) and moves (5,6) -> (4,7) instead
  applyDraftAction(game, "solo-human", { type: "move", from: { r: 5, c: 6 }, to: { r: 4, c: 7 } }, 1_000);
  assert.equal(game.turn, "light");
  assert.ok(game.pendingHuff && game.pendingHuff.bySide === "light");
  assert.equal(game.pendingHuff.squares.length, 1);

  const cpu = game.players.find(p => p.side === "light")!;
  const target = game.pendingHuff.squares[0]!;
  applyDraftAction(game, cpu.id, { type: "huff", target }, 2_000);
  assert.equal(game.pendingHuff, null);
  assert.equal(game.board[target.r][target.c], null);
  assert.equal(game.captures.light, 1);
});
