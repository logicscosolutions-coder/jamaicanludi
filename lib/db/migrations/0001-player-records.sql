BEGIN;
ALTER TABLE loodie_rooms ADD COLUMN IF NOT EXISTS record_round_id text;
CREATE TABLE IF NOT EXISTS loodie_seat_accounts (
  room_code text NOT NULL REFERENCES loodie_rooms(code) ON DELETE CASCADE,
  player_id text NOT NULL,
  user_id text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_code, player_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_seat_account_per_room ON loodie_seat_accounts (room_code, user_id);
CREATE TABLE IF NOT EXISTS loodie_game_rounds (
  id text PRIMARY KEY,
  room_code text NOT NULL,
  player_count integer NOT NULL,
  has_cpu boolean NOT NULL,
  finished boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE TABLE IF NOT EXISTS loodie_round_results (
  round_id text NOT NULL REFERENCES loodie_game_rounds(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  user_id text,
  display_name text NOT NULL,
  color text NOT NULL,
  place integer,
  finish_kind text NOT NULL DEFAULT 'unfinished',
  secured_at timestamptz,
  PRIMARY KEY (round_id, player_id)
);
CREATE INDEX IF NOT EXISTS loodie_results_owner ON loodie_round_results (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_one_account_result_per_round ON loodie_round_results (round_id, user_id);
COMMIT;
