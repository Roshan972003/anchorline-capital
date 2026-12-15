# Claude Code handover

Use this public checkout on `main`. Read AGENTS.md for the pre-push release scan, STATUS.md for observed production results, and SPEC.md for assignment criteria. Check `git log -1` and the Vercel commit status before resuming.

The immediate browser dependency is a fresh school-account Dashboard OAuth sign-in followed by Gmail consent. Use the signed `scripts/validate-live.mjs` runner for live provider checks with both execution and ordinary email delivery disabled. Check Neon job output and keep tests restricted to REPORT_TEST_RECIPIENT. Keep paper entries disabled until the critical checks pass and the owner explicitly approves activation.
