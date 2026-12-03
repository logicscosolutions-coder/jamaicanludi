---
name: Computer balance experiment scope
description: Balance experiments do not authorize changes to production randomness or computer strategies.
---

Treat seeded balance results as descriptive experiments, not a promised Hard
win rate or permission to tune Standard.

**Why:** The assigned requirement explicitly preserves cryptographically random
production dice and requires separate approval before changing Standard behavior.
Seat rotations sharing one seed are related observations, not independent proof
of a difficulty ordering.

**How to apply:** Keep deterministic randomness isolated from application
execution. Report incomplete matches separately rather than treating them as
losses, and obtain separate approval for strategy tuning.
