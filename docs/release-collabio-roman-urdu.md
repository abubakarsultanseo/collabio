# Collabio update

Is ZIP ka base uploaded **Collabio-Email-Password-Dark-Default(1).zip** hai. Dark theme default hai. Sent/Received pill, row Chat aur floating Chat ke open controls pehle jaisi jagah par hain.

| Hissa | Update |
| --- | --- |
| Sign in | Forgot password, Show/Hide password aur Supabase recovery flow. Google aur email/password dono options hain. |
| AI Request Creator | Admin-only tool aur Chrome extension. OpenAI, Claude ya mock provider se teen variations. Copy aur Share to partner se draft taiyar hota hai. Create request aap manually dabate hain. |
| Requests | Rejection reason focus aur submit guard, safe Undo, link-health legend, placement precheck, keyboard shortcuts aur link follow-up. |
| Header aur sidebar | Search available width leta hai. Bell theme switch ke left par hai. Sidebar resize pointer ko follow karta hai aur width yaad rakhta hai. |
| Dashboard aur team | Today list aur deleted partner restore. Existing requests aur chats original account ke saath rehte hain. |
| Automation | Auto-close warning, monthly statement email, device push aur chat quick replies. Partner emails wali nayi automations default off hain. |
| Scheduler, backup aur reports | Ek 30-minute GitHub workflow, naye backups mein chat text aur statements mein balance ka generation time. |

## SQL files

| Migration | Kaam |
| --- | --- |
| 0020 | AI drafts, server-side usage cap aur hashed extension tokens. |
| 0021 | Admin-only original partner restore, original login check aur audit. |
| 0022 | Dashboard Today ke counts ka read-only aggregate. |
| 0023 | Removed/changed link follow-up ka verified recipient, notification aur unique audit record. |
| 0024 | Stale request warning, safe close, statement override, retry leases aur admin summary. |
| 0025 | Device push subscriptions, event controls, quiet hours aur delivery outbox. |

## Pehle test deployment

1. **Supabase Dashboard → test project → SQL Editor → New query**. Agar 0019 already applied hai, **0020 → 0021 → 0022 → 0023 → 0024 → 0025** order mein ek file per query run karein. Har query ka **Success** check karein.
2. **Supabase → Authentication → URL Configuration → Redirect URLs** mein apna test origin plus `/auth/password/recover` add karein. Test reset mail usi browser mein kholein. Production ke liye production origin bhi allowlist karein.
3. **Vercel → Project → Settings → Environment Variables** mein Preview ke liye test Supabase values rakhein. Mock demo ke liye **AI_PROVIDER=mock** set karein. Jab real keys ready hon, **OPENAI_API_KEY** aur/or **ANTHROPIC_API_KEY** add karein aur forced **AI_PROVIDER=mock** hatayein. Default models **gpt-5.4-mini** aur **claude-haiku-4-5-20251001** hain. **OPENAI_MODEL** aur **ANTHROPIC_MODEL** optional hain.
4. **Vercel → Deployments → latest preview → ⋯ → Redeploy**. Preview mein **Tools → AI Request Creator** par Mock mode check karein. Device push chahiye to VAPID steps [Automation](automation.md) mein hain.
5. GitHub repo mein purani teen workflows hata kar **collabio-jobs.yml** rakhein. **Settings → Secrets and variables → Actions** mein **CRON_SECRET** aur **APP_URL** check karein. **Actions → Collabio jobs → Run workflow** par teen checks dekhein.
6. Extension ke liye ZIP extract karein. Chrome **chrome://extensions → Developer mode → Load unpacked** se folder load karein. Collabio **Tools → AI Request Creator → Chrome extension and device tokens → Generate token** se token le kar Chrome extension **Options → Test connection and save** mein use karein. **Connected** aana chahiye.
7. [Manual test checklist](manual-test-checklist.md) run karne ke baad production migrations isi order mein apply karein. Phir reviewed branch merge karein aur Vercel ki Production deployment check karein.

