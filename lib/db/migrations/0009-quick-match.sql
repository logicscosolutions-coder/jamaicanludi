BEGIN;
CREATE TABLE IF NOT EXISTS loodie_quick_entries (
  identity text PRIMARY KEY,
  user_id text,
  actor_key text NOT NULL,
  room_code text NOT NULL REFERENCES loodie_rooms(code) ON DELETE CASCADE,
  player_id text NOT NULL,
  lease_until timestamptz NOT NULL,
  mute_all boolean NOT NULL DEFAULT false,
  last_message_at timestamptz,
  last_report_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_quick_account ON loodie_quick_entries(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS loodie_quick_player ON loodie_quick_entries(player_id);
CREATE INDEX IF NOT EXISTS loodie_quick_room ON loodie_quick_entries(room_code);
CREATE TABLE IF NOT EXISTS loodie_quick_messages (
  id text PRIMARY KEY,
  room_code text NOT NULL REFERENCES loodie_rooms(code) ON DELETE CASCADE,
  sender_key text NOT NULL,
  player_id text NOT NULL,
  alias text NOT NULL,
  avatar_id text NOT NULL,
  preset_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS loodie_quick_messages_room_time ON loodie_quick_messages(room_code, created_at);
CREATE TABLE IF NOT EXISTS loodie_quick_relations (
  viewer_key text NOT NULL,
  subject_key text NOT NULL,
  muted boolean NOT NULL DEFAULT false,
  blocked boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (viewer_key, subject_key)
);
CREATE TABLE IF NOT EXISTS loodie_quick_reports (
  id text PRIMARY KEY,
  reporter_key text NOT NULL,
  target_key text NOT NULL,
  reporter_alias text NOT NULL,
  target_alias text NOT NULL,
  reason text NOT NULL,
  evidence jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS loodie_quick_reports_time ON loodie_quick_reports(created_at);
CREATE TABLE IF NOT EXISTS loodie_quick_limits (
  actor_key text PRIMARY KEY,
  last_join_at timestamptz,
  last_message_at timestamptz,
  last_report_at timestamptz,
  updated_at timestamptz NOT NULL
);
COMMIT;
