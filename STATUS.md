# Status

## December 15 production checkpoint

All required provider variables are present by name in Vercel Production. The environment refresh and signed live validation route were deployed. Commit `58687ff` was verified on Vercel and ran the historical SEC check. **PAPER_EXECUTION_ENABLED=false and EMAIL_DELIVERY_ENABLED=false.** Leave them disabled pending live safety verification and the owner's explicit paper activation approval.

| Area | Result |
| --- | --- |
| Alpaca Paper | Live API confirmed an active, unrestricted USD paper account, $100,000 cash and equity, no open orders or positions, and a closed market at the time of the check. Next observed open was 8:00 PM IST on Dec 15. |
| Gemini | Vercel executed a real structured generation with `gemini-3.5-flash-lite`. |
| Alpaca News | The real Alpaca feed returned 16 acceptable observations. Eight queued items were filtered and no verified entry signal was produced in the live validation batch. |
| SEC EDGAR | The live ingestion run checked one issuer successfully and recorded zero new qualifying fresh filings. The separate check downloaded and persisted one genuine November 9 Apple filing with stale status, which excludes it from signal generation. |
| Neon and QStash | Production scheduled jobs reconciled Alpaca and wrote broker snapshots to Neon, with no order intents. QStash signed delivery and persistence are verified. |
| Google Dashboard OAuth | Production redirected to Google successfully. The observed school-account callback said the OAuth session was already used or expired. Start a new sign-in session and verify the authenticated dashboard. |
| Gmail | Mailbox consent is pending. The inbox lane waits for consent without making Gmail requests. The controlled validation can refresh the token and send only to the configured REPORT_TEST_RECIPIENT. It rejects the configured faculty address and never enables normal delivery. |

The three public read-only assessment views remain available. No live orders, fabricated fills, or faculty test emails have been sent. The release scan keeps local environment files and the original brief out of the public history.

## Verification and next action

The targeted release passed 20 safety tests, type checking and production build. The previous isolated PostgreSQL checkpoint passed nine integration tests. Check latest deployment and production job results before reporting new verification.

1. Start at [Super Admin sign-in](https://anchorline-capital-iota.vercel.app/api/auth/login/start). Select the configured school account. Open [Operations](https://anchorline-capital-iota.vercel.app/console/operations) and complete the separate Gmail consent with that same account.
2. Run `npx vercel env run --environment production -- node scripts/validate-live.mjs sec` or `mail` as applicable. Read the result without logging secrets. Only run `mail` after consent and when REPORT_TEST_RECIPIENT is set to a separate controlled inbox.
3. Observe the next routine QStash news and broker runs in Neon. Audit any missing data or unsafe reconciliations. Ask for initial paper-entry approval only after the risk checks pass.

- [Public assessment](https://anchorline-capital-iota.vercel.app/assessment)
- [Public GitHub repository](https://github.com/Roshan972003/anchorline-capital)
