# Jamaican Ludi — release preparation

## Current status

The existing web game remains at `/`. The separate Expo companion is registered as **Jamaican Ludi Mobile** in this workspace and displays **Jamaican Ludi** in the app.

The user has supplied a TestFlight listing and an installed-iPhone recording, confirming that an iOS test build exists. App Store public availability and the latest uploaded build number have not been independently verified. The original registration checklist below is historical preparation, not the current Apple account status.

### Current release: without native Game Center

After Expo Launch failed because its provisioning profile lacked Game Center,
the owner explicitly approved removing the Game Center entitlement for this
release. The in-game leaderboard, accomplishments, online play, approved icon
and repeated-loading fix remain unchanged. Prepared Apple artwork/catalogs are
retained for a future supported GameKit integration.

Expo configuration must resolve without `com.apple.developer.game-center`.
Republish this changed source before starting a fresh Expo Launch attempt.
This removes the requested capability responsible for the captured signing
mismatch; only a new signed build can confirm the archive succeeds.
No Apple capability, certificate, provisioning profile or listing was changed.
Launch previously used `app.jamaicanludi` while the workspace declares
`com.logicsco.jamaicanludi`; preserve and verify the existing Apple app identity
in Launch rather than changing identifiers or creating a replacement listing.

## TestFlight loading-fix update — December 3, 2026

The user approved preparing an updated TestFlight build. The mobile room screen now separates automatic clock/CPU requests from player-action loading. Untimed human turns no longer send unnecessary clock requests. Background updates no longer trigger the dice loading state or block player actions.

Release evidence:
- Mobile TypeScript check and iOS JavaScript export passed after the latest dependency-fix merge.
- The loading fix previously passed the 205-check lifecycle suite and Android JavaScript export before that dependency merge.
- These checks do not constitute a signed native build or physical-iPhone verification.
- The app name remains **Jamaican Ludi**, with bundle identifier `com.logicsco.jamaicanludi`. Do not create a replacement Apple listing.
- No build was uploaded or submitted during this preparation. The installed TestFlight app remains unchanged.

Next steps:
1. Republish the updated Replit project so Expo Launch receives the source checkpoint containing the fix.
2. After publishing succeeds, start a new Expo Launch session from Publish for the existing iOS app. Do not reuse a session based on old source.
3. Confirm the existing Apple app identity and let the guided flow manage build numbering, signing and upload. Do not manually guess the next build number from `app.json`.
4. After Apple processes the build, make it available to the intended TestFlight testers through the guided/Apple controls.
5. Verify on the iPhone 15 Pro Max: an untimed table with CPUs does not repeatedly flash loading during a human turn; roll/move input works; CPU turns advance; timed turns, pause/resume and leaving/returning to the screen work.
6. Check scrolling separately on the device. The recording did not establish an independent automatic scroll-reset cause, and this change does not claim to fix one.

Suggested TestFlight “What to Test” text:

> Fixed repeated dice-loading flashes during online play. Automatic table updates now run separately from your rolls and moves. Please check untimed games with computer players, timed turns, pause/resume, scrolling, and returning to a table after switching screens or apps.

Initial native configuration:
- App name: Jamaican Ludi
- Bundle identifier / Android package: `com.logicsco.jamaicanludi`
- URL scheme: `jamaicanludi`
- Initial version: 1.0.0, build/version code 1
- Icon and splash source: `artifacts/ludi-mobile/assets/images/icon.png`

The user approved the authentic-board logo with two dice and custom arched cream-and-gold
lettering. It is applied to the native icon/splash source and website branding.
The editable vector master is `artifacts/loodie/public/logo.svg`; the native icon is an
opaque 1024 × 1024 PNG. Existing installed native launcher icons require a new native
build; replacing the source asset does not update an installed binary or store listing.

These are initial configuration choices, not evidence that the identifiers are registered or available. Confirm them in the guided setup before registration. Do not change registered identifiers later without explicit approval.

## Supported next publishing action

The user starts Replit's supported **Publish / Expo Launch** flow, connects their Apple Developer account there, checks the app name and bundle identifier, and approves the store setup/submission steps. The guided flow can create the App Store Connect listing. Account connection, agreements and final submission remain under the user's control.

Replit does **not currently support publishing to Google Play**. Android source and configuration are prepared, but this workspace does not claim an Android store submission. No EAS/manual store-submission process was run.

## Before any store submission

