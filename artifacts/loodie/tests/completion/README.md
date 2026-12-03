# Completion analytics regression harness

From the workspace root:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)" pnpm --filter @workspace/loodie test:completion --workers=2
pnpm --filter @workspace/loodie test:rendered:types
pnpm --filter @workspace/api-server test:completion
```

If Chromium is not provided, install the browser matching the existing Playwright
dependency with `pnpm --filter @workspace/loodie exec playwright install chromium`
and omit `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

The browser command starts and stops its own loopback-only test Vite server on
port 5199. No managed app workflow, account, API, or database is needed for it.
Every test gets an isolated browser context; tabs in that context share a real
origin and IndexedDB. The harness imports the production analytics and engine
modules. Only the final optional tracker is captured, so counts mean **analytics
attempts**, not guaranteed delivery. No external analytics requests are sent.

Coverage:
- Barrier-released claims in two/three real same-origin tabs, including initial
  database creation and simultaneous first-place/table-completion transitions.
- Independent first-place and game-completion milestones in a three-player game.
- Durable claims after all tabs reload, finished-save restoration, and fresh
  reset player identities remaining countable.
- Browser-enforced storage denial using an opaque-origin sandbox, plus real
  transaction aborts; both suppress reports without changing game snapshots.
- Missing, throwing and rejected trackers never retry an already durable claim.
- Exact allowlisted event dimensions (no player names, IDs, or room codes).

The API command runs the existing analytics unit tests and separately runs the real Express rooms router, room transactions
and room view against the configured development database. Clerk's resolver is
replaced **only in the test bundle** with a signed-out guest. Prepare the existing
project database/migrations as for `test:records`. It inserts one unique guest
fixture, performs legal completion moves, then concurrently polls as a seat and
spectator. Mutation responses contain the new receipt; every GET omits the
`completionEvents` property entirely. Fixture rows/presence are removed afterward.
It neither creates accounts nor alters an existing player's room.

This does not test CPU turn execution or practice-save conflict resolution.
Screenshots/traces and bundled test output stay in ignored `generated-artifacts/`.
