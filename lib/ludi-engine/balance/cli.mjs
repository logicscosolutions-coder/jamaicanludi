import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DEFAULTS, runMatch, schedule, summarize } from "./harness.mjs";

const help = `Headless Ludi balance benchmark (Node 24)
pnpm --filter @workspace/ludi-engine balance --seeds 1,2,3 --suite all --output report.json
  --seeds           Distinct comma-separated seeds (default: 1)
  --suite           all | pairs | mixed (default: all)
  --max-actions     Per-match action bound (default: ${DEFAULTS.maxActions})
  --max-no-progress Consecutive actions without board/placing changes (default: ${DEFAULTS.maxNoProgress})
  --timeout-ms      Per-match wall timeout, including worker startup (default: ${DEFAULTS.timeoutMs})
  --output          Optional JSON report path, relative to current working directory
  --help            Show this help
Each seed runs both seats of every pair and all three rotations of the mixed table.
No target win rate is asserted; stalled/error matches cause exit code 1.`;

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) { console.log(help); return; }
  const options = {};
  const allowed = ["seeds", "suite", "max-actions", "max-no-progress", "timeout-ms", "output"];
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i].replace(/^--/, "");
    if (!args[i].startsWith("--") || !allowed.includes(name) || !args[i + 1] ||
      args[i + 1].startsWith("--") || name in options) throw new Error(`Invalid argument: ${args[i]}\n${help}`);
    options[name] = args[i + 1];
  }
  const seeds = (options.seeds ?? "1").split(",");
  const suite = options.suite ?? "all";
  const limits = { ...DEFAULTS };
  for (const [flag, key] of [["max-actions", "maxActions"], ["max-no-progress", "maxNoProgress"], ["timeout-ms", "timeoutMs"]]) {
    if (flag in options) limits[key] = Number(options[flag]);
  }
  const plan = schedule(seeds, suite);
  const matches = [];
  for (const config of plan) {
    console.error(`seed=${config.seed} ${config.lineup.join(" / ")} ...`);
    const match = await runMatch(config, limits);
    matches.push(match);
    console.error(`  ${match.outcome}: ${match.reason ?? `${match.winner} won; ${match.actions} actions`}`);
  }
  let revision = "unknown";
  try { revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch { /* source may be an archive */ }
  const report = {
    formatVersion: 1, engine: "lib/ludi-engine/src/index.ts", revision,
    sourceHash: await sourceHash(),
    node: process.version, generatedAt: new Date().toISOString(),
    rng: "FNV1a/Mulberry32-v1; per-difficulty dice/choice streams; isolated worker Crypto overrides",
    options: { seeds, suite, ...limits },
    notes: [
      "Win rates use completed matches only; failures are reported separately and exit nonzero.",
      "Each policy occupies every seat for each seed. Complete matches include remaining podium places.",
      "Same seed/lineup/limits/source reproduce actions and traceHash, not wall-clock timings.",
      "Timings measure chooseCpuMove only (including legal-move search), excluding CPU pacing and move application.",
      "Small samples are descriptive, not proof of difficulty ordering or a promised win rate.",
      "Synthetic human seats are driven by production selectors; no production CPU scheduling or client behavior is measured.",
    ],
    summary: summarize(matches), matches,
  };
  for (const group of report.summary) {
    console.error(`\n${group.matchup}: ${group.completed}/${group.scheduled} completed; ${group.stalled} stalled; ${group.errors} errors`);
    for (const [level, row] of Object.entries(group.levels)) {
      console.error(`  ${level}: ${row.wins} wins (${row.winRate === null ? "n/a" : `${(row.winRate * 100).toFixed(1)}%`}); decision mean/p95/max ms: ${[row.moveTime.meanMs, row.moveTime.p95Ms, row.moveTime.maxMs].map(v => v?.toFixed(2) ?? "n/a").join("/")}`);
    }
  }
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (options.output) {
    await mkdir(dirname(options.output), { recursive: true });
    await writeFile(options.output, json);
    console.error(`JSON report: ${options.output}`);
  } else console.log(json);
  if (matches.some(m => m.outcome !== "completed")) process.exitCode = 1;
}

// A Git revision alone is insufficient when benchmarking uncommitted edits.
// Include the engine and test runner contents, excluding docs and test results.
async function sourceHash() {
  const hash = createHash("sha256");
  for (const [directory, extension] of [["../src/", ".ts"], ["./", ".mjs"]]) {
    const base = new URL(directory, import.meta.url);
    for (const name of (await readdir(base)).filter(name => name.endsWith(extension)).sort()) {
      hash.update(`${directory}${name}\0`);
      hash.update(await readFile(new URL(name, base)));
    }
  }
  return hash.digest("hex");
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
