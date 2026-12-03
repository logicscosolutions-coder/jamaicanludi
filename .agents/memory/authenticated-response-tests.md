---
name: Authenticated response-delay tests
description: Clerk session and request-order pitfalls in privacy UI regressions
---

Delay the delivery of a real authorized response, not an unauthenticated replay,
when testing whether an old private result can return after a lifecycle change.

**Why:** In this environment, Playwright API replay returned 401 with copied
browser cookies even while the page's own fetch returned 200. Supplying that
same browser session's real bearer token authenticated the replay without
replacing application authentication. Expo browser requests must also stay on
the Expo origin; a direct web-origin fetch can fail at the browser boundary.

**How to apply:** Use real development Clerk identities and real session tokens.
Wait for Clerk readiness again after full navigation. For post-revocation
assertions, match requests started after the consent write completed, not merely
the next response: an earlier in-flight read may legitimately hold the old
projection while the UI correctly discards it. Exercise Expo's AppState listener
through its web renderer without claiming native OS suspension was verified.

For in-memory account-transition regressions, use Clerk's supported sign-out
completion callback rather than a redirect URL, and assert that a document
sentinel survives both sign-out and the following sign-in.

**Why:** The Expo provider does not supply SPA navigation callbacks. Redirecting
after sign-out can reload the document and discard the entire client, hiding
regressions in account-scoped query cleanup.

**How to apply:** Keep real session revocation; suppress only the default
navigation in the test and fail the regression if the document is replaced.

React Native Web's Switch attaches its test ID to a wrapper rather than the
checkbox input. Assert and click the accessible switch role and label, not the
test-ID wrapper, when sharing UI checks between web and Expo.

**Why:** Playwright's checked-state assertions reject the role-less wrapper even
when the rendered switch is correct. This is a renderer difference, not a
preference-persistence failure.

**How to apply:** Use role/name selectors for native controls and put short,
explicit timeouts on network waits so a wrong request predicate reports its own
failure rather than exhausting the entire multi-session journey.
