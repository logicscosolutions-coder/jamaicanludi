---
name: Browser storage policy tests
description: Chromium opaque-origin fixtures can be blocked by local-network policy before a storage assertion runs.
---

Keep browser-enforced storage-denial fixtures independent of external script requests; do not weaken browser security to make the fixture load.

**Why:** In Chromium, an opaque sandbox origin can be denied access to loopback script URLs before ordinary CORS applies. A fixture waiting for imported modules then looks like a storage hang, even with permissive CORS. Also, exposing the IndexedDB factory does not mean `open()` is permitted.

**How to apply:** When verifying real storage denial, initialize the fixture without network module imports and probe the storage operation itself. Distinguish fixture-loading failures from storage behavior.
