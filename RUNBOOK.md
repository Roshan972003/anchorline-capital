# Pilot operations

The current production URL is [Anchorline Capital](https://anchorline-capital-iota.vercel.app/). The Vercel project is linked to the [public source repository](https://github.com/Roshan972003/anchorline-capital). Vercel Marketplace Neon Free is provisioned in Northern Virginia. Production migrations have been applied. See [ENVIRONMENT.md](ENVIRONMENT.md) for exact variables and STATUS.md for outstanding steps.

## Current provider onboarding

Open the [production environment settings](https://vercel.com/roshanbablu2003-3410s-projects/anchorline-capital/settings/environment-variables) and use the Production environment. Store keys and OAuth client secrets as Secrets. Set the following before declaring the pilot ready.

| Provider | Required production input |
| --- | --- |
| Alpaca Paper | `ALPACA_PAPER_KEY_ID` and `ALPACA_PAPER_SECRET_KEY` for the dedicated $100,000 paper account |
| Gemini | `GEMINI_API_KEY` and measured input/output rates for the account tier. The deployed default model is Gemini 3.5 Flash-Lite |
| SEC | `SEC_USER_AGENT` with project name and a contact email |
| Dashboard OAuth | `GOOGLE_LOGIN_CLIENT_ID` and `GOOGLE_LOGIN_CLIENT_SECRET` with callback `https://anchorline-capital-iota.vercel.app/api/auth/login/callback` |
| Gmail OAuth | `GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET` and `OPERATIONAL_GMAIL_ADDRESS` with callback `https://anchorline-capital-iota.vercel.app/api/auth/gmail/callback` |
| Mail validation | `REPORT_TEST_RECIPIENT` for a mailbox controlled by the project operator |

Redeploy to load production variable changes. Insert the intended verified dashboard identities, then complete Gmail consent through Operations from the Investment Head account. QStash drives the active schedule. If the GitHub fallback is needed, configure its independent bearer secret in GitHub Actions Secrets.

## Configure and deploy

1. Restore GitHub authentication with `gh auth login --hostname github.com --web --git-protocol https`. Confirm with `gh auth status`. The source repository is public. Run `scripts/check-public-release.sh` before every push and enable the included pre-push hook with `git config core.hooksPath .githooks`. The source brief and environment files stay in the ignored local checkout.
2. Run `npx vercel login` and `npx vercel whoami`. Link the repo or Vercel project. Use the production URL as `APP_URL`. Configure production variables from `.env.example` with the Vercel dashboard or CLI. Use different credentials or disable external side effects in Preview.
3. Use the unpooled URL supplied by Neon Marketplace in production or provide a direct PostgreSQL URL in gitignored local configuration. Run `npm run migrate` from the checkout. For the linked production deployment use `npx vercel env run --environment production -- npm run migrate`. Use an independent Neon branch for controlled tests.
4. Paste a dedicated Alpaca **Paper** key pair. Confirm the account is active, in USD, has $100,000 initial paper funds and contains no unrelated activity. The application pins the paper host and never resets broker data.
5. Paste a Gemini API key and model ID. Enter actual pricing per million input and output tokens. Blank rates display unavailable costs when there is usage. Enter known flat infrastructure cost separately if applicable. Set a factual SEC user agent with contact information.
6. The production signing, scheduler and encryption secrets are already configured. For a fresh environment, generate strong independent `SESSION_SECRET` and `CRON_SECRET` values with `openssl rand -hex 32`. Generate the mail encryption key with `openssl rand -base64 32`. Paste them directly into secure configuration. A rotation of the encryption key requires reconnecting Gmail.
7. Keep `PAPER_EXECUTION_ENABLED=false` and `EMAIL_DELIVERY_ENABLED=false` through validation. Deploy production with `npx vercel --prod` or the linked Git workflow. Validate the public landing page and OAuth.
8. Do controlled provider checks before activating. Compare dashboard numbers and orders with Alpaca. Check live news evidence, SEC connectivity, structured Gemini output and usage. Confirm that duplicate job requests do not overlap or repeat side effects. Compare cold-start and schedule timing with the broker clock.

## Dashboard authorization and assessment

Create a Web OAuth client for dashboard sign-in, using Google scopes `openid email`. Add `https://YOUR-HOST/api/auth/login/callback` and a separate local callback if needed. Set dashboard client variables in Vercel. The requested Super Admin is provisioned and `SUPER_ADMIN_EMAIL` restricts the investment role in production. Faculty can use [the public assessment switcher](https://anchorline-capital-iota.vercel.app/assessment) without an account. The authenticated Super Admin can open those same views from the console and use the private policy editor, email connection and exports. To provision additional private roles only if requested, use Neon SQL:

```sql
INSERT INTO dashboard_users(email, role, family_id) VALUES
  ('investment@example.com','investment',NULL),
  ('owner@example.com','owner',NULL),
  ('representative@example.com','family','representative'),
  ('reviewer@example.com','reviewer',NULL);
```

Replace the example addresses. If a legacy reviewer identity signs in, it is redirected to public assessment. Gmail, policy controls, private exports and operations data require Super Admin access. The investment role can connect the operational mailbox, subject to a separate Google consent. The family role reads only its allocation and a proportional performance series. The representative allocation assumes one equal share of 14 and is labeled in the application. Reviewers can open the public source repository and assessment views.

## Create the two Google clients

1. Select the intended Google Cloud project and enable the Gmail API. Configure the OAuth consent screen and audience in Google Auth Platform. In external Testing, add only the accounts that should authorize the dashboard and mailbox during the pilot. [Gmail API in Google Cloud Console](https://console.cloud.google.com/apis/library/gmail.googleapis.com)
2. Create two **Web application** clients under Clients. Register the production callback listed above for each client and copy the matching client ID and client secret to the Vercel Production variables. The dashboard client uses verified Google identity. The Gmail client requests offline read and send access. [Google Auth Platform clients](https://console.cloud.google.com/auth/clients)
3. Redeploy, sign in as Super Admin, and open Operations to grant Gmail access. Verify the displayed refresh time, then test delivery to the controlled address. If the college Workspace refuses restricted Gmail scopes, record the provider error shown in the callback. An approved dedicated operational Gmail account can be linked without changing the Super Admin identity.

## Connect Gmail

Enable Gmail API in a Google Cloud project and configure a separate Web OAuth client with an approved consent screen. Use a dedicated operational Gmail account in that client's permitted users. The redirect URI is `https://YOUR-HOST/api/auth/gmail/callback`. Set the Gmail client variables and operational email. Sign in as Super Admin and open Operations to connect the dedicated mailbox. Verify the callback and refresh result. Google external Testing refresh grants for Gmail commonly expire in seven days. Verify expiry, remaining pilot coverage and any Workspace restrictions.

Use a controlled destination with `REPORT_TEST_RECIPIENT`. For a manual controlled test outside the report window, test the MIME/provider separately on a test mailbox, or trigger the production report endpoint during an actual pre-open session with the controlled-destination override. Run a live inbox authentication check with faculty only when authorized. Inbound policy applies only to direct, fresh, authenticated email from the assignment sender. A forwarded or replied message, unauthorized sender, missing domain-aligned Google DKIM result, or partial-body signature cannot update policy.

The mailbox poll uses the exact configured faculty sender and operational recipient. With no `GMAIL_ASSIGNMENT_LABEL`, the subject must include Anchorline or pilot. To scope intake using a dedicated Gmail label, set `GMAIL_ASSIGNMENT_LABEL` and apply that label only to assignment correspondence. The supported format is a fresh email with a subject such as `Anchorline pilot policy update` and one absolute setting per line. Examples include `cash reserve = 30%`, `position size = 4%`, `take profit = 3%`, `maximum positions = 6` and `pause new entries`. Ambiguous requests receive clarification. The strict policy constraints remain in code. An unrecognized assignment question receives a receipt without changing policy. If Google Workspace rejects the Gmail grant, the callback displays recognized OAuth codes such as `admin_policy_enforced` or `org_internal`. A permitted dedicated operational account can replace `OPERATIONAL_GMAIL_ADDRESS` without replacing the Super Admin identity. Remove the controlled destination only when authorized to enable faculty delivery.

## Cloud schedule and activation

Use QStash as the managed five-minute scheduler when available. The production-only QStash integration supplies the token and signing keys. Create or update the stable existing schedule with `npx vercel env run --environment production -- node scripts/configure-scheduler.mjs`. Confirm at least two signed delivery receipts in production Neon and check that the GitHub recurring variable is false if QStash is healthy. GitHub remains available for manually triggered recovery.

The supplied GitHub Actions job is a fallback that can run with Vercel Hobby. Set repository secrets `ANCHORLINE_JOB_URL` to the production `/api/cron` endpoint and `CRON_SECRET` to the matching secret. Dispatch manually once to verify the authenticated route and durable job records. Set repository variable `ANCHORLINE_SCHEDULER_ENABLED=true` for recurring execution. Confirm scheduled runs and fresh timestamps in Operations. Turn off the recurring workflow after final reconciliation when no positions or uncertain orders remain. GitHub schedules can be delayed and can drop queued jobs. For deadline-sensitive operation, configure a managed HTTPS scheduler that reliably sends an authenticated POST every five minutes to the same endpoint, and leave the fallback disabled if the managed service is verified. The service can run with the laptop off.

Verify the complete checklist in STATUS.md, verify the owner authorized initial activation, and then set `PAPER_EXECUTION_ENABLED=true` in Production and redeploy. Keep the scheduler running through exit reconciliation. Set the flag false to stop new entries. Authorized positions remain eligible for safe exits. The database policy pause also stops new entries. External manual orders invalidate entry reconciliation and may create gaps in strategy accounting.

During any suspected execution ambiguity, review the Alpaca order by Anchorline client ID and observe the next reconciliation. The application reserves the intent before submission and does not automatically resubmit an ambiguous order with an unknown state. If an email send is uncertain, match the deterministic Message-ID in Gmail Sent and reconcile before any manual retransmission.

The entry session counts as trading day one. Deadline liquidation begins 40 minutes before the close of the earlier of the third eligible session and the pilot's last session. Halts, market gaps, illiquidity, provider outages and delayed schedules can prevent exit or cause exposure to drift. The dashboard shows observed breaches.

## Provider documentation

- [Alpaca order lifecycle](https://docs.alpaca.markets/us/docs/orders-at-alpaca)
- [Alpaca equity snapshots](https://docs.alpaca.markets/us/reference/stocksnapshots-1)
- [SEC EDGAR public APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
- [Google offline OAuth and refresh policy](https://developers.google.com/identity/protocols/oauth2/)
- [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
