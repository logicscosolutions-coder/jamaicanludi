# Guided practice browser regressions

Run against the managed Jamaican Ludi web workflow (root preview path):

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)" pnpm --filter @workspace/loodie test:guide:ui --workers=2
pnpm --filter @workspace/loodie test:rendered:types
```

If Chromium is not supplied, install it once with
`pnpm --filter @workspace/loodie exec playwright install chromium` and omit the
executable-path variable. Set `LUDI_TEST_BASE_URL` to a running preview if needed;
the default is the shared local proxy. This suite does not launch a second server.

The real demo, engine, controls, CSS and SVG run at 320×568, 390×844 and 1280×900.
Phones use touch input. Tests select actual pieces and tap gold destinations
(never forced clicks, synthetic events, engine calls, or the optional move list).
Hit testing checks that scrolled destinations are not covered by guide controls.

Coverage:
- All six lessons, fixed guide dice, consumed dice, capture, block and Heaven.
- Cancel selection, restart and skip with a selection active at three intermediate
  stages, including partially used dice and the last lesson.
- Completion returns to paused ordinary practice and resumes random-engine rolls.
- Every board size, cancelled reset, disabled size controls during lessons, and
  restoration of an expanded ordinary board after the classic-board guide.
- Existing saves with unused dice remain byte-for-byte unchanged through lessons,
  restart, return and reload.
- Every test blocks and records online room/Quick Match mutations, then asserts
  none were attempted. No real room or database fixtures are created.

Each test gets an isolated browser context and local storage. For deterministic
random-practice assertions only, two queued Web Crypto samples are supplied;
the production engine must consume them and render the resulting 2 and 5 rather
than the guide's fixed 6 and 3. All other entropy remains real.
Failures retain screenshots/traces under ignored `generated-artifacts/loodie-guide`.
