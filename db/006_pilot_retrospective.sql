CREATE TABLE IF NOT EXISTS pilot_retrospective (
  session_date date PRIMARY KEY,
  cutoff timestamptz NOT NULL,
  collected_at timestamptz NOT NULL DEFAULT now(),
  evidence jsonb NOT NULL
);
