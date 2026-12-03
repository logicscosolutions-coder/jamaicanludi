---
name: Local practice conflict safety
description: Why local practice must fail closed without atomic cross-tab coordination.
---

Treat browser-local practice conflicts as a choice between branches, not a last-writer-wins save. Save deletion must participate in the same coordination as saving. If atomic cross-tab coordination is unavailable, report that saving is unavailable rather than silently using an unsafe fallback.

**Why:** Ordinary practice has one browser save slot. Separate games can have equal engine revisions and save timestamps, and storage notifications can arrive after an overwrite. Neither revisions nor notifications alone establish ownership.

**How to apply:** Preserve the live copy paused on conflict, explain which copy each resolution abandons, and keep guide positions and online room locking outside this policy.
