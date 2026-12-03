# Headless difficulty balance

See [BASELINE.md](BASELINE.md) for the initial five-seed, 45-match results.

Run from the repository root with Node 24 and installed workspace dependencies:

```sh
pnpm --filter @workspace/ludi-engine test
pnpm --filter @workspace/ludi-engine balance --seeds 1,2,3 --suite all \
  --output ../../generated-artifacts/ludi-balance.json
```

`pnpm --filter` runs in `lib/ludi-engine`, hence the `../../` output prefix.
Without `--output`, JSON goes to stdout; progress and readable summaries go to
stderr. No dependencies, server, browser, account, database, or workflow are needed.
For a quick harness-only check use `pnpm --filter @workspace/ludi-engine test:balance`.

## What it measures

- Each seed runs Easy/Standard, Easy/Hard and Standard/Hard twice, swapping
  seats; then a three-player Easy/Standard/Hard table in all three rotations.
  That is **nine complete matches per seed**. `--suite pairs` or `mixed` narrows
  the run. Three-player geometry is asymmetric; rotation balances exposure,
  but is not a claim that every seed has identical positions or dice histories.
- Every ordinary match starts in base, uses authoritative dice, legal moves,
  extra turns, kills, blocks, exact Heaven entry and finishing order from
  `src/index.ts`, and continues after first place until the table finishes.
  The last place is automatically assigned by the engine, not required to
  bring all pieces home.
- Test-only synthetic human seats are controlled by `chooseCpuMove` with their
  assigned `cpuDifficulty`. This deliberately avoids the production safeguard
  that ends unattended all-CPU rooms. It measures **decision policies**, not
  CPU deadline scheduling, multiplayer concurrency, animation or browser speed.
- The selector's elapsed milliseconds include its internal legal-move search.
  They exclude dice rolls, the harness's separate legality assertion, move
  application, startup and the cosmetic CPU pacing delay. Reports include
  count, mean, median, nearest-rank p95 and max, grouped by policy and matchup.
  Hardware, load, Node version and JIT warmup affect timing.
  Test UUID generation is cheaper than production cryptographic UUIDs, so these
  figures compare policies in this harness, not a production latency guarantee.
- Win rates use **completed matches only**, separately for each matchup.
  Counts of scheduled, completed, stalled and errored matches and wins by seat
  are explicit. There is no assertion that Hard must win a particular fraction,
  and a small sample does not establish a difficulty ordering.

## Reproducibility and randomness safety

Each match runs in a fresh worker. **Only that worker** replaces Web Crypto
methods with test randomness. Nothing in `src/` imports this directory, and the
package does not export it. Production dice remain unbiased rejection sampling
over cryptographic `getRandomValues`; neither Standard nor Hard scoring changes.

The test generator uses FNV-1a to seed Mulberry32 with `${seed}:${stream}`.
Dice and Easy's policy choices have separate streams, each keyed by difficulty.
Across rotations a difficulty starts with the same dice stream. Policies may
consume different counts of rolls because the board and extra turns differ.
Speculative event UUIDs use an independent deterministic counter, so Hard's
search does not consume future dice or Easy choices.

Same source, seed, lineup, limits and generator reproduce the actions, result,
and SHA-256 `traceHash`; timings and report date are intentionally not
reproducible. Save the JSON together with the source revision. The report also
fingerprints engine and harness source contents to identify uncommitted edits.
Do not edit those files during a run. The trace hash
covers every committed action and its resulting dice, board and podium, not
speculative events or wall-clock fields.

To repeat a reported failure, rerun its seed/suite and limits from the JSON:

```sh
pnpm --filter @workspace/ludi-engine balance --seeds 1 --suite pairs \
  --max-actions 20000 --max-no-progress 2000 --timeout-ms 180000
```

Do not count timeouts as losses or quietly drop them. Repeat with a larger
timeout to distinguish machine slowness from a decision-policy problem.

## Stall and failure handling

The first breached bound stops a match and records its seed, lineup, rotation
and limits:

| Bound | Default | Meaning |
|---|---:|---|
| `--max-actions` | 20000 | Rolls plus committed moves; bounds long cycles even if pieces keep changing |
| `--max-no-progress` | 2000 | Consecutive actions with no board or placing change |
| `--timeout-ms` | 180000 | Parent-worker wall deadline, including worker startup |

Action/board stalls include a final board, dice, turn, action counts and trace.
The parent can terminate even a synchronously stuck selector; wall timeouts
contain replay configuration but cannot promise a final board or partial trace.
Illegal selections, invalid final placings and engine exceptions are reported
as errors. Any stall/error makes the command exit **1**, after reporting all
scheduled matches; all-completed runs exit **0**.

For deliberate failure-path checks:

```sh
pnpm --filter @workspace/ludi-engine balance --suite pairs --max-actions 1
pnpm --filter @workspace/ludi-engine balance --suite pairs --timeout-ms 1
```

## Reading results

Use a fixed seed list when comparing source versions; examine both pairwise and
mixed-table results, per-seat counts, timing and failures. Increase the seed
sample before drawing conclusions. Rotations sharing a seed are related
observations, not independent trials. This harness is an experiment, not a
release gate requiring a win-rate threshold. Any strategy tuning, especially
changes to Standard, needs separate approval.
