# Private player analytics and optional profiles

The dashboard is available at `/admin/analytics` in the existing website. Every
report request verifies the same configured, verified owner identity used by the
private feedback inbox. No administrator is selected by signup order or a client
claim. Development and production Clerk identities remain separate.

## What the numbers mean

- **Online / playing:** estimated seated human devices seen at online tables in
  the previous two minutes. Spectators, computers and departed seats are excluded.
  Multiple devices belonging to one person may count separately. An open home
  screen or offline practice is not evidence of being online at a table.
- **Active tables:** distinct playing tables with recent seated-human activity.
- **Accounts:** the current authentication provider's registered-account total,
  not downloads. A provider failure is unavailable, not zero.
- **Account directory:** existing account names and signup dates for operational
  administration. No new email list is copied into the analytics database.
- **Daily, weekly, monthly, returning and frequent adults:** only self-declared
  adult accounts that explicitly opted into individual usage analytics, linked
  before an online round, and subsequently made an accepted legal move. Returning
  means activity on at least two Jamaica calendar days in the selected period.
  Practice, guests, CPUs and unconsented/age-unknown accounts are excluded.
- **Last played:** most recent eligible recorded move, not last sign-in, last
  background poll, or a reconstruction of pre-consent history.
- **Game starts / finishes:** separate flows within the date range, from committed
  online round records. Finishes may include rounds started before that range.
  **Completion rate** instead uses the cohort of rounds started in the range.
- **Inactive games:** unfinished current rounds without a table-state update in
  24 hours. This is not proof that a person abandoned a game.
- **Demographics:** explicitly shared adult profile answers only. Small groups
  are combined below five responses. Country is self-reported region, not GPS,
  IP-derived location, or inferred nationality.

Gameplay day boundaries use Jamaica time (UTC−5). The dashboard offers manual
refresh and optional auto-refresh no faster than five minutes. It shows when the
snapshot was generated. The new tracking start date is persisted by migration;
older reliable round/account records may already exist.

## Downloads

Apple/Google downloads are not inferred from accounts, website visits, link
clicks, guest credentials, or first app launches. Without imported reports, a
store displays **Not connected**.

An authorized admin can normalize official store daily totals into this format:

```csv
date,firstTimeDownloads,redownloads
2026-12-01,12,3
```

Choose the store and supply the source label, report's IANA time zone and explicit
confirmation that figures came from an official report. Dates are validated as
real dates, not in the future, with at most 90 unique days per import. The report
time zone describes its calendar dates; dates are not shifted into Jamaica time.
The time zone must remain consistent per store. Each import replaces the
platform/day totals; repeating an import does not add them twice.

Only normalized daily counts and provenance are persisted, not uploaded file
bytes. TestFlight installs and production App Store downloads must not be mixed.
Missing days within the coverage dates remain unknown; the dashboard shows the
actual number of reported days in the selected period and returns unavailable
totals, not zero, when that period has no reports.

### Automatic Apple reports

The API includes an opt-in read-only App Store Connect importer. It requests
`GET /v1/salesReports`, with `DAILY`, `SALES`, `SUMMARY`, version `1_0`, the vendor
number, and an explicit report date. It never creates or edits apps, releases,
report subscriptions, purchases, or store settings.

Set these server-only secrets using the workspace's secure Secrets tool:

- `APPLE_ISSUER_ID`: App Store Connect team API issuer ID.
- `APPLE_KEY_ID`: the reporting API key ID.
- `APPLE_PRIVATE_KEY`: the associated `.p8` private key (PEM; flattened line breaks,
  escaped newlines and escaped CRLF are also accepted for a complete PEM block).
- `APPLE_VENDOR_NUMBER`: the vendor number for the existing store account.
- `APPLE_APP_ID`: the **numeric Apple ID** for this app, not its bundle identifier.

Use a dedicated least-privileged team reporting key: Apple's **Sales and Reports**
role, with access to Sales and Trends. No App Manager/Admin publishing key is
needed by this application. The account holder/admin must authorize API access
and create the key in App Store Connect. Never paste key material into chat,
source files, report labels, or browser configuration.

