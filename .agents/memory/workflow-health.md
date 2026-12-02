---
name: Workflow status and live service health
description: Distinguish managed startup failures from older servers still serving the preview.
---

A failed managed workflow does not necessarily mean the preview is down. Check the live endpoint and the process owning the expected port before changing application code.

**Why:** After task merges, older server processes remained alive while replacement workflows failed because their ports were occupied. The preview still responded, but managed status and the running code could diverge.

**How to apply:** For address-in-use failures, verify the listener belongs to this artifact, restore one managed instance, and confirm both workflow readiness and the proxied endpoint. Do not switch ports or add duplicate workflows to hide the conflict.
