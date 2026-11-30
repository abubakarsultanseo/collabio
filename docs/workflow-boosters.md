# Workflow boosters

| Feature | Implementation |
| --- | --- |
| Email actions | Confirmation URLs carry a random token in the fragment so the token is not in server access URLs. The preview does not mutate the request. Confirm uses POST, a SHA-256 token hash, a row lock, permission checks and a status revision. Reject keeps the existing required reason. |
| Copy request | Plain text from creation success, rows, details and multi-select. Field choices are per device. Deadline uses the user's configured timezone. |
| Duplicate warnings | Indexed normalized URL and anchor lookup within the viewer's accessible workspaces. Creation and the bulk editor warn without blocking. Import previews check up to 50 valid rows for similar links, and full imports retain hard duplicate prevention. |
| Domain History | Exact normalized placement, destination or live host match. Results are grouped by workspace with pagination. |
| Digest | One claim per local date. Sends only when the user has relevant activity. Uses configured timezone, digest hour and quiet hours. |
| Statements | Monthly sent, received and live counts plus the existing current running balance. PDF and formula-safe CSV, with optional admin-triggered email. |
| App install | Manifest, maskable app icon and offline screen. The worker caches only public static assets, with a bound on Next assets. |
| Backups | Admin-only gzip JSON snapshots in private Storage. Scheduled or manual creation, short-lived signed downloads and retention. Exports support data recovery but are not full Supabase backups. |
| Error alerts | Next server instrumentation, selected route failures and an authenticated client error boundary feed a daily fingerprint. Stored event summaries omit raw error messages, request bodies and user identifiers. |
| Partner import | CSV or first worksheet of XLSX. Reuses the historical parser and import transaction. The selected partnership and permissions are verified before preview and import. |
