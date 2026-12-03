# Competition delivery and Apple setup

## Delivery boundary

The owner approved **in-game leaderboard first** after the GameKit prerequisite
check. The web and existing native companion share a real server-authoritative
in-game ranking. **Apple Game Center authentication, identity association,
leaderboard presentation, score submission and achievement synchronization are
not implemented or enabled.** No Apple sandbox/device test has passed.

The installed Expo SDK 58 setup has no GameKit bridge. Its supported stock
Expo Go path cannot load a new native GameKit component. Config plugins do not
add runtime capabilities to Expo Go. No unsupported native library, custom
development build, dynamic app config, bundle-identifier change, signing or
submission was introduced.

References checked:
- https://docs.expo.dev/workflow/customizing/
- https://developer.apple.com/game-center/
- https://developer.apple.com/help/app-store-connect/configure-game-center/manage-achievements/
- https://developer.apple.com/help/app-store-connect/reference/game-center/achievements/

## In-game public ranking

- Only explicit adult self-declaration **and separate public-sharing consent**
  enroll an account. This is not verified age or a parental-consent system.
  Under-18 users must not enroll; unknown-age accounts stay private unless an
  adult explicitly declares eligibility. No birth date is collected.
- Curated pseudonyms avoid publishing real names or user-entered personal
  details. The public projection is exactly alias, rank and verified win count.
  That alias is **not** an Apple-controlled Game Center identity.
- Existing profile/demographic/usage consent and individual table sharing do
  not imply public enrollment. They remain unchanged.
- Scores query the frozen-at-start account result ledger directly. Normal
  `home` finishes in place 1 count immediately, even if others are still playing.
  Historical verified wins and normal online CPU-table wins count. Guests,
  CPU identities, practice, previews, unfinished results, departures, forfeits
  and last-place assignments do not generate eligible wins.
- Tied totals use competition ranks (1, 1, 3); aliases break display-order ties
  only. Pages contain at most 20 rows; offset is bounded at 10,000. Rankings are
  live: new wins/enrollments/withdrawals can move entries between page requests.
- Withdrawal removes enrollment, not private records or badges. Deletion removes
  enrollment and result attribution under the existing account write barrier.
- Apply `node lib/db/scripts/migrate-leaderboards.mjs` for the additive schema;
  the post-merge setup includes it. No production migration was run here.

## Proposed Apple configuration — owner confirmation required

`catalog.json` supplies English reference/display names, proposed permanent IDs,
descriptions, non-hidden/non-repeatable flags and 160 total proposed Apple points.
The `name` is both the reference name and English display name. Existing in-game
milestone IDs, thresholds, points, awards and Jamaica-calendar semantics remain
unchanged. Do not reconstruct historical move milestones from event messages.

`artwork/` contains original 1024×1024 opaque RGB PNGs at 96 ppi and editable SVG
sources. `scripts/export-game-center-artwork.mjs` reproduces these assets.

**No existing App Store Connect entries have been inspected in this workspace,
and no identifiers or points are confirmed.** No App Store Connect integration
was available during the prerequisite check. Before creating any Apple entry:
1. Obtain authorized access to the existing Apple app.
2. Inspect current leaderboard/achievement entries and reuse existing matching
   identifiers where appropriate; do not create duplicates.
3. Have the owner confirm permanent IDs and point allocations. Live achievement
   point values cannot be changed. Live achievements can be archived, not deleted.
4. For the proposed wins leaderboard, use a classic all-time/lifetime leaderboard,
   integer scoring, higher-is-better, and the English localization in the catalog.
5. Review image previews and descriptions in App Store Connect. Configuration and
   artwork alone do not enable reporting in any installed binary.

## Requirements before future native implementation

- Establish a supported GameKit native build path first. Keep normal play working
  when Game Center is cancelled, unavailable or offline.
- Authenticate voluntarily through GameKit. Obtain Apple's signed identity
  verification material and validate it server-side, including the trusted Apple
  certificate URL, signature, bundle ID, timestamp freshness and one-time challenge.
  Never trust a client-declared Game Center player ID.
- Bind an identity only to the currently authenticated game account with explicit
  consent. Protect account/Apple identity changes, revoke stale association epochs,
  and recheck consent, local deletion and both identities immediately before every
  retry. Do not automatically credit an account that was just switched.
- Deliver only server-authoritative cumulative normal-win totals. Do not expose a
  client-supplied score endpoint or weaken the model to unauthenticated submissions.
- Read achievement progress from authoritative existing progress/persisted awards;
  bound it to 0–100. An earned award forces 100 even after a streak ends. Persist
  per-identity completion receipts so retries do not repeat completion banners.
  The preparation helper has no reporting side effects.
- Optional sync revocation stops future sharing without removing private badges.
  Previously submitted Apple data follows Apple's retention/reset/privacy controls;
  unlinking must never promise that Apple erases previous achievements.
- Perform a real supported signed-build Game Center sandbox/device pass before
  claiming native functionality, then obtain separate publication authorization.
