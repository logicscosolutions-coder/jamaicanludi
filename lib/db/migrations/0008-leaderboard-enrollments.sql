CREATE TABLE IF NOT EXISTS loodie_leaderboard_enrollments (
  user_id text PRIMARY KEY,
  alias text NOT NULL,
  adult_confirmed boolean NOT NULL
    CONSTRAINT loodie_leaderboard_enrollments_adult_confirmed_check CHECK (adult_confirmed = true),
  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_leaderboard_alias
  ON loodie_leaderboard_enrollments (alias);
