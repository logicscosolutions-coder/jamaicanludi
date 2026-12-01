# Private player feedback

Players may send thumbs up/down and an optional 1,000-character comment without signing in. The foldout is below home and game content, not over the board. It does not navigate, pause, roll, move, change a seat or alter a saved game. Timed turns keep running while it is open.

## Configure the creator

Set **`FEEDBACK_OWNER_EMAIL`**, a **server-only** environment variable, to the intended creator's verified **primary** Clerk account email using the workspace environment-variable form. Do not prefix it with `VITE_`; it must never be sent to clients. Do not put the email in source control.

- Leave it unset to keep the inbox locked to everybody. A nickname, invite code, guest cookie, first registration or client-supplied role never grants access.
- The creator signs in with the existing Clerk account. The feedback foldout then offers **Open creator inbox**, at `/feedback-inbox`.
- Every inbox read checks the authenticated Clerk user against a fresh server-side Clerk lookup. The primary email must match the configured value and be verified, and the user must not be banned or locked. Clerk failures deny access rather than trusting browser metadata.
- Development and production have separate Clerk accounts. Configure the intended verified account email for each environment where the inbox should work, using the environment-variable flow; never copy development credentials into production.
- If the primary email changes, update the server configuration deliberately. No public page can assign or change the owner.

## Storage and protections

`node lib/db/scripts/migrate-feedback.mjs` applies the additive, idempotent schema; the post-merge script runs it automatically. Existing game tables are untouched.

Feedback lives only in `loodie_feedback`, never room snapshots, records, completion receipts or public statistics. The inbox returns only ID, rating, plain-text comment and submission time. No player/account IDs, room codes, cookies or raw network addresses are collected with comments.

An independent HTTP-only, SameSite=Strict feedback cookie does not grant a game seat. `SESSION_SECRET` keys HMAC hashes for anonymous submitter and network rate counters; raw addresses and cookie values are not stored. Do not log private comments or database error parameters.

POST requests require an app-origin check and bounded input. Durable, atomic limits allow three new notes per submitter per ten-minute fixed window and twenty per network per hour. Network limits also constrain cookie rotation. Old counter rows are cleaned without deleting feedback. HTTP 429 includes `Retry-After`.

Clients generate a high-entropy UUID once per submission and reuse it on uncertain retries. A unique database key and transaction lock ensure concurrent retries save once, even if the original Set-Cookie response was lost. Reusing a key with different content returns 409; successful retries return the original receipt without consuming another quota.

Inbox pagination uses an opaque note ID and database timestamp/ID comparisons, newest first, thirty notes at a time. Responses are private and not cached by HTTP. Client query keys are account-specific and private inbox caches are discarded on unmount.

## Verification

```sh
pnpm --filter @workspace/api-server test:feedback
```

Tests create uniquely namespaced synthetic notes/counters and clean up only those rows. They exercise persisted writes, validation/origins, concurrent and lost-cookie retries, quota enforcement, verified-owner policy, signed-out/non-owner/unconfigured denial, allowlisted inbox fields and stable pagination. The test HTTP app injects server-side identities only; the running application has no header, query or role bypass.
