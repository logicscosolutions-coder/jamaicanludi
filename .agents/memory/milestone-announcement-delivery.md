---
name: Milestone announcement delivery
description: Why at-table milestone acknowledgements are not a replayable notification inbox.
---

Treat at-table milestone acknowledgements as at-most-once dispatch, not guaranteed notification delivery. Consume them with the earning transaction for the account; a lost response may omit the visual acknowledgement but must not remove the badge.

**Why:** The requirement explicitly forbids historical announcements when joining, reloading, polling or switching devices. A pending-until-client-acknowledges inbox would replay after a disconnect between displaying and acknowledging.

**How to apply:** Keep official award persistence independent of visual effects. Do not later add retries or infer new awards from fetched accomplishment totals without revisiting this tradeoff. Suppress history and non-human/practice actions; retain the account's earned badges even when no acknowledgement was displayed.

The account's milestone-message preference defaults on and controls acknowledgements only, on both web and mobile. Muted notices must still be consumed; turning messages back on must never reveal earlier milestones.

**Why:** The user explicitly requested optional account-backed suppression while retaining all badges, points and Accomplishments history.

Pending client notices belong to the uninterrupted account/room/foreground/screen-focus visit that started the request, not merely to matching account and room names.

**Why:** Switching away and back can restore the same names before an old response arrives. Expo Router can retain a mounted table beneath another screen while the device stays foregrounded. Backgrounded or covered-screen deliveries must remain consumed rather than become replayable history.

**How to apply:** Preserve this boundary when changing mutation callbacks or lifecycle handling on either client; returning to the same table does not make an earlier request's notice current again.

Invalidate local room-response effects without discarding completion receipts owned by the completed request.

**Why:** A request can commit a real result before the player switches accounts or rooms. Its receipt still needs reporting, while its cached room, error, shortcut removal and navigation no longer belong to the visible visit. Treating both as one stale-response decision would silently change result counting.

**How to apply:** Keep request-owned receipt reporting independent of visit checks; apply visit checks before local state changes and before returning success to navigation callers.
