---
name: Admin analytics privacy
description: The user's access boundary for player analytics and reporting
---

The player analytics dashboard must be private to administrators. Do not turn its player activity or account information into a public directory.

The intended audience is all ages, including children. Optional demographic questions must not become a requirement for guest play.

**Why:** The user explicitly requested a "private dashboard for the admin", chose "All ages, including children", and approved optional signup questions with child-appropriate handling.

**How to apply:** Enforce administrator authorization on reporting endpoints, player details and exports, not just dashboard navigation. Keep demographic details out of public game state and third-party event properties. This access decision does not itself establish consent to collect demographic data. A client-side age declaration is not verified parental consent or a substitute for reviewing provider-side signup and applicable children's privacy obligations.
