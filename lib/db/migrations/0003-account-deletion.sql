BEGIN;
CREATE TABLE IF NOT EXISTS loodie_deleted_accounts (
  account_hash text PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
