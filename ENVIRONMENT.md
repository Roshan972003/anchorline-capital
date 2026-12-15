# Environment configuration

Enter production values in [Vercel Production Environment Variables](https://vercel.com/roshanbablu2003-3410s-projects/anchorline-capital/settings/environment-variables), then redeploy the project. Use **Secret** for credentials and connection strings. For local development, copy `.env.example` to the ignored `.env.local` and use test or paper credentials. The template lists every supported variable.

## Required for live provider validation

| Service | Variables | Source |
| --- | --- | --- |
| Alpaca Paper | `ALPACA_PAPER_KEY_ID`, `ALPACA_PAPER_SECRET_KEY` | Paper dashboard API keys |
| Gemini | `GEMINI_API_KEY`, `GEMINI_MODEL` | Google AI Studio key. The project defaults to `gemini-3.5-flash-lite` |
| Dashboard Google OAuth | `GOOGLE_LOGIN_CLIENT_ID`, `GOOGLE_LOGIN_CLIENT_SECRET` | Google Cloud Web OAuth client with callback `https://anchorline-capital-iota.vercel.app/api/auth/login/callback` |
| Gmail OAuth | `GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET` | Separate Google Cloud Web OAuth client with callback `https://anchorline-capital-iota.vercel.app/api/auth/gmail/callback`. Enable Gmail API, then authorize the mailbox through Super Admin Operations |
| SEC EDGAR | `SEC_USER_AGENT` | Project name followed by an operational contact email |
| Controlled mail test | `REPORT_TEST_RECIPIENT` | An inbox controlled by the operator. Configure it before enabling delivery for testing |

## Existing production settings

| Service | Variables |
| --- | --- |
| App and mailbox identity | `APP_URL`, `SUPER_ADMIN_EMAIL`, `OPERATIONAL_GMAIL_ADDRESS`, `FACULTY_EMAIL` |
| Application secrets | `SESSION_SECRET`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY` |
| Neon | `DATABASE_URL_UNPOOLED` or `POSTGRES_URL_NON_POOLING`. A direct `DATABASE_URL` can be used for local development |
| QStash | `QSTASH_URL`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, injected by the Vercel integration |
| Safety gates | `PAPER_EXECUTION_ENABLED`, `EMAIL_DELIVERY_ENABLED` and `REPORT_DELIVERY_MODE`. Default to disabled when setting up a new environment. The authorized production pilot uses `true`, `true` and `faculty` respectively. |

Optional variables are `ALPACA_DATA_FEED` (default `iex`), `GMAIL_ASSIGNMENT_LABEL`, `GEMINI_INPUT_USD_PER_MILLION`, `GEMINI_OUTPUT_USD_PER_MILLION` and `INFRASTRUCTURE_USD_PER_DAY`. Token-based cost estimates default to the standard paid rates for Gemini 3.5 Flash-Lite. Set the override variables for a different verified rate. [Google pricing](https://aistudio.google.com/docs/pricing#gemini-3-5-flash-lite) Keep GitHub Actions fallback credentials in repository **Actions secrets** only if that separate fallback is enabled. The active QStash schedule does not depend on GitHub repository secrets.

After a redeploy, use **Verify providers** in Super Admin Operations. The check makes authenticated read-only requests, reports the paper baseline and checks the configured Gemini model. Gmail consent and its first access refresh are shown separately. Initial paper execution requires the owner’s explicit authorization and completed readiness checks.
