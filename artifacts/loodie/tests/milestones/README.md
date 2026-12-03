# Account-backed milestone messages

Run with the API, web and Expo workflows already serving the same development
database:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium || true)" \
  pnpm --filter @workspace/loodie test:milestones:ui
```

The runner uses `REPLIT_DEV_DOMAIN` and `REPLIT_EXPO_DEV_DOMAIN`, or explicit
`LUDI_TEST_BASE_URL` and `LUDI_MOBILE_TEST_BASE_URL` overrides. Use development
URLs only. A development Clerk instance and database are required; the account
helper refuses production Clerk keys. The test never changes authentication
middleware, intercepts application responses, or injects query-cache state.

The two projects exercise opposite directions: a web settings writer with an
Expo room reader, then an Expo settings writer with a web room reader. Each
uses two isolated browser contexts for one disposable account, plus an opponent.

Coverage:

- The actual settings switch saves through the authenticated API.
- A mounted second client sees the change through normal polling.
- Both clients retain the choice after reload and real account changes.
- Account changes keep the document alive, so a reload cannot conceal stale
  account state. A different account retains its default-enabled choice.
- A real room move earns a muted kill badge without even a transient notice.
- The badge remains visible in Accomplishments after reload.
- Re-enabling from the other client reaches the open room without replaying
  the muted award. Repeating that award stays silent.
- A later Heaven badge announces through the room UI; reload does not replay it.

Only a dedicated test table's board positions are prepared directly in the
database, after genuine room creation, joining, account linking and starting.
Moves themselves use the rendered controls and real routes. Cleanup closes
sessions and removes the test identities and their account data and table.

Traces and videos are disabled to avoid recording tickets or bearer headers.
Failure screenshots go to the ignored `generated-artifacts/milestone-ui`
directory. Do not upload session credentials as evidence.

Expo coverage uses its web renderer. This does **not** verify native iOS/Android
process suspension, secure token storage, or real-phone interactions. Failed
saves, offline recovery and deliberately delayed settings responses are outside
this focused happy-path cross-client regression.