- Review the privacy preparation draft at `/privacy` and replace the draft status only after an approved, accurate final notice is ready.
- Review the actual provider data practices and complete the stores' privacy/data-safety, age-rating and content declarations. Do not copy guessed answers.
- Confirm the public support contact and publish `/support`, `/privacy`, `/delete-account` and `/download` at their permanent website URLs.
- Confirm production authentication through the supported Clerk/Replit setup. Development-key warnings are not proof of production readiness.
- Verify email verification, sign-in, sign-out, optional Google/Apple provider availability and account deletion in the actual native release environment. Provider buttons do not mean the tenant's external provider is configured.
- Test the supported Expo Go/cloud-simulator previews on both operating systems, then physical devices: SecureStore continuity through restart, keyboard/back navigation, direct piece moves, CPU turns, backgrounded practice restoration, live-table return, private feedback and owner-only access.
- Test room-code invitations and the `jamaicanludi://room/CODE` scheme in an installed app. A code is an honest fallback; it never transfers a seat.
- **Universal Links (iOS) & App Links (Android) for `https://playjamaicanludi.com/room/CODE`:**
  - Verified production host: `https://playjamaicanludi.com`.
  - Mobile "Invite friends" messages always include `https://playjamaicanludi.com/room/CODE` for six-character private rooms using the verified production host (never a development or Expo Go URL), independently of `PUBLIC_DOWNLOAD_URL`.
  - Registered iOS App ID (confirmed from App Store Connect and TestFlight): `D8WXTKX3Y2.app.jamaicanludi`. `artifacts/loodie/public/.well-known/apple-app-site-association` scopes Universal Links to six-character private room URLs (`/room/??????` and `/room/??????/`) so Quick Match, `/download`, `/privacy`, `/support`, `/delete-account`, and `/api/*` remain in the browser. `artifacts/ludi-mobile/app.json` declares `ios.associatedDomains: ["applinks:playjamaicanludi.com"]` without changing `ios.bundleIdentifier`.
  - Android package confirmed as `com.logicsco.jamaicanludi`. `artifacts/ludi-mobile/app.json` prepares the HTTPS `/room/` `intentFilters` entry, while `/.well-known/assetlinks.json` is intentionally withheld until a real Android Play App Signing SHA-256 certificate fingerprint exists (never fabricate a fingerprint).
  - After merging and republishing the website and installing a new signed iPhone build with the Associated Domains entitlement, verify all four paths on a physical iPhone: app installed vs. not installed, and signed-in vs. signed-out, confirming that opening an invitation never transfers a browser or other-device seat.
- Capture current, store-sized screenshots from the actual native app. Browser-reference screenshots are not native store screenshots.
- Review icon, app metadata, descriptions, encryption declaration and final build/version numbers in the guided flow.

## Store listing draft

**Title:** Jamaican Ludi

**Short description:** Your corner, your friends. Play Jamaican Ludi in private rooms.

**Description:**

Bring the Jamaican Ludi table to your phone. Set up a private room and invite friends with a room code. Name your corner after a country, a place, or whatever comes to mind.

Play with two to six people, with four seats by default. Want company for a smaller table? Add optional computers before starting, or practice solo on your device.

Roll your own six to born a piece. Kill opponents, build blocks and follow your own arrow toward Heaven. Celebrate first place, then keep playing for the remaining places.

Choose casual untimed play or optional 60-second turns. The host can pause the table. Save solo practice and return later; online games stay on the server, with your original device credential protecting your seat.

Guest play is welcome. Optional accounts keep eligible online records and accomplishments across devices. Your active seat does not move just because you sign in elsewhere.

Send optional private feedback to the creator. Once the app is listed, you can also choose to leave a separate public store review.

**Avoid unsupported claims:** no store availability, guaranteed approval, verified universal links, universal device support, public star rating, posted-review confirmation, or promised retention period.

## Download links and the permanent QR

Current listing and permanent download URLs are intentionally unset.

After the user approves publishing:
1. Obtain the actual production URL from deployment metadata, not the workspace name or development-domain variables.
2. Use the workspace configuration flow to set `PUBLIC_DOWNLOAD_URL` to the permanent HTTPS `/download` page.
3. Once listings exist, verify the app identity and destination in each store and set `APP_STORE_URL` / `GOOGLE_PLAY_URL` through configuration.
4. Restart the API. `/download` generates its QR locally from that stable page URL and offers a PNG download. No third-party QR service receives the URL.
5. Decode/scan the real QR and check each actual store link before sharing it. Pending platforms remain visibly unavailable.

`PUBLIC_SUPPORT_EMAIL` was explicitly approved and configured separately. Preserve `SESSION_SECRET` between releases. Never paste store credentials, certificates, account tokens or private seat credentials into source/chat.

## Checks actually performed

- API, web, native and shared-library TypeScript checks.
- Shared game-rule tests, including opening/birth, direct Heaven, continued rankings, clocks and CPU legality.
- PostgreSQL-backed records and private-feedback regressions.
- New release tests: signed native credentials, strict browser origins, safe release URL formats, account anonymization/revocation, preserved opponents' earned records and deletion/write concurrency.
- Real HTTP two-client native-credential flow: independent seats, repeat-request continuity, rejection of forged/cross-site requests, original-seat protection, all-base game start, host-only pause/resume and a committed legal move.
- iOS and Android JavaScript/Hermes bundle exports. **These are not signed native binaries or device runs.**
- Phone-sized browser verification of pending store cards, absent fake store/review links, withheld QR and public support contact.
- The web deletion confirmation, typed-phrase/checkbox gating and safe reauthentication error were verified with a new synthetic account. Its programmatic sign-in could not satisfy strict fresh-verification claims, so the provider-deletion/success-screen path was not exercised interactively. The server's local anonymization/revocation and concurrency tests passed separately.

The browser tester could not reach the Expo-host mobile preview because Replit required private-preview sign-in. A separate static preview capture successfully rendered the mobile home screen; it is a browser reference, not a native store screenshot. The practice/sign-in/device-storage journeys remain **unverified interactively**. No physical-device, signed-build, TestFlight, store submission, real QR target, or posted-review test is claimed. The synthetic account used for the web deletion-gate test was subsequently removed from the provider; no existing account was touched.
