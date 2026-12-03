# Rendered colour regressions

Run against the managed Jamaican Ludi web workflow (root preview path):

```sh
pnpm --filter @workspace/loodie test:rendered
pnpm --filter @workspace/loodie test:rendered:types
```

Install Chromium once with `pnpm --filter @workspace/loodie exec playwright install chromium`.
Where Chromium is already provided, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its path instead.
Set `LUDI_TEST_BASE_URL` to use a different running preview; the default uses the shared local proxy.
The suite does not start another web server.

These tests load the real application, React Query polling/mutations, CSS and SVG in Chromium at
390 × 844. Only the PAINT room HTTP responses are intercepted, using isolated in-memory engine
fixtures. No database records, guest cookies, external services or saved games are changed.
They are rendered client regressions, not server locking/concurrency tests.

Coverage includes non-default ownership at 2/4/5/6 players, every piece and all five lane cells,
corner/birth/Heaven surfaces, swatches and player rows, unavailable/selected/pending controls,
successful changes and conflict recovery, an actual remote poll, starting and host rematching,
and phone label containment, full accessible names, high-contrast board label ink and touch sizes.
Failure screenshots and traces go under ignored `generated-artifacts/loodie-browser`.

`identifiers.spec.ts` checks the optional player-symbol setting at 2/3/4/5/6 players and
read-only legacy 8/10-player snapshots. Independent expectations cover all ten colour-symbol
pairs across the picker, player rows, four numbered pieces, corner, birth square, all five
lane cells and Heaven. It verifies unchanged geometry and owner fills, accessible symbol
names, keyboard toggling, phone layout, local/remote colour changes, legacy aliases,
reload/start/rematch persistence and blocked-storage behaviour. The six-player phone board
is also captured as `six-player-symbols.png` in its ignored test output directory.
## Browser-local corner preference

Run only the preference controls and persistence regressions with:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)" pnpm --filter @workspace/loodie test:preferences:ui --workers=2
```

`color-preference.spec.ts` is also included in `test:rendered`. It covers Home create/join modes,
save/reload, **No preference** removal/reload, first entry through a direct invite, real two-page
same-origin storage events in both directions (including removal), and visible read/write/remove
failure warnings on both Home and the invite form. Storage failures affect only the preference key;
write failures keep the visit's selection but reload restores the previous persisted value.

Each test uses a new browser context. The invite is a read-only, unseated in-memory room; all API
requests are intercepted and any non-GET request fails the test. Cookie identity and unrelated
practice/shortcut/nickname bytes are checked after every test. The practice bytes are deliberately
opaque sentinels: these tests do not load, restore, play or rewrite a practice game. No login,
database or real room membership is required. This suite does not retest board geometry or server
seat-claim locking.
