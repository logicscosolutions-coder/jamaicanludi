---
name: Testing authority boundaries
description: Handling a rejected follow-up to a testing agent from an earlier request.
---

If a testing follow-up reports “different connector authority,” start a fresh testing agent with the current request's bounded verification scope. Do not retry or bypass the authority check.

**Why:** A named tester from an earlier request can still exist but no longer share the current request's connector authority.

**How to apply:** Reuse testers only when permitted. A rejected handoff is not a browser run; pass the current app URL, changed behavior, and necessary setup to the fresh tester.
