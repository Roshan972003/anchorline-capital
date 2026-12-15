CREATE TABLE IF NOT EXISTS family_allocations (
  id text PRIMARY KEY, name text NOT NULL, share numeric NOT NULL CHECK (share > 0 AND share <= 1), assumed boolean NOT NULL
);
INSERT INTO family_allocations VALUES ('representative','Representative family',1.0/14,true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS dashboard_users (
  email text PRIMARY KEY CHECK (email = lower(email)), role text NOT NULL CHECK (role IN ('investment','owner','family','reviewer')),
  family_id text REFERENCES family_allocations(id),
  CHECK ((role = 'family') = (family_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS oauth_tokens (
  mailbox text PRIMARY KEY, ciphertext text NOT NULL, connected_at timestamptz NOT NULL DEFAULT now(), refreshed_at timestamptz
);
CREATE TABLE IF NOT EXISTS oauth_states (
  id text PRIMARY KEY, purpose text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS news (
  id text NOT NULL, content_hash text NOT NULL, source text NOT NULL, headline text NOT NULL, body text NOT NULL,
  url text NOT NULL, published_at timestamptz NOT NULL, symbols text[] NOT NULL, metadata jsonb NOT NULL DEFAULT '{}',
  analysis_status text NOT NULL DEFAULT 'pending', PRIMARY KEY(id, content_hash)
);
CREATE TABLE IF NOT EXISTS policy_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, settings jsonb NOT NULL,
  origin text UNIQUE NOT NULL, effective_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO policy_versions (settings,origin)
VALUES ('{"reservePct":25,"positionPct":4,"confidenceMin":80,"maxPositions":6,"stopPct":2,"profitPct":3,"drawdownPct":5,"paused":false}','defaults')
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS signals (
  id text PRIMARY KEY, news_id text NOT NULL, content_hash text NOT NULL, symbol text NOT NULL, detail jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (news_id, content_hash) REFERENCES news(id, content_hash)
);
CREATE TABLE IF NOT EXISTS decisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, signal_id text REFERENCES signals(id), symbol text,
  policy_id bigint REFERENCES policy_versions(id), accepted boolean NOT NULL, reason text NOT NULL, evidence jsonb,
  decided_at timestamptz NOT NULL DEFAULT now(), dedupe_key text UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS order_intents (
  client_id text PRIMARY KEY, signal_id text REFERENCES signals(id), symbol text NOT NULL,
  side text NOT NULL CHECK (side IN ('buy','sell')), request jsonb NOT NULL, reason text NOT NULL,
  deadline timestamptz NOT NULL, trade_id text REFERENCES order_intents(client_id), created_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'unknown', CONSTRAINT entry_once UNIQUE (signal_id)
);
CREATE TABLE IF NOT EXISTS broker_orders (
  id text PRIMARY KEY, client_id text UNIQUE NOT NULL, symbol text NOT NULL,
  state text NOT NULL, changed_at timestamptz NOT NULL, raw jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS fills (
  id text PRIMARY KEY, broker_order_id text NOT NULL, symbol text NOT NULL, side text NOT NULL,
  qty numeric NOT NULL, price numeric NOT NULL, filled_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS broker_positions (
  symbol text PRIMARY KEY, qty numeric NOT NULL, raw jsonb NOT NULL, observed_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshots (
  recorded_at timestamptz PRIMARY KEY, ny_session date NOT NULL, equity numeric NOT NULL, cash numeric NOT NULL,
  unrealized numeric NOT NULL, exposure numeric NOT NULL, broker_id text NOT NULL, compliance jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS outcomes (
  trade_id text PRIMARY KEY REFERENCES order_intents(client_id), symbol text NOT NULL, bought_at timestamptz NOT NULL,
  closed_at timestamptz NOT NULL, deadline timestamptz NOT NULL, pnl numeric NOT NULL, basis numeric NOT NULL,
  source text NOT NULL, outcome jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS source_learning (
  trade_id text PRIMARY KEY REFERENCES outcomes(trade_id), source text NOT NULL, evaluated_at timestamptz NOT NULL DEFAULT now(),
  accurate boolean NOT NULL, aligned boolean NOT NULL, samples integer NOT NULL, credibility numeric NOT NULL,
  utility numeric NOT NULL, detail jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS incoming_mail (
  id text PRIMARY KEY, fingerprint text UNIQUE, sender text, subject text, received_at timestamptz NOT NULL,
  status text NOT NULL, reason text NOT NULL
);
CREATE TABLE IF NOT EXISTS outgoing_mail (
  id text PRIMARY KEY, gmail_id text, recipient text NOT NULL, subject text NOT NULL, plain text NOT NULL,
  status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ai_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recorded_at timestamptz NOT NULL DEFAULT now(), model text NOT NULL,
  input_tokens integer, output_tokens integer, usd numeric, success boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS job_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz, status text NOT NULL DEFAULT 'running', detail text
);
CREATE TABLE IF NOT EXISTS audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL,
  detail jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS fills_order_time ON fills(broker_order_id, filled_at);
CREATE INDEX IF NOT EXISTS jobs_recent ON job_runs(name, started_at DESC);
CREATE INDEX IF NOT EXISTS news_ready ON news(analysis_status, published_at DESC);
CREATE INDEX IF NOT EXISTS decisions_recent ON decisions(decided_at DESC);
