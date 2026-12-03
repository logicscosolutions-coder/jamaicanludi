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

Only normalized daily counts and provenance labels are persisted, not uploaded
file bytes. These are owner-imported reports, not an automatic live store
connection. TestFlight installs and production App Store downloads must not be
mixed as if they were the same metric.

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
The additive migration is also included in post-merge setup. Publish the updated
API and website. Web changes do not modify an installed iPhone app: the updated
native signup/settings screens need a replacement native build through the
existing Expo Launch flow, preserving the existing store app identity.

Review the privacy notice, store privacy disclosures, data retention and
age/parental-consent/provider controls before publishing. No ad SDK, advertising
tracking, store connection, production publish or native submission is added by
this feature.

## Verification performed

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
