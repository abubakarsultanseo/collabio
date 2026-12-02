# Local QA fixtures

From the project root, run these on a Linux development machine with Node 24. They use a fake Supabase HTTP service and an in-memory PostgreSQL-compatible database. Use a disposable checkout without live `.env` files.

1. Run `npm ci` and `npm install --prefix tests/integration`.
2. Run `node tests/integration/migrations.mjs` for the full migration replay and database assertions.
3. Run `bash tests/integration/run-browser.sh` for browser flows and screenshots. Local ports 3000, 3001, 3002 and 54321 should be free.
4. Check `tests/integration/.qa/screenshots`. The extension UI fixture uses simulated Chrome APIs. Follow the release checklist to verify real Chrome installation.

These dependencies are installed separately from the production app.
