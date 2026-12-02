# Authenticated comparison privacy regressions

Run against **development only**, with the managed development Clerk keys already
available to the runner and all three existing workflows running: API Server,
Jamaican Ludi web, and Jamaican Ludi Mobile (Expo).

```sh
# Apply the existing additive development migrations if not applied yet.
node lib/db/scripts/migrate-accomplishments.mjs
node lib/db/scripts/migrate-accomplishment-sharing.mjs

PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)" \
  pnpm --filter @workspace/loodie test:comparison:ui

pnpm --filter @workspace/loodie test:rendered:types
pnpm --filter @workspace/api-server test:comparison
```

The UI command uses `REPLIT_DEV_DOMAIN` and `REPLIT_EXPO_DEV_DOMAIN`. Outside the
workspace, set `LUDI_TEST_BASE_URL` to the web development origin and
`LUDI_MOBILE_TEST_BASE_URL` to the Expo development origin. Both must use the same
API and Clerk development instance. Use the Expo origin directly, not `/mobile`
on the web origin.

The suite creates disposable real Clerk test users, issues short-lived real
Clerk sign-in tickets, and signs in through the browser SDK. It refuses production
Clerk keys. Public authenticated room routes create/link the fixture seats.
No authentication mocks, special application routes, database-seeded identities,
or reusable saved sessions are used. Setup sessions and UI sessions are independent
browser contexts, including a second device for the sharer. Teardown revokes
fixture consent, leaves fixture seats and deletes the disposable Clerk users.
It does not delete or reset existing players or games.

Both projects run at 400 × 720 against the **actual screens** and generated query
hooks. The cases cover:

- A second device revoking while an opted-out friend keeps the comparison open:
  the next newly started refresh must remove the summary.
- A real pre-revocation response held across background/resume. Web document
  visibility and Expo's React Native Web `AppState` listener unmount the room;
  the old response cannot refill it on resume.
- A delayed summary arriving after real Clerk sign-out, then another held response
  arriving after a different, unlinked account signs in in that same browser.
  Old rooms/player rows must stay absent, the next room-list refresh must be empty,
  and the new account must receive 403 when requesting the old comparison.
  Sign-out uses Clerk's supported completion callback to suppress navigation.
  A document-instance sentinel and unchanged route are asserted after each real
  session transition and delayed-response release, so a full reload cannot
  silently reset the QueryClient and make these checks pass.

Only response **delivery** is intercepted. `route.fetch` reads the real server
projection using the current browser session's real bearer token (API replay
does not reproduce Clerk's browser-cookie handshake reliably). Assertions use
requests **started after** consent/identity changes, rather than accidentally
matching older in-flight responses. Mobile permits its existing 15-second
account-data polling interval.

The mobile project exercises the native component through Expo's web renderer.
The lifecycle event is deterministic and synthetic; this is not an iOS/Android
OS process-suspension or device-keychain test. Real-phone coverage remains separate.

Traces and videos are disabled to avoid retaining sign-in tickets or bearer
headers. Failure screenshots go to ignored `generated-artifacts/comparison-ui`.
Do not print keys, tickets, cookies or saved authentication state in logs.
