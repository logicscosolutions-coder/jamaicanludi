# Milestone client lifecycle checks

From the workspace root:

```sh
pnpm --filter @workspace/loodie test:milestones
```

This single command tests **both** clients. It needs the workspace dependencies,
but no running server, browser, database, credentials or phone.

The suite compiles the production hooks and room screens in memory and mounts
them with each client's matching React/test-renderer version. Unknown imports
fail explicitly. Auth, HTTP mutations, query cache writes and presentation-only
components are controlled test boundaries; the milestone hooks and room action
callbacks are not mocked. Deferred move promises allow account, room and
foreground changes before responses settle. Web tests dispatch the screen's
real visibility listener; mobile tests inject `useDevice().active`, the value
the device provider derives from native `AppState`.

Coverage includes account switches and sign-out, leaving and returning to a
room/account before a delayed response, background/foreground transitions,
ID-plus-timestamp deduplication, dismissal, 6500ms expiry, old timer cleanup,
unmounts, muting and re-enabling messages during a pending response,
move-only delivery and stripping announcements from query cache
writes. Historical poll data is never used as an announcement source.

These are deterministic React lifecycle checks, not Clerk sign-in integration
tests or physical-device AppState checks. Existing server receipt/resume/reload
coverage remains in `artifacts/api-server/tests/accomplishments.test.ts`.
React currently emits its standard test-renderer deprecation warning; assertions
still exercise real hook scheduling, effects and cleanup without browser timing.
