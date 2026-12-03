---
name: Store report automation scope
description: Owner-approved Apple automation and manual Google download reporting boundary
---

Automate Apple download reports; Google stays manual.

**Why:** The owner chose "Automate Apple; Google stays manual" after being told
Google's documented automatic install/acquisition exports do not provide a
comparable first-time-download/redownload pair. Connected Google Play access
alone is not evidence of access to download reports.

**How to apply:** Do not replace download metrics with device/user installs,
first app opens, accounts, or TestFlight installs. Keep Google's official
normalized manual import until the owner explicitly chooses a different metric
or authorizes a new reporting approach.

Distinguish private-key formatting failures from Apple refusing authorization
before asking the owner to replace or rotate a reporting key.

**Why:** Repeated secure entry of a usable `.p8` key still failed local parsing
until flattened/escaped line breaks were handled. Asking for another key did
not address that formatting problem.

**How to apply:** Check formatting behavior with generated test keys and report
only safe validation categories. Do not inspect or log the owner's key,
provider token, or raw cryptographic errors.
