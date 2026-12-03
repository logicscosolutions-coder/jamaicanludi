import { Worker } from "node:worker_threads";

export const LEVELS = ["easy", "standard", "hard"];
export const DEFAULTS = { maxActions: 20000, maxNoProgress: 2000, timeoutMs: 180000 };

export function schedule(seeds, suite = "all") {
  if (!["all", "pairs", "mixed"].includes(suite)) throw new Error("Suite must be all, pairs, or mixed");
  if (!seeds.length || new Set(seeds).size !== seeds.length || seeds.some(s => !String(s).length)) {
    throw new Error("Provide distinct, nonempty seeds");
  }
  const groups = suite === "mixed" ? [] : [
    ["easy", "standard"], ["easy", "hard"], ["standard", "hard"],
  ];
  if (suite !== "pairs") groups.push(LEVELS);
  return seeds.flatMap(seed => groups.flatMap(group => group.map((_, rotation) => ({
    seed: String(seed), matchup: group.join("-"), rotation,
    lineup: group.map((_, seat) => group[(seat + rotation) % group.length]),
  }))));
}

export function runMatch(config, limits = {}) {
  const options = { ...DEFAULTS, ...limits };
  for (const [name, value] of Object.entries(options)) {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  }
  if (!Array.isArray(config.lineup) || config.lineup.length < 2 || config.lineup.length > 3 ||
    new Set(config.lineup).size !== config.lineup.length || config.lineup.some(level => !LEVELS.includes(level))) {
    throw new Error("Lineup must contain two or three distinct difficulty levels");
  }
  const match = { ...config, ...options };
  return new Promise(resolve => {
    const worker = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: match });
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      resolve(result);
    };
    // Parent-owned timeout also catches a selector stuck in synchronous code.
    const timer = setTimeout(() => finish({
      ...match, outcome: "stalled", reason: "wall-timeout",
    }), options.timeoutMs);
    worker.once("message", finish);
    worker.once("error", error => finish({ ...match, outcome: "error", reason: error.stack ?? String(error) }));
    worker.once("exit", code => finish({ ...match, outcome: "error", reason: `Worker exited without a result (${code})` }));
  });
}

export function timingStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = p => sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
  return {
    count: sorted.length,
    meanMs: sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : null,
    medianMs: percentile(0.5), p95Ms: percentile(0.95),
    maxMs: sorted.length ? sorted.at(-1) : null,
  };
}

export function summarize(matches) {
  const groups = [...new Set(matches.map(m => m.matchup))];
  return groups.map(matchup => {
    const all = matches.filter(m => m.matchup === matchup);
    const complete = all.filter(m => m.outcome === "completed");
    return {
      matchup, scheduled: all.length, completed: complete.length,
      stalled: all.filter(m => m.outcome === "stalled").length,
      errors: all.filter(m => m.outcome === "error").length,
      levels: Object.fromEntries(matchup.split("-").map(level => {
        const wins = complete.filter(m => m.winner === level).length;
        return [level, {
          wins, winRate: complete.length ? wins / complete.length : null,
          winsBySeat: Array.from({ length: all[0].lineup.length }, (_, seat) => ({
            seat, completed: complete.filter(m => m.lineup[seat] === level).length,
            wins: complete.filter(m => m.lineup[seat] === level && m.winnerSeat === seat).length,
          })),
          // Completed matches only, so timeouts cannot bias reported win rates
          // or mix a partial game's timings into full-game measurements.
          moveTime: timingStats(complete.flatMap(m => m.timings[level] ?? [])),
        }];
      })),
    };
  });
}