After configuring the secrets, set `STORE_IMPORTS_ENABLED=true` for the API
environment that should import reports and restart the API. Do not enable
multiple unrelated environments against the same reporting database. Missing
configuration explicitly shows **Not connected**; a fully configured but
disabled importer shows **Automatic imports disabled**. A configured connection
is not claimed to work until Apple actually returns a valid report.

On startup and every 15 minutes, the API checks a durable next-run timestamp.
Successful checks are due again after six hours; errors or missing reports retry
after one hour. A dedicated PostgreSQL session advisory lock prevents concurrent
API instances from running the same check. A crashed process releases its lock
and leaves a persisted retry time. The API must be running for this in-process
schedule to execute; it does not wake a sleeping/stopped service. On restart,
overdue jobs run automatically. No publicly accessible scheduler endpoint exists.

Each run rereads the previous seven **America/Los_Angeles** calendar days,
extending recovery after a missed complete run up to 90 days. Initial connection
imports seven days, not all historical downloads. Longer historical backfills
remain available through normalized manual CSV import. Apple generally publishes
daily reports by 8 a.m. Pacific, but this is not a guaranteed deadline.
Pacific report dates are never shifted into Jamaica days. The existing per-store
time-zone guard rejects automatic imports if manual Apple history used another
zone. Correct that history from official Pacific reports before enabling the
schedule; changing a label alone cannot convert daily totals.

The parser matches the configured Apple ID, counts app product types `1`, `1F`,
`1T` as first-time downloads and `3`, `3F` as redownloads. Updates (`7`, `7F`,
`7T`), IAPs, other apps and negative refund/credit units are excluded. These are
gross positive download units, not net sales after refunds. An unavailable,
empty, wrong-app, update-only, malformed, truncated, or oversized report does not
create a synthetic zero day. Explicit zero download rows in a valid report are
accepted. Report fetches have time/size limits; JWTs last ten minutes.

All valid reports in a batch are staged before a single transaction replaces
platform/day rows. A fetch/parse/authentication failure prevents the batch from
being written. Independently valid days may be imported when other days are
unavailable, leaving those missing days untouched and showing **Waiting for
reports**. Repeating an import replaces, never increments. The same transaction
lock and validator serve both scheduled and manual imports.

Each automatically imported day records the store, report date, vendor/app
identity, report type/subtype/version, SHA-256 of the uncompressed report, import
time, method, and time zone. Raw account-wide reports and API credentials are not
persisted in analytics tables. The owner dashboard exposes latest provenance,
attempt/next-check times, and safe error messages while retaining saved totals.
Manual replacement of a day clears the old automatic provenance.

### Google remains manual

The owner chose **Automate Apple; Google stays manual**. Google Play's documented
automatic bulk exports are private Cloud Storage reports. The existing Google
Play connection does not include `devstorage.read_only` and its publisher/
developer-reporting scopes are not a store-download reporting connection.
Google's documented bulk statistics contain user/device installs and upgrades;
they do not supply a comparable first-time-download/redownload pair. Do not
subtract device installs from user installs, use retained-installer cohorts, or
substitute first app opens to invent that pair. No additional Google credential
or service-account access is requested for this implementation.

The dashboard labels Google **Manual imports**, even if the Google Play
integration is connected. Existing normalized official CSV imports are unchanged.
The owner remains responsible for selecting official metrics appropriate to the
two columns; install metrics must not be relabeled as downloads.

