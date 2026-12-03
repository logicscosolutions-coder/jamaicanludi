---
name: Competition delivery scope
description: Owner-approved separation of the shared in-game leaderboard from native Apple Game Center.
---

Deliver the in-game leaderboard first, independently of Apple Game Center.
The owner explicitly chose “Build in-game leaderboard first” after being told
that Apple syncing requires a supported native GameKit integration.

**Why:** The owner preferred working in-game competition and prepared Apple
artwork/metadata rather than pausing all competition work for the native blocker.

**How to apply:** Prepared Apple assets, configuration or progress calculations
are not functional Game Center support. Never replace native authentication and
trusted submissions with a web link, and do not describe the in-game public alias
as an Apple-controlled identity. Keep native Apple syncing explicitly deferred
until its supported build path and identity verification are established.
