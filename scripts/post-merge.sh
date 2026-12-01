#!/bin/bash
set -e
pnpm install --frozen-lockfile
node lib/db/scripts/migrate-records.mjs
node lib/db/scripts/migrate-feedback.mjs
node lib/db/scripts/migrate-release.mjs
pnpm run typecheck:libs
