# Real-server colour claim regression

From the workspace root, with the existing **development** `DATABASE_URL`:

```sh
pnpm --filter @workspace/api-server test:room-colours:types
pnpm --filter @workspace/api-server test:room-colours
```

The runner refuses `NODE_ENV=production`. Do not supply production credentials.
It starts its own ephemeral loopback Express server, so no preview workflow or
browser is needed. It uses the real room routes, cookie identity, validation,
rules engine, row-locked transactions and PostgreSQL persistence. Only optional
Clerk account authentication is replaced with a guest-only result; no provider
network calls, account identities, route responses or database operations are mocked.

For each 2/4/6-seat palette, two server-issued guest sessions create/join a unique
private lobby. A separate transaction holds only that room's row lock until
PostgreSQL confirms both HTTP claims are blocked (including indirect waiters).
Releasing it must produce exactly one 200 and one 409 with the explicit taken-colour
message. Assertions check winner/loser ownership, exactly one revision increment,
unique persisted colours, and repeated GET polling convergence for both sessions.
Timeouts bound requests and the lock; cleanup runs even after assertion failures,
matching only the allocated room code, host ID and unique test name.
No rounds are started, accounts linked, CPU turns requested or practice saves used.

Build output goes to ignored `generated-artifacts/room-colour-tests.cjs`.
This complements, rather than replaces, the mocked HTTP rendered-client tests in
`artifacts/loodie/tests/rendered`.
