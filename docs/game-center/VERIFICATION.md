# Verification of the approved in-game-first delivery

## Passed

- `pnpm run typecheck`: all shared libraries, API, web, native, sandbox and scripts.
- `pnpm --filter @workspace/api-server test:leaderboards`: consent defaults and
  strict inputs; curated aliases; cross-account rejection; private/public
  projection; normal versus ineligible wins; CPU-table inclusion; replay
  deduplication; tied ranks; pagination and its upper bound; own position;
  withdrawal/alias change without badge loss; concurrent enrollment; deletion
  barrier race; Apple catalog thresholds, point totals and bounded/non-regressing
  preparation percentages; required PNG format, size and minimum resolution.
- Existing `test:records`, `test:comparison` and `test:accomplishments` passed:
  27 existing checks, including live first-place recording, CPU/guest/forfeit
  attribution, round replay, sharing withdrawal/deletion, streak and award rules.
- iOS and Android JavaScript/Hermes exports succeeded using the installed SDK:
  `pnpm --filter @workspace/ludi-mobile exec expo export --platform ios --platform android --max-workers 2 --output-dir ../../generated-artifacts/leaderboard-native-export`.
  This is bundling evidence, **not** native compilation or device validation.
- API and web workflows restarted cleanly. Live public ranking returned 200
  with `Cache-Control: private, no-store`; private enrollment returned 401
  without authentication.
- Mobile-width screenshot of the signed-out web leaderboard showed usable
  layout, real empty state and navigation.
- One scoped authenticated browser journey at 390×844 passed public viewing,
  default-off enrollment, both independent checkbox requirements, alias/score
  preview, publishing, minimal public fields, persistence after reload,
  confirmed withdrawal, unchanged private records/badges, and account switching
  with cleared consent state. No application errors or horizontal overflow.
  Test enrollment was withdrawn; no public test players remain.

## Explicit gaps

- The browser runner could not intercept requests (`page.route` unavailable).
  Therefore a forced public-ranking outage and clicking its retry control /
  withdrawing during that outage were **not** browser-verified. The enrollment
  controls are rendered independently of the public query, and real withdrawal
  API/browser success was verified.
- No real-phone/Expo Go UI pass or Apple Game Center sandbox/device pass.
- No native GameKit bridge, Apple identity association, Apple submissions,
  achievement completion-receipt synchronization, or sync-revocation service
  exists in this delivery. Native Apple support remains deferred by owner choice.
- No existing App Store Connect entries, permanent Apple IDs or Apple point
  values have been confirmed. Catalog and images are proposals for review.
- No production database migration, signing, store submission or publication
  was performed.

The prepared percentage helper is side-effect-free. Its tests are not evidence
of Apple authentication, reporting, retries or duplicate banner suppression.
