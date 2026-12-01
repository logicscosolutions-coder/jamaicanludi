---
name: Runtime dependency validation
description: A workspace-specific Vite dependency-cache pitfall after catalog upgrades.
---

Validate a fresh browser load after changing shared runtime dependencies, not only package resolution, TypeScript and production builds.

**Why:** Updating the workspace React catalog left an old React DOM prebundle in the running app even after a workflow restart. Installed React and React DOM matched, and production builds passed, while the browser still crashed from a mixed cached runtime.

**How to apply:** When browser versions disagree with installed package versions, inspect Vite's optimized dependency metadata before changing application logic. A normal restart is not proof that generated dependency caches were refreshed.
