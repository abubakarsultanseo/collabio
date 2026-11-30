# Link Checker

The Requests list embeds link health in its existing query. Check now, history, the admin dashboard, bulk queuing and Test a URL all use the same HTTP checker and state rules. It fetches the published guest-post URL when known, or the placement URL for other request types.

- Default shadow mode records checks without sending alerts or changing request status.
- Defaults are 30 minutes for pending requests, 3 hours for recent live links and 24 hours for older live links.
- A removal incident needs two eligible misses at least two hours apart. Unreadable pages, blocked requests and redirects without a matching link preserve the existing miss count. A confirmed 404/410 contributes a miss. Distinct mismatch, rel, canonical and noindex findings are visible.
- Query comparison drops tracking parameters without accepting longer paths as matches. The server fetches only HTTP(S), validates DNS before pinning each connection, revalidates redirects and bounds download size, decompression and duration.
- Atomic request claims and per-host leases protect manual and scheduled jobs from overlap. Bulk checks show progress when requested, without browser polling. The state transaction records history, status effects and the alert outbox together. The email worker reuses the existing Collabio templates and honours profile email preferences.
- A redirected result stores the final URL. The result retains a separate match when the destination page delivered readable HTML.
- A live removal is stored as link health. The historical workflow status remains available for exchange records and admin review.
- Link check snapshots keep the 50 most recent rows per request. Health and history use the existing request visibility. Scheduled jobs use a service role and a constant-time bearer-secret comparison.
- See [the setup guide](setup-roman-urdu.md) for GitHub, shadow mode and live URL checks.
