BEGIN;
CREATE TABLE IF NOT EXISTS loodie_accomplishment_sharing (
  room_code text NOT NULL,
  user_id text NOT NULL,
  player_id text NOT NULL,
  PRIMARY KEY (room_code, user_id),
  FOREIGN KEY (room_code, player_id) REFERENCES loodie_seat_accounts(room_code, player_id) ON DELETE CASCADE
);
COMMIT;
