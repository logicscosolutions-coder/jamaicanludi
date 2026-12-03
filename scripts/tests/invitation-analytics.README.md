# Invitation and saved-game analytics

Run `node --test scripts/tests/invitation-analytics.test.cjs`.
The tests execute production TypeScript/React source with controlled browser,
network, and screen boundaries; no analytics service or browser session is needed.

## Events

All custom properties are exactly `{ outcome: <fixed label> }`. No names,
corner names, room codes, invitation URLs, cookies, membership objects, error
messages, or saved snapshots are passed as custom properties.

| Description | Event name | Outcomes |
| --- | --- | --- |
| Practice snapshot write completed or storage write failed | `ludi_practice_save` | `success`, `storage_failure` |
| User actually restored practice, or requested an unavailable restore | `ludi_practice_restore` | `success`, `missing`, `invalid`, `storage_failure` |
| Explicit practice Save & return | `ludi_save_return` | `success`, `storage_failure` |
| Explicit online shortcut save before returning home | `ludi_online_save_return` | `success`, `storage_failure` |
| Saved online shortcut opened and checked against a fresh server response | `ludi_online_continue` | `success`, `seat_unavailable`, `not_found`, `failed` |
| Native share promise settled, or native share unavailable | `ludi_invite_share` | `shared`, `cancelled`, `unsupported`, `failed` |
| Clipboard write completed, or manual-copy instructions displayed | `ludi_invite_copy` | `link_copied`, `code_copied`, `link_manual_fallback`, `code_manual_fallback` |
| Private table opened by a non-seated visitor | `ludi_invite_landing` | `available`, `full`, `started`, `finished`, `not_found`, `failed` |
| Join request settled and returned seat verified | `ludi_invite_join` | `success`, `full`, `started`, `failed`, `unverified` |

Practice writes include automatic move saves: do not interpret their count as
unique games or people. Reads used to render the save picker are not restores.
Online continues require a fresh request rather than cached membership. Landing
and continuation outcomes fire once per mounted route/intent, not each poll.
Existing seated visitors and Quick Match tables are excluded from invite landings.
Direct room-code visits and invite links use the same route, so landing counts
include both; this is an aggregate funnel, not per-invitation attribution.
Successful native sharing means the browser share promise resolved, not that a
friend received or opened the invitation. Manual fallback does not prove copying.

## Optional analytics and setup

The shared wrapper tolerates no browser, an absent tracker, synchronous exceptions,
and asynchronous rejections. Storage/network failures retain their original UI
behavior. The tests cover saves, restores, save-and-return, sharing, copying, joins,
fresh continuation checks, polling deduplication, and fixed-property privacy.

No tracker script, website ID, analytics environment variables, or external SDK
are installed. The deployment proxy supplies analytics when enabled for the
published website. These events do not instrument the native mobile artifact.
Automatic pageview metadata is managed separately by the injected tracker and is
not modified by these custom events.
