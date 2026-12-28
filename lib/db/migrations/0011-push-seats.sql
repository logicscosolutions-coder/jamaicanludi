CREATE TABLE IF NOT EXISTS loodie_push_seats (
  game text NOT NULL,
  code text NOT NULL,
  player_id text NOT NULL,
  token text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT loodie_push_seats_game_code_player_id_pk PRIMARY KEY (game, code, player_id)
);
