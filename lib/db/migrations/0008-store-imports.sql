ALTER TABLE loodie_store_download_days ADD COLUMN IF NOT EXISTS source_report_id text;
ALTER TABLE loodie_store_download_days ADD COLUMN IF NOT EXISTS report_digest text;
ALTER TABLE loodie_store_download_days ADD COLUMN IF NOT EXISTS import_method text NOT NULL DEFAULT 'manual';
CREATE TABLE IF NOT EXISTS loodie_store_import_state (
  platform text PRIMARY KEY CHECK (platform IN ('apple', 'google')),
  status text NOT NULL CHECK (status IN ('scheduled', 'waiting', 'error')),
  message text NOT NULL,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  next_attempt_at timestamptz
);
