# Two proposed Apple friend challenges

## Preparation only

The owner explicitly chose **“Prepare challenge assets only.”** This folder
contains two final-size artwork files, editable vector sources and draft
English setup details. **Neither Apple challenge is implemented or enabled.**
The artwork is an illustration using the approved original board/logo, not a
screenshot of a working challenge. No third-party board photos or portraits
were copied.

No App Store Connect entries were inspected or created. All identifiers and
permanent settings below are **unconfirmed proposals**. There was no signing,
store submission, publication, native dependency change, new game mode, gameplay
change or server-side challenge scoring implementation.

Do not publish these images as evidence that the released app already supports
Apple challenges. Do not add nonworking challenge buttons.

## Artwork for owner review

| Challenge | File | Verified output |
| --- | --- | --- |
| Back to Base Challenge | `artwork/back-to-base-challenge-3840x2160.png` | 3840×2160 PNG, opaque 8-bit RGB/sRGB, approximately 96 ppi |
| First to Heaven | `artwork/first-to-heaven-challenge-3840x2160.png` | 3840×2160 PNG, opaque 8-bit RGB/sRGB, approximately 96 ppi |

Each image has an editable, self-contained `.svg` beside it. The final PNGs are
compact deliverables retained with these sources. Larger contact-sheet/ZIP
exports belong in ignored `generated-artifacts/`.

Regenerate from the existing approved logo:

```sh
node scripts/export-game-center-challenges.mjs
node scripts/verify-game-center-challenges.mjs
```

ImageMagick and DejaVu Sans are used by the exporter. The validator checks actual
PNG headers, physical resolution metadata, RGB/no-alpha format, canvas size,
separate leaderboard ordering and proposed-ID collisions with the existing
lifetime-win/achievement catalog. It does **not** verify Apple availability or
registration. PNG physical-unit rounding gives approximately 95.99 ppi, safely
above the 72 ppi requirement.

## Draft App Store Connect fields

`catalog.json` holds English names, descriptions and these two separate
per-game leaderboard proposals. It is a review document, **not an upload-ready
Apple API request**.

| Field | Back to Base Challenge | First to Heaven |
| --- | --- | --- |
| Proposed Challenge ID | `com.logicsco.jamaicanludi.challenge.backtobase` | `com.logicsco.jamaicanludi.challenge.firsttoheaven` |
| Leaderboard display name | Match Kills | Turns to Win |
| Proposed leaderboard ID | `com.logicsco.jamaicanludi.leaderboard.matchkills` | `com.logicsco.jamaicanludi.leaderboard.turnstowin` |
| Type | Classic | Classic |
| Format | Integer | Integer |
| Unit | Kill / Kills | Turn / Turns |
| Sort order | High to Low | Low to High |
| Submission type | Best Score | Best Score |
| Repeatable challenge | Yes | Yes |

**Back to Base description:** Send the most opponents' pieces back to base in
one completed four-player CPU game. Highest single-game Kills count wins.

**First to Heaven description:** Bring all four pieces to Heaven first against
three CPUs using the fewest human turns. Lowest successful turn count wins.

Recommend **three attempts over one day** as a friendly participant choice, not
a forced app duration or an aggregate-of-three score. The intended participant
options described in the original brief are one, three or unlimited attempts
and, for classic leaderboards, one day, three days or one week; verify the current
Apple UI/API before actual configuration.

Do not attach either challenge to the cumulative first-place-wins leaderboard,
upload lifetime totals on startup, change existing achievements, or sum scores
across attempts.

## Proposed competitive format — not implemented

Both drafts propose the same fixed four-player format: one signed-in human in
seat zero, three **Standard** CPUs, no turn timer, everyone initially in base,
and unchanged authoritative game rules. Seat zero only selects the seating
condition; it does not replace the ordinary first-six opening rule. The artwork
plainly identifies computer opponents. This format needs implementation and
review before it can be presented as enforced.

- **Back to Base:** count only the human's committed Kills in one explicit,
  server-verified attempt. Proposed completion is the human's own normal
  four-piece home finish, at any earned home finishing place. Freeze that
  attempt's score then, while other seats continue normal rankings. An automatic
  last-place assignment without bringing all pieces home is not a successful
  completion under this proposal.
- **First to Heaven:** count engine-created human turns from round start through
  a normal first-place four-piece home finish. Include extra/six-bonus, no-move
  and expired turns consistently. Two die moves in one turn count once.
- Losses, forfeits, unfinished/abandoned games, account switches and retries must
  not manufacture successful scores or refund consumed attempts. **Never send
  zero for an unsuccessful Low-to-High First to Heaven attempt.**

These are scoring definitions for later implementation, not counters reconstructed
from truncated events, daily aggregates, imported saves or local practice.
Ordinary eligible game credits must remain unchanged.

## Release gates still outstanding

1. Establish a supported native GameKit build path and the separately approved,
   server-verified Apple identity association. The current Expo Go-compatible
   app does not provide them. Preserve ordinary web/native play when unavailable.
2. Verify Apple's supported failure, abandonment and attempt-consumption behavior
   for **both** challenge types. A loss must not become a successful low score;
   discarding failures, inventing sentinel successes or silently refunding
   attempts is not an acceptable workaround. If safe semantics cannot be
   represented, keep integration blocked.
3. Implement explicit adult/public challenge participation separately from
   profile, analytics and per-table consents. No child enrollment without the
   separate approved parental safeguards. In-game aliases are not Apple identity.
4. Add server-owned round-bound attempt receipts, frozen identity, committed
   Kills/turn counters, terminal outcomes and replay-safe score delivery.
   Guest credentials alone, CPU moves, previews and imported saves cannot
   submit a human score. Reconnects and account/seat changes must be safe.
5. With authorized access, inspect existing Apple entries and confirm unique
   permanent identifiers/settings **before** creating anything. Handle any
   Apple agreement personally through the appropriate account-holder flow.
6. Add supported iOS challenge discovery, launch and return handling without
   copying another participant's seat credentials. Respect Apple's own
   retry/offline handling rather than adding custom duplicate replays.
7. Produce a supported signed iOS build, verify real challenge acceptance,
   successful and failed result delivery and return links in an authorized
   Game Center sandbox/device session, then seek required Apple review.

None of these gates is satisfied by metadata, local images, Expo Go, a JS export
or a website link. Withdrawal must stop future sharing without promising that
it erases previously shared data held by Apple.

## References supplied in the accepted brief

- https://developer.apple.com/help/app-store-connect/configure-game-center/manage-challenges/
- https://developer.apple.com/help/app-store-connect/reference/game-center/challenges/
- https://developer.apple.com/documentation/gamekit/creating-engaging-challenges-from-leaderboards
- https://developer.apple.com/documentation/gamekit/choosing-a-leaderboard-for-your-challenges

These links are reference starting points, not evidence of verified failure or
attempt-consumption semantics in this asset-only delivery.
