# Initial descriptive balance baseline

Measured on 2026-12-03 with Node v24.22.3, seeds **1, 2, 3, 4, 5**,
default limits and the initial harness:

```sh
pnpm --filter @workspace/ludi-engine balance --seeds 1,2,3,4,5 --suite all \
  --output ../../generated-artifacts/balance-baseline.json
```

All **45 matches completed**, with **zero stalls and zero errors**:
10,967 committed actions, including 5,731 selected moves. Matches continued
through the full podium, not just first place. Every policy occupied each seat
five times within each matchup.

## First-place results

| Matchup | Completed | Easy wins | Standard wins | Hard wins |
|---|---:|---:|---:|---:|
| Easy / Standard | 10 | 0 (0%) | 10 (100%) | — |
| Easy / Hard | 10 | 1 (10%) | — | 9 (90%) |
| Standard / Hard | 10 | — | 2 (20%) | 8 (80%) |
| Easy / Standard / Hard | 15 | 0 (0%) | 5 (33.3%) | 10 (66.7%) |

This is a small, fixed-seed sample, **not a promised win rate**. Rotations
sharing a seed are related observations. Hard was more successful here but
did not always beat easier opponents. Standard's behavior was not changed.

## Decision time

Milliseconds per `chooseCpuMove` call, including its internal legal-move
search, but not dice rolls, application, animation, or CPU pacing:

| Matchup | Policy | Decisions | Mean ms | p95 ms | Max ms |
|---|---|---:|---:|---:|---:|
| Easy / Standard | Easy | 465 | 0.49 | 0.84 | 2.40 |
| Easy / Standard | Standard | 437 | 0.96 | 1.57 | 4.35 |
| Easy / Hard | Easy | 512 | 0.48 | 0.80 | 2.73 |
| Easy / Hard | Hard | 517 | 45.69 | 100.94 | 154.62 |
| Standard / Hard | Standard | 459 | 0.87 | 1.32 | 2.50 |
| Standard / Hard | Hard | 536 | 58.50 | 130.42 | 175.69 |
| Mixed three-player | Easy | 1,021 | 0.50 | 0.82 | 2.76 |
| Mixed three-player | Standard | 869 | 0.91 | 1.33 | 5.43 |
| Mixed three-player | Hard | 915 | 92.53 | 190.82 | 381.39 |

Timings are machine/load dependent; test UUID generation also differs from
production. These are comparative harness measurements, not device latency
guarantees. Hard's extra search has a measurable cost.

## Reproduction checks

- A separate nine-match seed-1 run reproduced **all nine trajectory hashes**,
  including Hard's decisions and all three mixed-table rotations.
- SHA-256 of the 45 match `traceHash` strings joined with `"\n"` in schedule order
  (no trailing newline):
  `524e602b5670e42e961ab3dc4415c4e4935a00066b3ca8f89eba0dc13e49d0fb`.
- All 88 shared-engine and harness tests passed; shared-library TypeScript
  checks passed. The tests cover seeded reference values, rotation fairness,
  complete-match replay, parent randomness isolation, action/no-progress/wall
  bounds, summary denominators and failure exit codes.

The raw JSON output is generated locally and intentionally not committed.
This checked-in summary preserves the observed results; rerun the command to
produce the detailed per-match boards, timing samples and hashes. See
[README.md](README.md) for limits, safety boundaries and interpretation.
