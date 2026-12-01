---
name: Account deletion safety
description: Why local revocation must precede provider deletion and coordinate with game writes
---

Deletion must revoke local writes before removing the external sign-in identity, and concurrent game writes must honor that revocation.

**Why:** Already-issued authentication tokens can remain usable briefly after provider deletion, and the provider deletion request itself can fail. Without a durable local barrier, an in-flight seat or result write can recreate personal attribution after cleanup.

**How to apply:** Preserve the coordinated write barrier, idempotent local anonymization and retryable provider removal. Keep external provider requests outside database locks. Preserve other players' earned results. Never report full deletion if the provider step has not succeeded.
