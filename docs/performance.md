# Performance Notes

- The existing `getAuthUser()` JWT-claims helper and `src/middleware.ts` session refresh baseline are present in the supplied project and retained.
- New preference writes are a single authenticated API request and validate membership server-side.
- Requests Sent and Received initial lists are fetched in parallel on `/requests`.
- Chat uses Postgres Changes for immediate persisted-message notifications, with a 60-second safety refresh while visible. Chat-related list/unread polling was reduced to 60 seconds.
- No new heavy UI libraries were added, so there is no additional emoji/image-viewer bundle cost in this update.
- Realtime free-plan usage is bounded by open chat subscriptions and the documented 200 concurrent connection assumption. Monitor Supabase Dashboard → Reports → Realtime and keep the 60-second fallback rather than adding more sockets per UI element.
- Storage remains subject to the assumed 1 GB free-plan limit. The private bucket enforces 10 MB per file, but usage monitoring and retention cleanup still need operational setup.

## Updated workflow

Initial Sent and Received data are fetched in parallel after selecting the authorized partner. Cached rows are used during tab changes. Request list hydration includes link health and avoids a separate status query. The New Request drawer and emoji picker are loaded on demand. Chat uses one shared Realtime client; the 60-second safety refresh also reconciles unread indicators and presence.

Link checks are connection-, time- and size-bounded. Concurrent workers process distinct initial hostnames in one invocation. The database prevents concurrent requests to the same normalized host across manual and scheduled checks, and prevents overlapping claims for the same request. Backups, digests, duplicate preview lookup and XLSX parsing have explicit input or batch limits.
