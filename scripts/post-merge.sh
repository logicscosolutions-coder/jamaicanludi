#!/bin/bash
set -e
pnpm install --frozen-lockfile
node lib/db/scripts/migrate-records.mjs
pnpm run typecheck:libs
