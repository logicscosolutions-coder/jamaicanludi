BEGIN;
CREATE TABLE IF NOT EXISTS loodie_feedback (
  id text PRIMARY KEY,
  submitter_hash text NOT NULL,
  submission_id text NOT NULL,
  rating text NOT NULL CHECK (rating IN ('up', 'down')),
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
  submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_feedback_replay ON loodie_feedback (submission_id);
CREATE INDEX IF NOT EXISTS loodie_feedback_newest ON loodie_feedback (submitted_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS loodie_feedback_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count integer NOT NULL CHECK (count > 0)
);
CREATE INDEX IF NOT EXISTS loodie_feedback_limit_expiry ON loodie_feedback_limits (window_start);
COMMIT;
