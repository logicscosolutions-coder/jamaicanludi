CREATE TABLE IF NOT EXISTS loodie_draft_game_rounds (
  id text PRIMARY KEY,
  room_code text NOT NULL,
  finished boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS loodie_draft_round_room ON loodie_draft_game_rounds (room_code);

CREATE TABLE IF NOT EXISTS loodie_draft_round_results (
  round_id text NOT NULL REFERENCES loodie_draft_game_rounds(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  user_id text,
  display_name text NOT NULL,
  side text NOT NULL,
  result text NOT NULL DEFAULT 'unfinished',
  secured_at timestamptz,
  PRIMARY KEY (round_id, player_id)
);
CREATE INDEX IF NOT EXISTS loodie_draft_results_owner ON loodie_draft_round_results (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_draft_one_account_result_per_round
  ON loodie_draft_round_results (round_id, user_id);

CREATE TABLE IF NOT EXISTS loodie_draft_milestone_actions (
  id text PRIMARY KEY,
  round_id text NOT NULL REFERENCES loodie_draft_game_rounds(id) ON DELETE CASCADE,
  user_id text NOT NULL
);
CREATE INDEX IF NOT EXISTS loodie_draft_milestone_action_owner ON loodie_draft_milestone_actions (user_id);

CREATE TABLE IF NOT EXISTS loodie_draft_milestone_days (
  user_id text NOT NULL,
  day date NOT NULL,
  moves integer NOT NULL DEFAULT 0,
  captures integer NOT NULL DEFAULT 0,
  kings integer NOT NULL DEFAULT 0,
  first_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS loodie_draft_milestone_awards (
  user_id text NOT NULL,
  milestone_id text NOT NULL,
  earned_at timestamptz NOT NULL,
  announcement_seen_at timestamptz,
  PRIMARY KEY (user_id, milestone_id)
);

CREATE TABLE IF NOT EXISTS loodie_draft_leaderboard_enrollments (
  user_id text PRIMARY KEY,
  alias text NOT NULL,
  adult_confirmed boolean NOT NULL DEFAULT true
    CONSTRAINT loodie_draft_leaderboard_adult_confirmed_check CHECK (adult_confirmed = true),
  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_draft_leaderboard_alias
  ON loodie_draft_leaderboard_enrollments (alias);
