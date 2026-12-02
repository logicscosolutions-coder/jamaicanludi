BEGIN;
ALTER TABLE loodie_milestone_awards ADD COLUMN IF NOT EXISTS announcement_seen_at timestamptz;
-- Existing awards are history, not pending notifications.
UPDATE loodie_milestone_awards SET announcement_seen_at = earned_at WHERE announcement_seen_at IS NULL;
COMMIT;
