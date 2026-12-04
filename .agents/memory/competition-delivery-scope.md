---
name: Competition delivery scope
description: Owner-approved separation of the shared in-game leaderboard from native Apple Game Center.
---

The owner now explicitly wants working Apple Game Center, superseding the earlier entitlement-only scope. Do not ask again whether actual Game Center is wanted.

**Why:** After the entitlement preparation, the owner clarified: “But I want to enable Game Center.”

**How to apply:** Treat functional integration as the goal, while establishing a supported native build path before promising delivery. Do not describe entitlement preparation as completed integration.

## Current-release exception

The owner approved releasing without Game Center for now and removing its entitlement, while keeping in-game competition and the loading fix. Working Game Center remains a future goal.

**Why:** The owner accepted the recommendation to deliver the loading fix without the provisioning-profile blocker.

**How to apply:** Do not re-add Game Center to this release automatically. Retain prepared assets and the future integration requirements; this approval does not change Apple account settings.

## Signing identity caution

Do not infer the registered Apple app identity solely from local Expo configuration. A captured Expo Launch archive used `app.jamaicanludi` in its provisioning mapping while the workspace declared `com.logicsco.jamaicanludi`.

**Why:** Adding the Game Center entitlement exposed an existing profile without that capability, and the failed archive showed this identity difference. Renaming the local bundle identifier without checking the existing Apple app risks targeting the wrong listing.

**How to apply:** Match the actual Apple app, Launch-selected identifier and signed profile before changing identity or regenerating provisioning. Keep requested capabilities; do not silently remove Game Center to hide a signing failure.

The earlier delivery decision was to deliver the in-game leaderboard first, independently of Apple Game Center.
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
