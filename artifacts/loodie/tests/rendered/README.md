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

Coverage includes non-default ownership at 2/4/6/10 players, every piece and all five lane cells,
corner/birth/Heaven surfaces, swatches and player rows, unavailable/selected/pending controls,
successful changes and conflict recovery, an actual remote poll, starting and host rematching,
and phone label containment, full accessible names, high-contrast board label ink and touch sizes.
Failure screenshots and traces go under ignored `generated-artifacts/loodie-browser`.
