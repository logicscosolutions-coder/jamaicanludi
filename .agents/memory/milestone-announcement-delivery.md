---
name: Milestone announcement delivery
description: Why at-table milestone acknowledgements are not a replayable notification inbox.
---

Treat at-table milestone acknowledgements as at-most-once dispatch, not guaranteed notification delivery. Consume them with the earning transaction for the account; a lost response may omit the visual acknowledgement but must not remove the badge.

**Why:** The requirement explicitly forbids historical announcements when joining, reloading, polling or switching devices. A pending-until-client-acknowledges inbox would replay after a disconnect between displaying and acknowledging.

**How to apply:** Keep official award persistence independent of visual effects. Do not later add retries or infer new awards from fetched accomplishment totals without revisiting this tradeoff. Suppress history and non-human/practice actions; retain the account's earned badges even when no acknowledgement was displayed.
