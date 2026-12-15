CREATE TABLE IF NOT EXISTS executive_briefs (
  facts_key text PRIMARY KEY,
  focus text NOT NULL CHECK (focus IN ('capital','activity','risk')),
  written_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS executive_brief_attempts (
  session_date date PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 2),
  attempted_at timestamptz NOT NULL DEFAULT now()
);
