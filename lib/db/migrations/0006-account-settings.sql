CREATE TABLE IF NOT EXISTS loodie_account_settings (
  user_id text PRIMARY KEY,
  milestone_messages_enabled boolean NOT NULL DEFAULT true
);
