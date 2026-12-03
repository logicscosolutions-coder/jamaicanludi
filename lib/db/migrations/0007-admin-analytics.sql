CREATE TABLE IF NOT EXISTS loodie_player_profiles (
  user_id text PRIMARY KEY,
  age_band text NOT NULL CHECK (age_band IN ('18_24','25_34','35_44','45_54','55_64','65_plus')),
  country text,
  gender text,
  usage_consent boolean NOT NULL DEFAULT false,
  consent_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS loodie_analytics_presence (
  token text PRIMARY KEY,
  room_code text NOT NULL,
  status text NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS loodie_analytics_presence_seen ON loodie_analytics_presence (seen_at);
CREATE TABLE IF NOT EXISTS loodie_analytics_player_days (
  user_id text NOT NULL,
  day date NOT NULL,
  moves integer NOT NULL DEFAULT 0 CHECK (moves >= 0),
  last_played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS loodie_analytics_days_day ON loodie_analytics_player_days (day);
CREATE TABLE IF NOT EXISTS loodie_store_download_days (
  platform text NOT NULL CHECK (platform IN ('apple','google')),
  day date NOT NULL,
  first_time_downloads integer NOT NULL CHECK (first_time_downloads >= 0),
  redownloads integer NOT NULL CHECK (redownloads >= 0),
  source_label text NOT NULL,
  report_time_zone text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (platform, day)
);
CREATE TABLE IF NOT EXISTS loodie_analytics_metadata (
  key text PRIMARY KEY,
  enabled_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO loodie_analytics_metadata (key) VALUES ('tracking_since') ON CONFLICT DO NOTHING;
