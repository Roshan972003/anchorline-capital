# Anchorline Capital — submission

AI with Mihirr Sose, Term 2 end-term build: the news-driven paper-trading pilot.

## Links
- Production dashboard: https://anchorline-capital-iota.vercel.app/assessment
- GitHub: https://github.com/Roshan972003/anchorline-capital
- Operational mailbox (sends reports, receives policy changes): the team's school-issued Gmail account, configured privately and given to faculty through the submission form.
- Faculty report recipient: the faculty squad address stated in the assignment brief, configured privately as `FACULTY_EMAIL`.

No credentials are in this repository. The Alpaca Paper key pair is supplied through the faculty form, not here.

## Access
- No sign-in is needed. Open the dashboard link and choose a view in the sidebar: **Investment Head** (Karthik), **Owner** (Mr Anand), **Family Representative**, **Signal intelligence**, **Pilot scorecard**.
- Public pages are read-only and expose no mail, sender addresses, tokens or controls. The family view is an illustrative equal share across 14 families, because per-family allocations were not provided.
- The protected console (`/console`) uses Google sign-in for the Super Admin only. It holds the policy editor, order ledgers, provider checks and CSV exports.

## Architecture
Next.js on Vercel; Neon PostgreSQL as the system of record; Alpaca Paper for orders and broker records (paper host only); Alpaca News and SEC EDGAR for discovery; Gemini for batched evidence analysis, with deterministic TypeScript for sizing, risk and exits; Gmail API for reports and policy intake; QStash calling one authenticated scheduler endpoint every five minutes. Entries and exits are keyed by deterministic order IDs, advisory locks and signed-delivery replay protection.

## Implemented requirements
- $100,000 Alpaca Paper portfolio, no real money.
- Autonomous operation across US sessions, December 14–18.
- Entries only from a specific news or filing event, with a written reason and source link per trade.
- Maximum 10% single-stock exposure, positive cash and a cash reserve.
- Exit within three trading days; exits start 40 minutes before the deadline and are retried. If a halt or outage leaves a position open past the December 18 close, exit-only recovery continues on the next session, new entries stay disabled, and the exit is logged as a post-pilot recovery and compliance breach. It is not counted as a within-pilot completed trade.
- Source credibility updated only from closed trades.
- Authenticated faculty policy emails: exact sender, DKIM evidence, validation, versioning, deduplication.
- Daily pre-open faculty report, including quiet-day explanations.
- Three stakeholder dashboards, daily model operating costs, five-day timeline and scorecard.
- Requirement-by-requirement evidence: [ASSIGNMENT_COMPLIANCE.md](ASSIGNMENT_COMPLIANCE.md).

## Verified on production (December 15)
- Paper execution armed; account active at $100,000 cash and equity; QStash running every five minutes with signed deliveries and reconciliations recorded in Neon.
- Alpaca News and SEC ingestion running; evidence verification and abstentions recorded with reasons.
- All dashboard views reachable anonymously, including light theme and mobile width.
- 21 of 21 unit tests and 10 of 10 isolated PostgreSQL integration tests passed.

## December 15 session audit (production records)
238 wire articles collected (220 symbols), 116 filtered before analysis, 121 abstained, 1 candidate. 31 Gemini calls (about $0.056 at list price, 7 failed on output format and were retried). 15 verified signals; 0 qualified entries: the one candidate was rejected by the asset-name guard (the issuer in the release was not the tagged security) and the liquidity gate. 0 order intents, orders, fills, positions or completed trades; equity stayed $100,000.00. Scheduler: 288 of 288 deliveries OK; 6 news runs failed on Gemini output format and 17 inbox runs on Gmail connection timeouts, all retried successfully. Details are in STATUS.md.

## December 16 final release
The final release adds the entry-rule and SEC-fallback fixes described in STATUS.md, with a date-independent integration test. Test results: 22 of 22 unit and 11 of 11 isolated PostgreSQL tests; production build and secret scan clean.

## December 16 pipeline corrections
Business Wire category-page links were silently dropping most large-company releases; the entry gate was a keyword list; one malformed model result could discard a batch. Corrected with structured event labels, a labelled Alpaca News copy tier for unreadable wires (can be disabled with one setting), and split-batch recovery. Details and the offline replay are in STATUS.md. Tests: 24 of 24 unit, 12 of 12 isolated PostgreSQL.

## Pending pilot outcomes
Not yet observed and not claimed: twenty completed round trips, the first genuine faculty report, a faculty-authored policy email, final December 18 exits and final performance. Completed trades are counted only from reconciled broker fills.

## December 14 disclosure
December 14 was a missed live session: the system was not trading-enabled that day. The scorecard records this. The December 14 retrospective is a separate archive of historical news, filings and quotes with a fixed evaluation cutoff. It contains no simulated fills, returns or learning, and is kept apart from real trades.

## Deadline note
The brief states December 13 EoD. The submission deadline communicated to the team was December 15 midnight IST. Both are recorded.

## Known limitations
- PR Newswire returns HTTP 403 to the serverless host (57 of 65 unverifiable abstentions on December 15, including an FDA approval); access restrictions are not bypassed, and SEC filings for those issuers are now checked first.
- Zero trades on December 15 was not forced; the brief allows a quiet day with a written report, but twenty completed trades by December 18 may not be reached.
- Only about one in five fetched articles passes the evidence rules; low trade counts on quiet days are expected.
- Model costs are list-price estimates from measured tokens; platform invoices are not included.
- No benchmark comparison, because no aligned index series is available.
- A position stranded by a halt or outage past the pilot is retried only when the next trading session opens.
