#!/bin/bash
set -e
pnpm install --frozen-lockfile
node lib/db/scripts/migrate-records.mjs
node lib/db/scripts/migrate-feedback.mjs
pnpm run typecheck:libs
