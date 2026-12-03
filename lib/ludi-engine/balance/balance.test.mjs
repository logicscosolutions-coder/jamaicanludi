import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { DEFAULTS, runMatch, schedule, summarize, timingStats } from "./harness.mjs";
import { seededUint32 } from "./random.mjs";

test("seeded generator has stable reference values and distinct seeds", () => {
  const next = seededUint32("reference");
  assert.deepEqual(Array.from({ length: 5 }, next), [
    2708590845, 1145345398, 2392395161, 3436148888, 2932086625,
  ]);
  assert.notEqual(seededUint32("1")(), seededUint32("2")());
});

test("every seed gives every policy every seat in pairs and mixed matches", () => {
  const plan = schedule(["1", "2"]);
  assert.equal(plan.length, 18);
  for (const seed of ["1", "2"]) {
    for (const matchup of new Set(plan.map(m => m.matchup))) {
      const group = plan.filter(m => m.seed === seed && m.matchup === matchup);
      const levels = matchup.split("-");
      assert.equal(group.length, levels.length);
      for (const level of levels) {
        assert.deepEqual(group.map(m => m.lineup.indexOf(level)).sort(), levels.map((_, i) => i));
      }
    }
  }
  assert.equal(schedule(["1"], "pairs").length, 6);
  assert.equal(schedule(["1"], "mixed").length, 3);
  assert.throws(() => schedule(["1", "1"]), /distinct/);
  assert.throws(() => schedule([""]), /nonempty/);
  assert.throws(() => schedule(["1"], "bad"), /Suite/);
});

test("complete matches replay identically and worker RNG never escapes", async () => {
  const crypto = globalThis.crypto;
  const randomValues = crypto.getRandomValues;
  const randomUUID = crypto.randomUUID;
  const config = schedule(["replay"], "pairs")[0];
  const first = await runMatch(config);
  const again = await runMatch(config);
  for (const match of [first, again]) {
    assert.equal(match.outcome, "completed", match.reason);
    assert.equal(match.finishSeats.length, 2);
    assert.equal(new Set(match.finishSeats).size, 2);
    assert.ok(match.finalState.pieces[match.winnerSeat].every(p => p === 57));
    assert.equal(match.moves, Object.values(match.timings).flat().length);
    assert.equal(match.actions, match.moves + match.rolls);
    assert.ok(Object.values(match.timings).flat().every(ms => Number.isFinite(ms) && ms >= 0));
  }
  const deterministic = ({ elapsedMs, timings, ...match }) => match;
  assert.deepEqual(deterministic(first), deterministic(again));
  assert.equal(globalThis.crypto, crypto);
  assert.equal(crypto.getRandomValues, randomValues);
  assert.equal(crypto.randomUUID, randomUUID);
  const different = await runMatch({ ...config, seed: "another-seed" });
  assert.equal(different.outcome, "completed", different.reason);
  assert.notEqual(first.traceHash, different.traceHash);
});

test("action limits, board stalls and synchronous-worker timeouts are explicit non-wins", async () => {
  const config = schedule(["1"], "pairs")[0];
  const bounded = await runMatch(config, { maxActions: 1 });
  assert.equal(bounded.outcome, "stalled");
  assert.equal(bounded.reason, "action-limit");
  assert.equal(bounded.actions, 1);
  assert.equal(bounded.winner, null);
  // Find a first roll with no six; no legal birth means no board progress.
  let seed = 0;
  for (;; seed++) {
    const rng = seededUint32(`${seed}:dice:easy`);
    const a = rng() % 6 + 1;
    const b = rng() % 6 + 1;
    if (a !== 6 && b !== 6) break;
  }
  const stalled = await runMatch({ ...config, seed: String(seed) }, { maxNoProgress: 1 });
  assert.equal(stalled.outcome, "stalled");
  assert.equal(stalled.reason, "no-board-progress");
  assert.equal(stalled.actions, 1);
  const timeout = await runMatch(config, { timeoutMs: 1 });
  assert.equal(timeout.outcome, "stalled");
  assert.equal(timeout.reason, "wall-timeout");
  for (const key of Object.keys(DEFAULTS)) {
    for (const value of [0, -1, NaN, Infinity, 1.5]) {
      assert.throws(() => runMatch(config, { [key]: value }), /positive integer/);
    }
  }
  assert.throws(() => runMatch({ ...config, lineup: ["easy", "easy"] }), /distinct/);
});

test("summary excludes incomplete matches from win-rate and timing denominators", () => {
  const base = {
    matchup: "easy-standard", lineup: ["easy", "standard"],
    timings: { easy: [1, 3], standard: [5] }, outcome: "completed",
    winner: "easy", winnerSeat: 0,
  };
  const [summary] = summarize([
    base,
    { ...base, lineup: ["standard", "easy"], winner: "standard" },
    { ...base, outcome: "stalled", reason: "action-limit" },
    { ...base, outcome: "error", reason: "test error" },
  ]);
  assert.equal(summary.scheduled, 4);
  assert.equal(summary.completed, 2);
  assert.equal(summary.stalled, 1);
  assert.equal(summary.errors, 1);
  assert.equal(summary.levels.easy.winRate, 0.5);
  assert.equal(summary.levels.easy.moveTime.count, 4);
  assert.equal(summary.levels.easy.winsBySeat[0].wins, 1);
  const [empty] = summarize([{ ...base, outcome: "stalled" }]);
  assert.equal(empty.levels.easy.winRate, null);
  assert.equal(empty.levels.easy.moveTime.meanMs, null);
  assert.deepEqual(timingStats([5, 1, 3, 2, 4]), {
    count: 5, meanMs: 3, medianMs: 3, p95Ms: 5, maxMs: 5,
  });
});

test("CLI rejects malformed options and exits nonzero for stalled matches", () => {
  const cli = new URL("./cli.mjs", import.meta.url);
  const run = args => spawnSync(process.execPath, [
    "--experimental-transform-types", cli.pathname, ...args,
  ], { encoding: "utf8", timeout: 20000 });
  assert.equal(run(["--help"]).status, 0);
  assert.equal(run(["--seeds"]).status, 1);
  assert.equal(run(["--unknown", "1"]).status, 1);
  const result = run(["--suite", "pairs", "--max-actions", "1"]);
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.match(report.sourceHash, /^[a-f0-9]{64}$/);
  assert.equal(report.matches.length, 6);
  assert.ok(report.matches.every(m => m.outcome === "stalled"));
  assert.ok(report.summary.every(s => s.completed === 0 && s.stalled === 2));
});
