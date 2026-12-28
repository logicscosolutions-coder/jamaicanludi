# Quick Match: operation and release gate

Public mode is separate from private rooms: exactly four human participants, a
persisted five-second countdown and fixed sixty-second turns. Original browser
or signed native seat credentials remain authoritative. If explicitly linked,
the owning account is required too. No account, link or room code can recover
another seat. No CPU, host start/pause/settings, corner renaming or engine rematch
is accepted in this mode. Private rooms and local practice retain their rules.

## Environment and release

`QUICK_MATCH_ENABLED=true` explicitly enables new matching. It is set in
development, and in production since 2026-12-28 at the owner's request (live
from the next publish; delete the production variable and republish to close). Unset/false disables new entry and clears waiting
countdowns, while existing games can still be rejoined, played and left.
`NODE_ENV` does not authorize release. Apply the additive migration with
`node lib/db/scripts/migrate-quick-match.mjs` in the target database before running
this version; the existing post-merge script includes it.

Do not enable production or submit a new store binary on the strength of this
implementation. The owner must separately review children’s privacy, provider
signup exposure, store declarations, moderation capacity and applicable policy.
No legal compliance, identity verification or child photo permission is claimed.
Profile-photo publication is deliberately unavailable: there is no implemented,
approved verified-adult/photo moderation policy. No camera/library permissions
or new native libraries were added.

## Minimal identity and presence

Entry is explicit, guest-first and asks for a player-typed name and illustrated
avatar only. Existing signed-in adults can explicitly choose record linking
with an unchecked adult self-declaration; that is not age verification.
Accounts, demographic answers, public leaderboard consent and individual usage
consent are not created or inferred by matching.

The twelve-second presence lease is renewed by a visible/foreground client about
every three seconds. "Connected" means a recently renewed server lease, not a
guaranteed live socket. Stale connection information is shown as unknown. An
expired waiting entry is released and never silently re-enrolled. Leaving
resets the countdown. If start commits first, cancellation returns
`already_started`, requiring Rejoin or confirmed forfeit. A disconnected
started seat is retained with no replacement or CPU. Server maintenance keeps
turn clocks moving even if all participants disconnect.

## Consistency and attribution

All public mutations use the existing account-deletion shared barrier, then one
database advisory public-write gate, then room locks. This deliberately trades
public-write throughput for simple cross-instance matchmaking correctness;
private rooms are not serialized through this gate. Active assignment, leases,
deadlines, cooldowns and receipts survive process restarts. The fourth live
seat starts a countdown, not a client-supplied start command. The room and
ordinary account result ledger commit together; attribution freezes at start.
Normal play/finishing/forfeit rules remain authoritative. Play again returns to
explicit matching rather than reusing a public room.

## Preset chat, safety and retention

- Only current original-seat participants may read/send or use table safety
  controls. There are no free-text, link, voice, attachment or DM endpoints.
- Preset IDs and avatars are allowlisted server-side. Names are player-typed (2-20
  characters); links, phone numbers and listed abusive words are refused. The word list
  is basic, so names still need owner review before public release. Client sender,
  text, photo, moderation status or account overrides are rejected.
- Send receipts are UUID-deduplicated and messages have a persisted three-second
  cooldown. New entry has a two-second cooldown. Report receipts are
  UUID-deduplicated, with a sixty-second cooldown and twenty reports/day per
  stable safety identity. Leaving or deleting a waiting table does not reset
  short cooldowns. They are not permanent anonymous-ban protections.
- Mute-all is table-local. Saved mute/block relations use private,
  domain-separated, non-authorizing hashes, never public seat credentials.
  Blocks are checked in both directions when choosing future tables, including
  known account and original-device safety identities. Blocks never kick or
  inform the other player. Clearing credentials or changing identity can evade
  guest safeguards; the UI does not promise otherwise.
- Messages: max100/table, newest40 visible, twenty-four-hour read/cleanup window.
  Reports: thirty days, at most five relevant preset-message snapshots.
  Saved safety relations:180 days after their last change. Cooldown state:
  twenty-four hours after its last update.
- The non-overlapping one-second maintenance loop reconciles pending starts and
  expired turns; bounded minute cleanup physically deletes expired data.
  Eligible-work queries avoid starving later tables behind healthy waiting
  tables. Empty waiting rooms and finished public rooms inactive for24 hours
  are removed; ordinary account ledgers are not.
- Account deletion uses the existing exclusive barrier, forfeits linked seats
  and removes account-linked public messages, reports, safety data and entries.
  Never log database errors containing membership or moderation parameters.

## Owner moderation

`/admin/quick-match` uses the existing configured feedback-owner identity.
Every read/review checks the current verified primary Clerk email server-side;
unset config, other accounts and provider outages deny access. Only the newest
fifty reports within retention are returned, with player names/reason,
timestamps and allowlisted preset evidence. No credential, account ID or
safety key is returned. "Mark reviewed" records review only; no account ban,
photo approval or punitive action is implemented or implied.

## Checks

`pnpm --filter @workspace/api-server test:quick-match` uses isolated fixture
identities against development Postgres and a fixture-only auth adapter.
`test:records` and `test:release` cover preserved private attribution, credential
separation and account deletion. Native JavaScript exports and typechecks are
not physical-device/TestFlight verification. See final delivery for browser
journey results and remaining device/release limitations.
