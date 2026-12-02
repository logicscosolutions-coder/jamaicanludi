BEGIN;
CREATE TABLE IF NOT EXISTS loodie_milestone_moves (
  id text PRIMARY KEY,
  round_id text NOT NULL REFERENCES loodie_game_rounds(id) ON DELETE CASCADE,
  user_id text NOT NULL
);
CREATE INDEX IF NOT EXISTS loodie_milestone_move_owner ON loodie_milestone_moves(user_id);
CREATE TABLE IF NOT EXISTS loodie_milestone_days (
  user_id text NOT NULL,
  day date NOT NULL,
  moves integer NOT NULL DEFAULT 0,
  kills integer NOT NULL DEFAULT 0,
  blocks integer NOT NULL DEFAULT 0,
  heaven integer NOT NULL DEFAULT 0,
  first_at timestamptz NOT NULL,
  PRIMARY KEY(user_id, day)
);
CREATE TABLE IF NOT EXISTS loodie_milestone_awards (
  user_id text NOT NULL,
  milestone_id text NOT NULL,
  earned_at timestamptz NOT NULL,
  PRIMARY KEY(user_id, milestone_id)
);
COMMIT;
