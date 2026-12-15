CREATE TABLE IF NOT EXISTS scheduler_deliveries (
  event_id text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