Official references:
- [Apple report endpoint and filter/version combinations](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-salesreports)
- [Apple report columns](https://developer.apple.com/help/app-store-connect/reference/reporting/summary-sales-report)
- [Apple product types](https://developer.apple.com/help/app-store-connect/reference/reporting/product-type-identifiers)
- [Apple API authorization and reporting keys](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api)
- [Apple Pacific report days](https://developer.apple.com/help/app-store-connect/view-sales-and-trends/view-units-proceeds-sales-and-pre-orders/)
- [Google official bulk report access and formats](https://support.google.com/googleplay/android-developer/answer/6135870?hl=en)

## Optional profiles and younger players

The intended audience includes children. Guest play remains available without
optional demographic answers.

The new account-creation UI asks a neutral adult/under-18 question before showing
signup details; the answer itself stays in memory. New account creation is
offered only to adults for now, until a genuine parental-consent flow is designed
and approved. Adults can skip optional profile questions entirely. Exact birth
dates are not collected.

The self-declaration is **not** proof of age, identity, verified parental consent
or legal compliance. It is a client-side UX restriction, not a security boundary
on the authentication provider. Provider-side signup/social flows, existing
accounts, child-directed/mixed-audience obligations and children's data handling
require review before release. Do not describe this implementation as COPPA,
GDPR-K, Kids Category or other legal certification.

Profile sharing and individual usage collection have separate consent controls.
Sharing answers requires explicit consent that explains administrator access.
Removing the profile removes its optional usage history. Switching off usage
removes that history without deleting ordinary personal game records. Account
deletion removes both under the existing coordinated revocation barrier.
Demographics are never included in public rooms or third-party event payloads.

Presence is operational, unlinked to account profiles, and uses a daily-rotating
one-way token derived from an existing seat credential. Only the latest table,
status and seen time are kept. Queries exclude entries older than two minutes;
expired entries are purged on subsequent presence writes/report reads. It is not
an individual play-history feed.

## Release

Run `node lib/db/scripts/migrate-admin-analytics.mjs` in the target environment.
Then run `node lib/db/scripts/migrate-store-imports.mjs` for scheduled imports.
Both additive migrations are included in post-merge setup. Publish the updated
API and website. Web changes do not modify an installed iPhone app: the updated
native signup/settings screens need a replacement native build through the
existing Expo Launch flow, preserving the existing store app identity.

Review the privacy notice, store privacy disclosures, data retention and
age/parental-consent/provider controls before publishing. No ad SDK, advertising
tracking, production publish or native submission is added by this feature.
Apple report access remains disconnected until separately authorized and enabled.

## Verification performed

Scheduled-import checks:
- `pnpm --filter @workspace/api-server test:store-imports` uses a temporary,
  isolated database schema and fixture Apple responses. It covers JWT signing,
  TSV parsing, first-time/redownload separation, HTTP failures, idempotent
  replacement, per-report provenance, missing/invalid reports, time-zone
  conflicts, manual replacement, durable due times and cross-session locks.
- API/website type checks and the existing analytics/privacy regressions passed.
- API and website development services restarted cleanly; health returned 200
  and anonymous analytics requests returned 401.
- The signed-out owner-dashboard gate was visually checked. The signed-in
  dashboard layout was not visually verified.
- With owner-supplied credentials configured and the schedule enabled, local
  signing succeeded and the live Apple endpoint returned HTTP 500. The importer
  retained saved totals, recorded the error, and scheduled a retry after one
  hour. No successful live report download or Apple authorization confirmation
  is claimed from that server-error response.

- API, website and native TypeScript checks passed.
- Seven database-backed analytics/privacy regressions passed, including owner
  enforcement, explicit consent, account isolation, opt-out cleanup, imports and
  deletion/write races. Existing settings and shared game-rule checks also passed.
- Three CSV parsing/export regressions passed, including missing numeric cells,
  malformed quotes, duplicate dates, row limits and spreadsheet-safe export.
- The production website bundle built successfully. Existing dependency
  sourcemap/comment and bundle-size warnings were non-blocking.
- A scoped real-browser walkthrough passed signup age gating (including deep
  signup paths), guest continuation, adult profile save/reload, separate usage
  consent, removal/reload, ordinary-account denial and sign-out privacy.
- Owner summary/directory APIs were exercised with a test-only authentication
  fixture. The real owner's signed-in dashboard layout was **not** browser-tested.
  Authentication was not bypassed or weakened in the application.
- The native development server started cleanly and native screens type-checked;
  no replacement store binary, physical-device run or native profile walkthrough
  is claimed. Nothing was published or submitted.
