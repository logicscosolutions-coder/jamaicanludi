---
name: Invitation analytics privacy
description: Product privacy boundary for aggregate invitation and saved-game outcomes.
---

Invitation and saved-game analytics must remain aggregate: do not attach player
names, corner names, room codes, invitation URLs, cookies, membership data, or
saved snapshots to custom events. Do not add per-invitation attribution IDs to
connect senders with recipients.

**Why:** The user requested outcome counts without collecting players' identities
or game contents. Understanding a funnel is not permission to identify friends.

**How to apply:** Extend instrumentation with fixed outcome categories only.
Treat analytics as optional; absence or failure must not change saving, returning,
sharing, or joining behavior.
