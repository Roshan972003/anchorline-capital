# Architecture decisions

- Use PostgreSQL as the durable ledger and a direct PostgreSQL session for advisory locks. Reserve broker intents before side effects and reconcile by deterministic client order ID.
- Count the entry session as trading day one and cap pilot exposure at the last available pilot exit session. Use the broker calendar for both.
- Google dashboard identity and dedicated operational Gmail each have a separate OAuth client. Store Gmail refresh credentials with authenticated encryption.
- Dashboard palette uses deep navy, graphite and restrained green/red. A session ledger and measurable pilot scorecard organize the Investment Head view. Owner and family views narrow the data they load at the server.
- Use regular-session DAY limit buys. Some Alpaca accounts require additional IOC entitlement, so cancel aging DAY buys on the first eligible heartbeat. DAY market exits retain the broker's order while working.
- Require an observed $100,000 cash-and-equity baseline, a stable account ID, matching fills and positions, and a known exposure book for autonomous entries. Use separately accounted broker positions and fill events for realized and unrealized P&L.
- Authenticate inbound policy with Gmail's receiving-domain metadata and independent, full-body, aligned DKIM verification. Bind a signed Message-ID to a single policy application. Persist acknowledgments in the same transaction as policy changes.
- Prefer conservative defaults of 25% reserve, 4% target position size, six positions, 80% minimum confidence, 2% stop, 3% take profit, and 5% peak drawdown pause. Use bounded source credibility and hypothesis utility estimates separately.
- Use running cloud locks for the scheduler and each lane. The inbox and order reservation share a transaction lock at the point where either applies a policy or approves an entry.
- Use the webpack-backed Next production build so local validation works without Turbopack's port-binding dependency.
- Use the production-only Vercel Marketplace Neon Free resource in Northern Virginia. Use its unpooled connection so session locks survive across multiple statements, and verify the server certificate on remote PostgreSQL connections.
- Use Gemini 3.5 Flash-Lite by default for structured extraction at the pilot's volume. Keep the model and billed input/output rates configurable. [Google model reference](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)
- Give Gemini the publisher text and feed headline so it can quote the exact source even when the feed paraphrases it. A trade still requires a supported company-specific event, broker issuer identity, freshness, and deterministic risk checks.
- Run the scheduled report renderer with delivery disabled during readiness checks. Persist only its status and counts in job telemetry.
- Estimate the configured Gemini 3.5 Flash-Lite model at standard paid-tier list prices unless explicitly overridden. Label the output as an estimate and keep platform billing separate. [Google pricing](https://aistudio.google.com/docs/pricing#gemini-3-5-flash-lite)
- Reuse the broker snapshot and fill ledger for the three persona views. The Family Representative shows only an illustrative one-fourteenth projection in public.
- Cache a Gemini-selected focus for the executive brief. Compose every numeric sentence from the stored broker facts and fall back to a deterministic brief when the cache is stale.
- Reuse the authenticated policy write for emergency pause, including its origin and stale-version checks. Export only sanitized audit event names and timestamps.
