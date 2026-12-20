# Status

## December 15 production checkpoint

**Alpaca Paper is armed.** The owner authorized activation on December 15. The 6:15 PM IST QStash job observed enabled execution and reconciled $100,000 equity and cash with no positions or orders. Session and risk gates remain active. The pilot runs December 14–18, 2026 on US exchange sessions. December 14 was missed. See [READINESS.md](READINESS.md) for the assignment scorecard.

- Alpaca Paper returned an active USD account with $100,000 cash and equity, zero orders and positions, and the next opening at 8 PM IST on December 15. AAPL returned a genuine prior regular-session two-sided quote at 3:59:59 PM New York time on December 14 and a positive-volume prior bar. The pre-open snapshot lacked a usable two-sided quote. Neon holds the five December 14–18 Alpaca sessions, each 09:30–16:00 New York time.
- Production ingested 16 Alpaca News observations and executed a `gemini-3.5-flash-lite` evidence batch on four publisher pages. One NDAQ excerpt matched the publisher exactly. The strategy recorded an abstention because the verified update did not support an entry. Two malformed model claims and one blocked publisher page yielded no entries.
- SEC ingestion fetched and persisted a genuine Apple Form 8-K from November 9 as stale. No qualifying recent filing was returned by the initial runs.
- The school account signed in to the Super Admin dashboard and granted separate Gmail access. Forced access-token refresh succeeded and exactly one controlled test report was sent. No faculty or daily delivery was recorded. The real 5:20 PM IST scheduled inbox poll used the assignment scope and returned zero matches.
- The unpaused QStash schedule runs every five minutes in Vercel. Production Neon contains signed delivery receipts, subjob results, account reconciliations and broker snapshots. At 5:40 PM IST the regular delivery scanned 12 Alpaca News observations, checked two SEC issuers, reconciled the paper account, and polled the scoped Gmail inbox. Neon had 62 signed deliveries, 21 broker snapshots, zero order intents and fills, and zero ordinary email sends. The regular report lane waits for the pre-open window. The signed production preview used the actual calendar and rendered the quiet-day brief as of 7:55 PM IST with delivery disabled.
- All three public assessment routes returned HTTP 200. The family view is an illustrative equal share. The protected console contains operational controls and private mailbox details.

## Verification and next action

The release checks cover 20 safety tests and nine isolated PostgreSQL tests. The lifecycle fixture starts at news ingestion, runs an exact publisher evidence and Gemini response fixture, and continues through risk sizing, a lost broker response, partial fills, an exit, and source learning. Other fixtures exercise Gmail sender verification, policy application and deduplication, report timing/rendering/deduplication, and signed scheduler replay.

Keep the existing QStash schedule and broker reconciliation running. The opening job may only submit at or after 8:05 PM IST and needs a qualifying event, a fresh regular-session quote and all risk gates. Production fills, exits, learning and faculty delivery still require authorized pilot activity. The historical `sec` and no-send `report-preview` probes are available. The prior controlled email test is complete.

