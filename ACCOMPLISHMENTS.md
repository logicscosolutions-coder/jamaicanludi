# Jamaican Ludi accomplishments

The website's `/accomplishments` page and the existing native app's Accomplishments screen read the same private account progress. Open it from My Record / Trophies. Guest play is unchanged.

## Rules

- **24 permanent milestones** cover normal wins, complete finishes, 2/3/5-win streaks, legal moves, kills, blocks, individual pieces reaching Heaven, 3/7/30-day streaks and 50 distinct active days.
- **Daily play:** at least one real, committed legal piece move while playing an account-attributed online round. Opening the app, rolling without moving, polling, practice, previews and CPU moves do not count.
- **Daily goals:** five moves, one kill and one piece to Heaven. These are optional progress targets, not prerequisites for extending a day streak, and have no separate claim/currency reward.
- **Calendar:** midnight Jamaica time, UTC−5 year-round, using the server clock. Yesterday's streak remains available to extend today; missing a full day resets the current run. Best streaks and unlocked badges remain.
- **Win streak:** consecutive resolved results in server-recorded personal-result time order (round ID breaks exact timestamp ties). Only all-four-home first places are wins. Other places, departures and forfeit wins break the run. Unfinished rounds are ignored until resolved.
- **Eligibility:** attribution freezes at round start. Online tables with CPUs count eligible human moves and normal wins; CPU actions never generate human move progress. Signing in halfway through does not claim previous moves.
- **History:** existing verified wins and finishes count. Old moves/days are not reconstructed from truncated room messages. The original three record badges and historical rankings remain unchanged.
- **Points/levels:** badge points are cosmetic, with 250 points per level. They cannot be spent, purchased or used to change dice or game rules.

## Persistence and safety

`commitRound` records progress inside the room transaction. A unique round/revision receipt prevents a retried move from counting twice. Only new committed structured Kill/Block/Heaven events count. Account locks serialize progress across concurrent rooms; daily counters and unique award rows are updated atomically. Reopening the page is read-only.

Account deletion removes move receipts, daily activity and milestone awards under the existing deletion/write barrier, while anonymizing shared results as before.

## At-table acknowledgements

Web and native online tables briefly acknowledge milestones earned by the signed-in player's own legal piece move. Notices are in normal page flow below the board/move controls, can be dismissed, disappear after 6.5 seconds, and use no motion. Several awards from the same move are grouped. Practice, guest previews and CPU actions do not announce official milestones.

Dispatch is **at most once per account and award**, committed with the move. A private action-response receipt contains the confirmed milestone ID, award timestamp and title; it is not stored in room snapshots or query caches. The account's award row records consumption, including a silent baseline for historical awards. Joining, polling, resuming, reloading and another device never fetch a pending notification queue. A lost response may therefore omit an acknowledgement; the earned badge and points remain available in Accomplishments. This deliberately prioritizes no historical replays over guaranteed notification delivery. Hiding/backgrounding the client or changing accounts clears the transient notice. Display and dismissal never mutate progress or points.

## Stop sharing at every table

Web and native Accomplishments screens offer **Stop sharing at every table** in the comparison section. The user must confirm, can cancel before submitting, and sees pending, retryable error, or success feedback. This removes only their existing table consents, not private progress or anyone else's sharing choices. It does not create a global preference: sharing again still requires an explicit choice at each table.

`DELETE /api/me/accomplishment-sharing` uses the authenticated account and the existing app-origin check. Success is an idempotent `204`, sent only after the transaction commits. Revoke-all and individual consent writes serialize per account under the account-deletion barrier, so an already-running consent write finishes before revoke-all. A later explicit per-table grant remains allowed. Every new comparison read excludes the revoked account immediately; already-open active comparisons refresh within a few seconds. The initiating client cancels and removes cached comparisons and closes the selected detail after success.

`pnpm --filter @workspace/api-server test:comparison` covers all-room revocation, unaffected friends, preserved progress/game state, repeated requests, explicit re-sharing, origin/auth checks, in-flight consent writes, and deletion concurrency. No new database schema is needed for revoke-all.

Apply the additive development migration with:

```sh
node lib/db/scripts/migrate-accomplishments.mjs
```

The idempotent post-merge script includes this migration. Any environment must have the migration applied before starting API code that uses these tables.

Checks:

```sh
pnpm --filter @workspace/api-server test:accomplishments
pnpm --filter @workspace/api-server test:records
pnpm --filter @workspace/api-server test:release
```

These cover date boundaries, streak breaks, retained badges, replay safety, actual committed move effects, CPU/guest/legacy exclusion, concurrent rooms, and deletion. Web/native typechecks also apply. Static preview checks do not prove signed-in interactive UI or physical native-device behavior.

## Inspiration

- [Chess.com: achievements are earned account milestones](https://support.chess.com/en/articles/8618496-what-are-achievements).
- [Duolingo: separate a small daily streak requirement from larger daily goals](https://blog.duolingo.com/improving-the-streak).

Ludi's badge names, targets, move rules and presentation are specific to this game; no third-party graphics were copied.
