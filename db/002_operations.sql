ALTER TABLE outgoing_mail ADD COLUMN IF NOT EXISTS reply_to text;
CREATE TABLE IF NOT EXISTS market_sessions (
  session_date date PRIMARY KEY,
  open_local text NOT NULL,
  close_local text NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE news ADD COLUMN IF NOT EXISTS observed_at timestamptz NOT NULL DEFAULT now();
