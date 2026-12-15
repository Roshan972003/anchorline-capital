# Status

## Current phase

Local implementation and verification are complete. This checkout is the clean publication snapshot. Production and the Neon schema are available. The Super Admin identity is provisioned. All three public assessment views are live. The protected editor and Gmail assignment-scoped intake are implemented. The five-minute managed production schedule is active and signed timed delivery has been verified. Google client credentials and live broker/model keys are pending. Use the clean checkout under outputs/anchorline-capital-public. Current branch is main.

## Completed and verified locally

- Paper-only broker adapter, order intent ledger, broker reconciliation, partial-fill accounting, risk and holding controls, automated exits and audit history.
- Alpaca News, SEC EDGAR and batched Gemini integration, evidence verification, decisions, bounded source learning and recorded AI costs.
- Separate Google sign-in and Gmail OAuth, authenticated policy updates, deduplication, pre-open reports and audited delivery state.
- PostgreSQL schema and migrations, authenticated scheduler, public assessment views for Karthik, Mr Anand and the Representative Family, protected Super Admin console, versioned policy editor and private CSV exports.
- 18/18 safety tests passed with `npm test`. Nine of nine integration tests passed on isolated PostgreSQL, including independent session locks, simulated broker recovery, partial fills, signed-message replay suppression, delivery deduplication, public projection privacy and locked policy editing.
- `npm run typecheck`, `npm run build` and `git diff --check` passed. npm's production dependency advisory check found zero vulnerabilities.
- All three public production assessment views opened anonymously in Chrome at mobile width. They exposed neither mail nor controls. Local browser checks confirmed that Super Admin can save the policy and other roles cannot write policies or export private audits. OAuth PKCE start and invalid state/unauthenticated job rejection were checked locally.
- Production landing returned HTTP 200 and an unauthenticated heartbeat request returned 401. The GitHub-hosted authenticated workflow completed successfully and wrote a scheduler record and four lane records to production Neon. The production ledger had zero order intents and zero queued or sent email records. [Hosted workflow run](https://github.com/Roshan972003/anchorline-capital/actions/runs/49488255560)

## Remaining verification and known limits

- The Super Admin identity is provisioned. Client IDs and secrets for the two separate Google OAuth clients are required for the Dashboard and Gmail consent tests. No assessment identities are required.
- Accounts for Neon, Gemini, Gmail and Google Cloud OAuth are reported ready. At the time of the foundation deployment, Gemini, both Google OAuth client pairs and Alpaca Paper keys were absent from Vercel Production. See ENVIRONMENT.md for the pending settings.
- Super Admin Operations includes read-only provider checks. They probe Gemini model metadata and Alpaca Paper account status without generating text or submitting orders.
- Confirm Alpaca Paper account baseline, market clock, account/orders/positions/fills, actual source access, Gemini analysis, Gmail OAuth grant and authenticated scheduler runs. Validate email delivery at a controlled address first.
- Live provider tests and real pilot activity remain unverified. The assessor trade-count target is measured from completed broker fills.
- The GitHub-hosted dispatch passed, but the first timed run had not appeared. QStash Free is the active five-minute production schedule. Production Neon recorded 23 signed timed deliveries between 1:15 PM and 3:05 PM IST on December 15, with no failed job records, order intents or outgoing mail. One Super Admin identity is provisioned. GitHub's recurring switch is off and hosted manual fallback remains available. Halts, gaps, incomplete fills and provider downtime can prevent market exits or produce exposure drift. The application records these conditions.
- The Gmail sender must deliver a fresh directly addressed message with a full Google-verified signature aligned to the authorized domain. Encrypted refresh credentials require a separate Gmail OAuth grant. SEC access requires a declared contact. Public news verification can fail when a publisher blocks read access.

## Production configuration readiness

| Configuration | Environment variables | Readiness |
| --- | --- | --- |
| App and identity | APP_URL, SESSION_SECRET, SUPER_ADMIN_EMAIL, GOOGLE_LOGIN_CLIENT_ID, GOOGLE_LOGIN_CLIENT_SECRET | App URL, signing secret and Super Admin identity configured. Client credentials pending |
| Persistence | DATABASE_URL_UNPOOLED, POSTGRES_URL_NON_POOLING, DATABASE_URL | Production Neon Free provisioned in Northern Virginia. Versioned SQL migrations applied |
| Alpaca Paper | ALPACA_PAPER_KEY_ID, ALPACA_PAPER_SECRET_KEY, ALPACA_DATA_FEED, PAPER_EXECUTION_ENABLED | Provider configuration pending. Entry disabled |
| Gemini and operating costs | GEMINI_API_KEY, GEMINI_MODEL, GEMINI_INPUT_USD_PER_MILLION, GEMINI_OUTPUT_USD_PER_MILLION, INFRASTRUCTURE_USD_PER_DAY | Model configured. API key and rates pending |
| SEC EDGAR | SEC_USER_AGENT | Production contact and live access pending |
| Gmail | GOOGLE_GMAIL_CLIENT_ID, GOOGLE_GMAIL_CLIENT_SECRET, OPERATIONAL_GMAIL_ADDRESS, FACULTY_EMAIL, GMAIL_ASSIGNMENT_LABEL, TOKEN_ENCRYPTION_KEY, EMAIL_DELIVERY_ENABLED, REPORT_TEST_RECIPIENT | Mailbox and faculty addresses configured. OAuth clients, mailbox authorization and controlled delivery pending. Delivery disabled |
| Scheduler | QSTASH_URL, QSTASH_TOKEN, QSTASH_CURRENT_SIGNING_KEY, QSTASH_NEXT_SIGNING_KEY, CRON_SECRET, ANCHORLINE_JOB_URL, ANCHORLINE_SCHEDULER_ENABLED | QStash five-minute schedule active and repeat signed delivery verified. GitHub dispatch passed. Duplicate GitHub schedule disabled |

The publication checkout starts with a reviewed source snapshot. Preserve the prior private project history separately. See the latest commit and deployment entries for the public release. The production landing and all three anonymous assessment views returned HTTP 200 on the public foundation. Vercel is connected to the new public repository ID, and the deployed foundation is commit `712792c`. Run `git log -1 --oneline` and `git status --short` for the exact latest checkpoint and uncommitted changes.

- [Public assessment switcher](https://anchorline-capital-iota.vercel.app/assessment)
- [Production landing and Super Admin sign-in](https://anchorline-capital-iota.vercel.app/)
- [Public GitHub repository](https://github.com/Roshan972003/anchorline-capital)

An anonymous clone of the public repository passed Gitleaks with redacted output. The public release excludes the prior private history, the original brief, local environment files and mailbox addresses. The previous repository remains private. A pre-push hook scans the complete reachable history and the staged changes.

## Immediate next action

Connect Alpaca Paper, Gemini and both Google clients and verify actual provider operations. Configure SEC contact and a controlled report recipient. Complete Gmail consent using the dedicated mailbox. Monitor recurring hosted runs in GitHub and Neon. Leave PAPER_EXECUTION_ENABLED=false until the owner authorizes initial activation and the readiness checks pass.
