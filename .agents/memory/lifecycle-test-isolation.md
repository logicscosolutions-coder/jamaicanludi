---
name: Lifecycle test isolation
description: A Node test mock cleanup trap in the React lifecycle regression harness.
---

Mock a given global property once per test, rather than repeatedly replacing it for successive interactions.

**Why:** Repeated property mocks of the same browser global caused this environment's Node test runner to hang during teardown even after all assertions finished. A single mock per test eliminated the hang.

**How to apply:** Set up browser globals when mounting the fixture, then mutate the mock's contents or reuse it for subsequent actions. Define absent globals before using property mocks.
