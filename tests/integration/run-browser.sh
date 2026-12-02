#!/usr/bin/env bash
set -eu
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
export NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-anon
export SUPABASE_SERVICE_ROLE_KEY=fixture-role
export CRON_SECRET=collabio-local-cron
export COLLABIO_QA_OUTPUT="${COLLABIO_QA_OUTPUT:-$root/tests/integration/.qa}"
mkdir -p "$COLLABIO_QA_OUTPUT/tmp" "$COLLABIO_QA_OUTPUT/screenshots"
export TMPDIR="$COLLABIO_QA_OUTPUT/tmp"
unset RESEND_API_KEY OPENAI_API_KEY ANTHROPIC_API_KEY AI_MOCK AI_PROVIDER VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT
npm run build
node tests/integration/fixture.mjs >"$COLLABIO_QA_OUTPUT/fixture.log" 2>&1 &
fixture=$!
AI_PROVIDER=mock node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000 >"$COLLABIO_QA_OUTPUT/mock-app.log" 2>&1 &
app=$!
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3001 >"$COLLABIO_QA_OUTPUT/no-key-app.log" 2>&1 &
no_key=$!
trap 'kill "$fixture" "$app" "$no_key" 2>/dev/null || true' EXIT
for k in $(seq 1 50); do
  if curl --noproxy '*' -sS --fail http://127.0.0.1:3000/login >/dev/null 2>&1; then break; fi
  sleep .2
done
node tests/integration/browser.mjs
node tests/integration/extension-browser.mjs
