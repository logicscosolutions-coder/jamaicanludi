#!/bin/bash
set -e
pnpm install --frozen-lockfile
node lib/db/scripts/migrate-records.mjs
node lib/db/scripts/migrate-feedback.mjs
node lib/db/scripts/migrate-release.mjs
node lib/db/scripts/migrate-accomplishments.mjs
node lib/db/scripts/migrate-accomplishment-sharing.mjs
node lib/db/scripts/migrate-account-settings.mjs
node lib/db/scripts/migrate-admin-analytics.mjs
node lib/db/scripts/migrate-leaderboards.mjs
node lib/db/scripts/migrate-draft-progress.mjs
node lib/db/scripts/migrate-quick-match.mjs
node lib/db/scripts/migrate-store-imports.mjs
node lib/db/scripts/migrate-push.mjs
pnpm run typecheck:libs
