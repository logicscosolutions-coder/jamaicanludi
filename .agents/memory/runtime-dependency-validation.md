---
name: Runtime dependency validation
description: Fresh runtime checks and the difference between Expo SDK requirements and newer-patch recommendations.
---

Validate a fresh browser load after changing shared runtime dependencies, not only package resolution, TypeScript and production builds.

**Why:** Updating the workspace React catalog left an old React DOM prebundle in the running app even after a workflow restart. Installed React and React DOM matched, and production builds passed, while the browser still crashed from a mixed cached runtime.

**How to apply:** When browser versions disagree with installed package versions, inspect Vite's optimized dependency metadata before changing application logic. A normal restart is not proof that generated dependency caches were refreshed.

## Expo compatibility and release-age policy

Separate requirements of the installed SDK from recommendations for newer patches. Keep the package release-age safeguard intact when aligning native dependencies.

**Why:** Expo's broad repair recommended a just-published router patch rejected by the workspace's release-age policy, although the installed router still satisfied the installed SDK. That did not invalidate the separate, genuine native dependency mismatches.

**How to apply:** Check installed SDK requirements and peer constraints before selecting targeted compatible versions. Do not bypass the safety policy to silence a latest-patch recommendation. Successful exports still do not identify or reproduce an installed TestFlight crash.

## Native loader failures

Treat a native loader's missing-symbol termination as an embedded-framework compatibility problem, not a JavaScript screen, logo or authentication failure.

**Why:** A TestFlight startup report identified an Expo framework expecting a React Native class absent from the older native runtime. JavaScript never started, so browser previews and JavaScript error boundaries could not detect or catch it.

**How to apply:** Match the native consumer and provider against the actual dependency sources, preserve the existing store identity, and require a rebuilt binary for device verification. A JavaScript-only update cannot replace incompatible embedded frameworks.
