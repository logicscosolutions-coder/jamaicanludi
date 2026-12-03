---
name: Admin analytics privacy
description: The user's access boundary for player analytics and reporting
---

The player analytics dashboard must be private to administrators. Do not turn its player activity or account information into a public directory.

**Why:** The user explicitly requested a "private dashboard for the admin" when choosing analytics visibility.

**How to apply:** Enforce administrator authorization on reporting endpoints, player details and exports, not just dashboard navigation. Keep demographic details out of public game state and third-party event properties. This access decision does not itself establish consent to collect demographic data.
