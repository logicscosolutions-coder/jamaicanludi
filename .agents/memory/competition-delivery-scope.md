---
name: Competition delivery scope
description: Owner-approved separation of the shared in-game leaderboard from native Apple Game Center.
---

Deliver the in-game leaderboard first, independently of Apple Game Center.
The owner later approved “Add entitlement only” as preparation; this does not authorize enabling native Game Center features or changing Apple account settings.
The owner explicitly chose “Build in-game leaderboard first” after being told
that Apple syncing requires a supported native GameKit integration.

**Why:** The owner preferred working in-game competition and prepared Apple
artwork/metadata rather than pausing all competition work for the native blocker.

**How to apply:** Prepared Apple assets, configuration or progress calculations
are not functional Game Center support. Never replace native authentication and
trusted submissions with a web link, and do not describe the in-game public alias
as an Apple-controlled identity. Keep native Apple syncing explicitly deferred
until its supported build path and identity verification are established.

For the two Apple friend challenges, the owner explicitly chose “Prepare
challenge assets only”: two required-size images and draft setup details, with
challenge play disabled.

**Why:** The owner approved preparation rather than implementation while the
native Apple prerequisite remains unavailable.

**How to apply:** Do not interpret delivery of these images or their metadata
as authorization to implement or enable challenge gameplay, register permanent
Apple identifiers, or submit a build. A later implementation request is a
separate scope decision.
