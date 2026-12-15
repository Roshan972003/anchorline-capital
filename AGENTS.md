# Anchorline engineering

Read SPEC.md and STATUS.md first. Work on the current branch and keep STATUS.md and DECISIONS.md current. Run targeted tests while developing and run tests, type checking and a production build before deployment.

Use only the hardcoded Alpaca paper endpoint. Keep paper execution disabled until live readiness checks and the owner's explicit initial authorization. Preserve history and fail closed for entries when reconciliation, evidence, broker data or risk checks are uncertain. Keep safe exit management available.

Keep secret values in local ignored configuration or provider secret stores. Never copy them into commits, prompts, logs or handovers. Use controlled recipients for mail tests. Record observed results and disclose any unavailable data.

Before each push, run `scripts/check-public-release.sh`. Keep local Git hooks enabled and keep the assignment attachment ignored in this public checkout.