## Verification

- Upload ke baseline aur updated code par TypeScript, ESLint aur production build chalaye. Node tests mein 16 checks pass hue.
- Local database mein migrations 0001–0025 replay hui. AI cap, admin restore permissions aur repeat call, Today aggregate, stale warning/close, monthly statement dedupe aur push queue check hue.
- Playwright ne test Supabase ke saath login eye button, reset request aur password update, AI mock draft/token lifecycle, share ki paanch fields, manual Create request, shortcuts, rejection reason/cancel/simulated update, Undo, sidebar resize aur header widths verify kiye. Teen cron endpoints ne secret ke baghair 401 diya. Test secret ke saath repeat runs pass hue.
- Screenshots set mein 390px aur 1440px app views aur extension Options, idle, loading, result aur revoked-token error hain. Extension UI ke liye Chromium aur simulated Chrome APIs use hui. Full Chrome installation browser aur live accounts par verify karni baqi hai.
- Next build par Requests First Load JS **256 kB → 259 kB**. AI Request Creator **189 kB** First Load JS hai. Existing UI font aur dark default preference same theme logic use karte hain.
- Peek checklist mein existing request pill, Chat controls, partner selection, anchor/target copy, row status aur bulk paths source mein preserve hain. Live Google OAuth, realtime do-device sync, production link checks, signed Storage downloads, Resend/email action links, PWA installation aur live push manual checklist mein hain.

## Decisions aur limitations

- Undo ka button eligible reversals mein 10 seconds aata hai. Resend configured ho to existing status-change email queue ho sakti hai, is liye aise changes aur unke number shortcuts Undo offer nahi karte. Reject aur Cancel status menu se hi hote hain.
- Auto-close ke liye receiver ko warning email deliver honi chahiye. Late delivery hone par poora warning period milta hai. In-app settings se automation kisi waqt band ki ja sakti hai.
- Justin ke live data ko yahan verify karne ke liye access available nahi tha. [Partner recovery](partner-recovery.md) mein read-only SQL diya hai. Hard-deleted account ka automatic re-link add nahi kiya. Original account aur old workspaces ki mapping live review chahiye.
- Admin MFA is release mein add nahi ki. Auth, browser-side Supabase access aur recovery paths par complete AAL2 enforcement verify karna baqi hai. Optional Slack feature bhi add nahi kiya.
- Live Supabase/Google, Resend, published site bot behavior, real AI keys, Vercel/GitHub schedule, Chrome installed extension aur iPhone/Android push ka final test apne test accounts par karein.

## Rollback

| Hissa | Code files |
| --- | --- |
| Sign-in changes | `src/components/app/password-sign-in.tsx`, login page, reset-password page aur `src/app/auth/password/{forgot,recover}` |
| UI aur shortcuts | `src/components/app-navigation.tsx`, `src/components/app/{topbar,command-menu,theme-toggle,keyboard-shortcuts}.tsx`, `src/components/unified-requests-workspace.tsx` |
| AI aur extension | `src/app/(admin)/ai-request-creator`, `src/app/api/{ai,extension}`, `extension/`, nav entry aur New Request prefill |
| Automation | Pehle **Settings → Automation** se off karein. Code ke liye `src/server/workspace-automation.ts`, API/Settings UI aur workflow endpoint integration. |
| Push | Profile se is device par switch off karein. Code ke liye `src/app/api/push`, `src/server/web-push.ts`, Profile component, service worker handlers aur SQL push triggers. |
| Recovery | `src/components/team-admin-panel.tsx`, `src/app/api/team/restore`, Team listing aur invitation addition. |
| GitHub | Sirf ek scheduler active rakhein. `.github/workflows/collabio-jobs.yml` aur previous files ki scheduling saath review karein. |

Applied SQL reverse karne ke liye reviewed migration use karein. Published code rollback ke saath live tables manually delete karne ki zaroorat nahi.
