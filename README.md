# Anchorline Capital

Anchorline Capital runs a news-driven US equities pilot with an Alpaca paper account. The console shows broker observations, the evidence behind paper orders, the strategy's decisions and the status of scheduled jobs.

## Local development

```sh
npm ci
cp .env.example .env.local
npm run dev
npm test
npm run typecheck
npm run build
```

The public entry page works without providers. Connect a direct Neon PostgreSQL URL, run `npm run migrate` and set up Google Dashboard OAuth to sign in. See [RUNBOOK.md](RUNBOOK.md) for role provisioning, mailbox connection, deployment, scheduling and initial activation.

The assignment criteria are in [SPEC.md](SPEC.md). The latest checkpoint and live limitations are in [STATUS.md](STATUS.md).

See [ENVIRONMENT.md](ENVIRONMENT.md) for secure configuration. Enable the publication gate with `git config core.hooksPath .githooks` and run `scripts/check-public-release.sh` before each push. The assignment PDF is a local attachment.