- [Public assessment](https://anchorline-capital-iota.vercel.app/assessment)
- [Public GitHub repository](https://github.com/Roshan972003/anchorline-capital)

## Investment platform release

- The public Investment Head, Owner and Family Representative views share the Anchorline workspace and retain separate scope. The public [pilot assessment centre](https://anchorline-capital-iota.vercel.app/assessment/scorecard) reports actual observations and sanitized aggregate email status.
- The protected console retains the existing policy editor and provider checks. It adds searchable market research and order ledgers, correlated fills, pending exposure, policy differences, a rapid pause, job history and the report archive. Audit CSV exports omit private event payloads.
- The Owner brief can use one cached Gemini priority for current public broker facts, with strictly templated numerical sentences. It uses a ledger summary when a current model selection is unavailable. The research and portfolio pages do not invoke the model on user visits.
- [ASSIGNMENT_COMPLIANCE.md](ASSIGNMENT_COMPLIANCE.md) distinguishes production verification from fixtures, authorization gates and pilot outcomes. The three public views, scorecard, authenticated navigation and authorization were checked at desktop, tablet and mobile viewport sizes on the fixture deployment.

The production check confirmed all three public views and the scorecard are reachable, including desktop, tablet and mobile browser tests. The signed executive validation generated a capital-focused brief from the live $100,000 broker ledger, and the Owner page displayed the cached result. The public pages exposed no policy inbox or privileged controls. The scheduled 6:10 PM IST QStash run observed 27 news items, analyzed four publisher pages and verified two excerpts. Both opportunities abstained. The same run reconciled Alpaca and polled the scoped Gmail inbox. Neon recorded 68 signed deliveries and 27 broker snapshots, with zero paper orders, fills or ordinary reports.

A validated series of aligned portfolio and index closes is unavailable, so benchmark comparison is omitted. Actual platform invoices and demonstrated trade outcomes remain open.

## Faculty release checkpoint

The faculty recipient matches the authorized configuration and the operational Gmail grant refreshed successfully during the scheduled inbox poll. The intended genuine report uses faculty delivery mode and the existing pre-open schedule. It includes recently verified news alongside actual activity and quiet-day reasons. The test routing configuration is retained, with controlled sends locked out in faculty mode. The first genuine report should be sent at the 6:55 PM IST scheduled tick and has not yet been confirmed at this checkpoint.

The known-good paper-only rollback before the faculty change is Vercel deployment `anchorline-capital-kfcoe52nu-roshanbablu2003-3410s-projects.vercel.app`, from Git commit `7a6606c`. Do not use the earlier disabled deployment as a routine rollback while the pilot is running. The earlier pre-activation recovery point is `dpl_9N3v1mMu3SBbZJ3V9Qmv1LVuDzeM`.

## Pilot close and retrospective

The scorecard now shows five US sessions from the actual paper ledger. December 14 is disclosed as a missed live session. The supplementary archive uses a fixed 9:45 AM ET evaluation cutoff and a separate table for historical news, SEC filings and market quotes. Production collected eight timestamp-eligible news items and six historical quote observations. The archive includes two supplemental Form 8-K records whose public EDGAR acceptance preceded the cutoff. It records no simulated fills, returns or learning outcomes. The existing report lane schedules one final Gmail summary starting ten minutes after the December 18 close. It waits for reconciled exits and reports unresolved observations explicitly if the broker is still unresolved ninety minutes after the close. This timing has fixture coverage.

Known-good trading and faculty configuration before this additive release: Vercel deployment `dpl_6PfK9ThQaai29Ur7n3ezwdCFm1kB`, Git commit `0e9ab87`. Roll back to that deployment if the supplemental views fail and retain both authorized production flags. Verify today's scheduled faculty message with its Gmail identifier before marking delivery complete.

## Claude Code checkpoint (December 15, evening IST)

Claude Code took over from Codex. Production observed armed (`PAPER_EXECUTION_ENABLED`, faculty report mode) with the QStash scheduler healthy and $100,000 cash and equity. Commit `79310f8` is the known-good trading checkpoint; later commits are UI-only. Added the public Signal intelligence page (`/assessment/intelligence`: decisions with source evidence, source credibility learning, model usage, policy history, aggregate email status, 24-hour job health), an obsidian and champagne design layer with distinct Investment, Owner and Family treatments, and a loading skeleton. No flags, jobs or schedulers were changed.

### Coverage review (December 15, evening IST)

News ingestion runs every eight minutes from 7:00 AM to 4:00 PM New York time on pilot sessions. Each run reads up to three pages of 50 Alpaca articles for the previous twelve hours, newest first, across all symbols the feed carries (42 distinct symbols so far today), so discovery is not tied to a fixed watchlist and continues through the regular session. Articles are admitted only from publisher URLs that pass the evidence rules; about 27 of 150 fetched per run qualify. The main limitation is publisher access: several publishers return HTTP 403, so those items are recorded as abstentions ("Public article could not be verified"). Evidence and risk requirements were not relaxed to produce trades. The public decision and fill ledgers are now searchable, filterable and sortable. The duplicate sidebar entry is fixed and light and mobile layouts were checked on production.

### Exit management and coverage changes (December 15)

Inspected `lib/risk.ts` and `lib/trading.ts`. The holding deadline is the close of the third eligible session, with the entry session as day one, and is capped at the December 18 close. Entries stop 60 minutes before the close and are refused unless the deadline is at least 55 minutes away. Market exits start 40 minutes before the deadline, unfilled entry orders are cancelled near the close, an in-flight sell fences repeat exits, and a rejected exit is retried on the next five-minute tick. Existing tests cover early closes, the final pilot session, and sell fencing. One residual limit remains: a position that stays open after the December 18 close because of a halt or broker outage has no later pilot session in which the engine will sell it. It is reported as a deadline breach and needs manual action in the paper account.

SEC filing checks per news run rose from two to four issuers. Alpaca News already carries issuer press-release wires. The Signal intelligence page now shows ingestion volume, unique symbols, the share of articles reaching evidence review, qualified signals, publisher-blocked items, rejection reasons and article states. Evidence and risk requirements were not relaxed.

### Post-pilot recovery and submission (December 15)

Exit-only recovery already runs on any later session because the trading lane has no pilot-end gate and entries are disabled by the trading window. Added a `risk.post_pilot_recovery` audit entry for any exit placed after December 18. Completed-trade counts in the public, executive, report and console views now include only round trips closed within their holding deadline; late exits stay in realized P&L and the breach count. SUBMISSION.md added. 21 unit and 10 isolated PostgreSQL tests pass.

### Privacy and verification (December 15)

Mailbox and faculty addresses were removed from SUBMISSION.md. Historical exposure: commit `aaa8980` (public) briefly contained both addresses in SUBMISSION.md; history was not rewritten. No other tracked file contained them. Production configuration was not changed. New tests: post-pilot session allows exit but not entry (unit), and a late-deadline outcome is excluded from completed counts but included in breaches and realized P&L (isolated PostgreSQL). The `risk.post_pilot_recovery` audit write is not covered by an automated test because it needs a post-pilot broker fixture. 21 unit and 11 PostgreSQL tests pass.

### Frontend redesign (December 15, evening)

Presentation-only release: a shared design system (`app/system.css`, scoped to `.ac`), a branded persistent sidebar with grouped navigation, a compact top bar (paper-trading indicator, market status, data freshness, stakeholder switch, theme), a 12-column terminal-style Investment Head dashboard (portfolio value, instrument strip, equity chart, allocation donut, risk monitor, pilot-progress gauge, autonomous-system status, verified news, decisions, ledger, agent activity, pilot days, daily cost), an editorial Owner view and a private-banking Family view. No trading engine, schema, Gmail, QStash, flag or broker code changed. The faculty report for December 15 was confirmed sent (one `daily:` record with a Gmail message ID at the 6:55 PM IST slot). Earlier inbox job failures (15, 4:40–5:25 PM IST, "mailbox not linked") predate Gmail authorization; all later runs succeeded, and the dashboard now colours job status by latest run.

### Frontend recomposition (December 15, night IST)

Replaced the stacked-card dashboard with an analytical bento composition: Geist typography; obsidian, graphite and platinum layering with champagne reserved for identity; an integrated hero tile (value, instrument row and compact chart), allocation donut, prominent AI intelligence stream with evidence links and reasons, risk monitor, pilot gauge, discovery funnel, rejection-reason bars, system and agent activity, ledger, pilot days and cost. Owner and Family keep distinct editorial and private-banking compositions on the same system. Presentation only: no trading, schema, API, Gmail, QStash or flag changes. Rollback checkpoint: `b1803fd`.

### December 16 trading intelligence audit

**December 15 (UTC day, production records).** News 238 (prnewswire 102, globenewswire 98, businesswire 35, sec.gov 3); unique symbols 220; filtered 116, abstained 121, candidate 1. Gemini calls 31 (98,755 input and 10,648 output tokens, $0.056 list estimate, 7 failures). Signals 15. Decisions: could not verify 65, no supported company claim 44, excerpt does not support a long entry 14, liquidity 1, ineligible security 1. Order intents, orders, fills, positions, outcomes: all 0. Equity $100,000.00 in 246 snapshots, 246 of 247 reconciled to Alpaca (the first, taken before execution was armed, was unmatched). Scheduler 288 of 288 OK. The Alpaca keys are write-only in Vercel, so reconciliation evidence is production's own records, not a direct query from this machine.

**Sample audit (18 rejected articles against live source pages).**
- Correct abstentions: tickers that were only mentioned (SOFI/THTA distribution, SLAB/Thread Group, TTWO/Blacknut, LPLA adviser hire, WIX/Bluevine, VOD/Pairpoint, AMGN/Teva biosimilar). The Alpaca symbols list includes mentioned companies, so these are not issuer events.
- Publisher access: PR Newswire pages returned 403 to the serverless host in 115 fetches (200 from a home IP), including GRAL FDA premarket approval, a genuine catalyst we could not verify. Not bypassed.
- False negatives in our rules: 13 of 15 verified signals (direction up, confidence 90 to 100) were rejected only by a keyword whitelist that ignored definitive events: "entered into a five-year agreement" (ELAB), "exclusive agreement" (AUUD), "positive interim Phase 2a data" (ABSI).
- Gemini format failures: 7 of 31 calls returned only over-length excerpts.
- No timing, quote or software defects found; the entry guards (asset-name match, confidence minimum, credibility, spread, exposure, cash) were not changed.

**Fixes (lib/evidence.ts, tests).** Added high-precision definitive-event phrases (signed agreements, met primary endpoint, positive interim or topline data, granted approval, purchase orders) to the entry test; launches stay excluded and tentative wording still blocks. Added length bounds to the Gemini response schema. SEC filings are checked first for issuers whose PR Newswire or Business Wire release cannot be read. No confidence threshold, risk limit or evidence rule was relaxed.

**Verification.** 21 of 21 unit tests (4 new assertions). Isolated PostgreSQL: 10 of 11; the daily-report fixture test fails because its fills use the real clock and the test now runs on a later day than the fixed report date (also fails on the unmodified code); it needs a date-pinned fixture and is not a production defect. Signed-out checks: every dashboard page returns 200, no console errors, no NaN or undefined text. Flags unchanged: paper execution, email delivery and faculty report mode are true, true and faculty.

### December 16 final release checks

- **Clock-dependent test fixed (test only).** The daily-report test read a "previous report sent" row stamped with the real clock while its fills were dated December 15, so it passed only on December 15. The fixture now stamps that row with its own fixture time. No production reporting code changed. Isolated PostgreSQL: 11 of 11; unit tests: 22 of 22 (one new, for the SEC rotation).
- **Offline replay of the 15 verified December 15 signals** through the corrected entry rule, the issuer-name check (SEC registered names as a proxy for Alpaca asset names, which are unavailable offline) and the policy confidence minimum (80). Three now reach the quote, spread, exposure and cash gates: ABSI (positive interim Phase 2a data), AUUD and ELAB (signed agreements). NBIS stays rejected (the release was from AIB Data Centers, not Nebius). The other 11 stay rejected: product launches, an IND filing, a delivery, uncertain or negative direction. Spread and quotes cannot be replayed without historical quotes. Nothing was submitted and no portfolio record was changed.
- **Blocked wires.** Issuers whose PR Newswire or Business Wire article returned 403 in the last 30 hours are queued for an SEC filing check, rotated each run so the four-per-run cap does not starve any. Example: GRAIL filed an 8-K at 21:40 UTC on December 15 after its FDA approval release. Publisher access is not bypassed; there is no accessible official copy of PR Newswire releases, so some catalysts remain unverifiable.

### December 16 pipeline audit and corrections (before the US session)

**Root causes found in the actual pipeline (Dec 15 records).**
1. *Listing-page URLs.* 32 of 35 Business Wire items arrive from the Alpaca feed with category-page URLs (`/newsroom/industry/...`). The article filter dropped them before any model call, including Pfizer guidance, Merck positive Phase 3, Accenture acquisition, Bruker FDA clearance, Venture Global LNG agreement and Tyler contract renewal (22 such items would have been analysed).
2. *PR Newswire HTTP 403* from the serverless host (65 "could not verify" decisions); not bypassable.
3. *Keyword-only entry gate:* 13 of 15 verified, high-confidence signals were rejected by a word list.
4. *Batch fragility:* one malformed generation failed or discarded a whole six-item batch (7 of 31 calls failed).
5. Not defects: tickers that were only mentioned (correctly rejected by the issuer-name guard), spread and quote gates (unchanged), timing gates (news lane 07:00 to 16:00 ET, entries stop 60 minutes before close), exit rules.

**Corrections (lib/evidence.ts, lib/report.ts).**
- The model now returns a structured event label (earnings beat, guidance raise, signed contract, regulatory approval, positive clinical result, acquisition target, purchase order, quantified operational development, launch, other) plus `completed` and `subject` flags. An entry needs direction up, a completed event, the named company as subject, no hedging wording, and (for operational events) a quantified claim. Launches, conference presentations, appointments, dividends and awards do not qualify. Legacy keyword and definitive-event phrases remain as a second path for unlabeled signals. Confidence minimum (80), credibility, issuer-name match, spread, 4% sizing, 10% cap, cash reserve and verified-excerpt checks are unchanged.
- **Feed-copy evidence tier (decision to review; switch off with `FEED_EVIDENCE_ENABLED=false`).** When a wire's own page is unreadable (HTTP 403) or the feed links only a category page, the Alpaca News copy of the release (350+ characters, wire sources only) is the evidence. The excerpt must still be an exact quote of that copy and name the company. These signals are labelled `evidenceTier: feed`, start at credibility 0.70, must carry a strict event type at 90+ confidence, and are marked in the faculty report. Category pages are never fetched. This is a relaxation of the "publisher page" requirement for blocked wires and is disclosed as such.
- One fetch per URL per run; blocked URLs are tried at most twice.
- **Gemini recovery.** A failed multi-item batch is retried once as two halves (at most two extra calls); a half that still fails stays queued; a malformed claim gets one more attempt (`model_retry`) and is then abstained. Nothing is invented. The earlier length bounds in the response schema address the format failures; the new fields are required in the schema.
- Existing guards that were verified rather than changed: exits at +3% profit, -2% stop, concentration drift 9.5%, and 40 minutes before the holding deadline (so exits are not deferred to the deadline); thesis-invalidation news exits are NOT implemented. Policy now: 4% per position, 6 positions, 25% reserve, confidence 80.

**Offline replay.** The 15 stored Dec 15 signals have no event labels, so replay uses the second path: ABSI, AUUD and ELAB reach downstream gates; NBIS is rejected on issuer mismatch; 11 stay rejected. The semantic labels cannot be replayed without a live model call (the Gemini key is not readable from this machine), so no claim is made about how many of the 22 newly analysable articles or 65 previously blocked ones will qualify. Nothing was ordered and no portfolio record changed.

**Tests.** Unit 24 of 24 (semantic gate, feed gate, listing URLs, rotation). Isolated PostgreSQL 12 of 12, including the existing news-to-learning lifecycle (legitimate catalyst, partial fills, lost-response reconciliation, duplicate protection, exits, closed-trade accounting, source learning) and a new feed-copy and batch-recovery test; the report fixture clock bug is fixed in the test only. Production build clean.

## Dec 16 pre-market acceptance (release 856fa12 + traceability fix)
- Feed-backed signals now store the provider article ID and headline in the signal record; the news row keeps publisher, publication time and the provider-supplied link. A wire category page is no longer shown as "Publisher article": the report and dashboards show "Alpaca News copy, ref <provider id>" instead, with a link only when the URL is a real article.
- Production checks at 08:38 UTC: all five jobs OK on every tick, no failures, no duplicate scheduler slots in 3 hours; Gmail token refreshed live; Alpaca snapshot matched (account active, equity and cash $100,000, no positions or working orders); report job waiting for its pre-open window (faculty route).
- Not yet live-verified: the new Gemini schema (first news run at 12:00 UTC) and processing of a faculty policy email (none has arrived; policy is still the defaults). No test email or test order was sent.

## Dec 16 authorization review (46dd043)
- Source review of every API route: policy, provider-check and sign-out require a same-origin request; policy and provider-check also require a session whose role is Investment (and the configured Super Admin); Gmail authorization requires the same role and a matching state actor; exports require a session and the Investment role; scheduler routes require a bearer secret or a verified QStash signature (validation routes: QStash only). No defects found and no application code changed.
- Added isolated tests (tests/authorization.test.ts) that call the real handlers with no database or cookies: foreign or missing Origin gives 403, a same-origin request without a session fails closed, unsigned scheduler calls give 401/403, exports without a session are denied. No state-changing request was sent to production.

## Dec 16 final visual QA and frontend freeze
- Checked Investment Head, Owner, Family and Intelligence in dark and light themes at 1440 px: no overlap, no clipping, no horizontal scroll, charts render, navigation and controls work. One defect fixed: tertiary text and some light-theme accents were below 4.5:1 and were darkened or lightened accordingly.
- Animations are declared only inside prefers-reduced-motion: no-preference; the two always-on indicators have explicit reduce rules.
- Frontend development is frozen after this release.

## Dec 20: faculty policy email (5% per stock)

- Dec 18 14:51 UTC: the faculty instruction "no single stock may be more than 5%, from Monday 21 December, including current holdings; confirm receipt" arrived. It was **not applied**: the parser read only `setting = value` lines, and the 10% limit was a constant in the code, not a policy setting. The automatic reply asked for a different format and was not a confirmation. This was found on Dec 20, not at the time.
- Fixed in 58cb82c: `maxStockPct` is now a policy setting (default 10, range 1-10) used for entry sizing, the exposure check and the concentration exit (cap minus 0.5 points); the parser reads the plain sentence and the "from <date>" session. Unit tests 30/30 pass; the isolated PostgreSQL run has one failure that is identical on the previous code (fixture news dated 15 Dec has aged out of the report's recent-news window).
- Applied on production as policy version 2 (maxStockPct=5, effective 21 Dec 14:30 UTC, the US open), with the original email relabelled honestly as reprocessed. One confirmation was sent by the system's own mailer. Nothing was held at that point: the pilot ended 18 Dec fully in cash.
- Not changed: the pilot window (18 Dec). Entries and the daily report remain gated to it. The dashboard's concentration guardrail still shows a 10% reference.

## Dec 20: pilot continued for a further week

- At the owner's request the pilot continues past the brief's 14-18 Dec window. `PILOT_END` is now an environment setting (code default stays 2026-12-18); production is set to 2026-12-24 (Fri 25 Dec is a market holiday, 24 Dec is an early close). Entries, the 3-trading-day holding deadline, daily reports, news lane and the final report all follow this date; the final report for 18 Dec was already sent and a new final report is due after the 24 Dec close.
- The faculty 5% per-stock limit (policy version 2) takes effect at the 21 Dec open. Activation flags and credentials were not touched.
- The 14-18 Dec records are unchanged and remain the brief's assessed window.
