# Collabio update setup

Is release mein aapki supplied ZIP ka existing code base use hua hai. Pehle Preview par test karein. Live project mein SQL, Vercel ya GitHub settings is ZIP se khud change nahi hoti.

## 1. Supabase mein SQL lagayein

1. Supabase Dashboard → apna **test project** → **SQL Editor** → **New query** open karein.
2. Agar aapke project mein migrations 0001–0014 tayari se lagi hain aur 0015 nahi lagi, pehle ZIP ke `supabase/migrations/0015_realtime_chat_and_preferences.sql` ka full content paste karein aur **Run** dabayein. Agar 0015 pehle se applied hai, is step ko skip karein.
3. Phir ye files order mein, ek ek **New query** mein run karein. Har file ke baad success message dekhein. Kisi file mein error aaye to agla SQL run karne se pehle error ki copy save kar lein.

   | File | Kya add karti hai |
   | --- | --- |
   | `0016_workflow_actions_and_lookup.sql` | Email action tokens, status revision, rate limits, duplicate aur domain lookup. |
   | `0017_link_checker.sql` | Link health, check history, scheduler run logs, due queue aur alerts outbox. |
   | `0018_chat_realtime_controls.sql` | Private chat policies, reaction state, file upload tickets, read receipts aur presence preferences. |
   | `0019_workflow_jobs_and_backups.sql` | Digest schedule, private backup metadata, error events, partner counts aur exchange statements. |

4. **Storage** open karein. `chat-attachments` aur `workflow-backups` private buckets dikhein ge. SQL in buckets ko banata hai. Inhein manually public na karein.
5. **Database → Publications** mein `supabase_realtime` ki table list check karein. Ismein `request_comments`, `direct_chat_messages`, `message_reactions`, aur `notifications` honi chahiye. Migrations in tables ko automatically add karti hain jab publication available ho.
6. **Realtime → Settings** mein **Allow public access to channels** review karein. Collabio ka naya code private channels use karta hai. Agar ye Supabase project kisi aur public-channel app ka bhi backend hai, us app ke setup ko review karke hi ye project-wide setting change karein. Setting save hone par existing socket connections reconnect karte hain.

## 2. GitHub aur Vercel

1. Updated ZIP extract karein. `collabio-main/` ke andar ki files apne GitHub repo ke root mein **new branch** par upload karein. Hidden folder `.github/workflows` bhi include karein.
2. Vercel → **Project → Settings → Environment Variables** par existing Supabase URL, public anon key, server-only service-role key, Resend, aur Google login values verify karein. `NEXT_PUBLIC_SITE_URL` mein aapke Collabio deployment ka exact HTTPS URL aur `CRON_SECRET` mein existing shared secret ho. **Preview** environment ke liye test database use karein. Repo ke `vercel.json` mein Tokyo `hnd1` configured hai.
3. **Vercel → Deployments** par branch ka Preview ready hone ka wait karein. Admin aur partner login se Requests page open karke confirm karein.
4. Production par move karte waqt, apne production Supabase project mein required migrations isi order se run karein. Phir branch merge karein aur Vercel mein successful Production deployment verify karein.
5. GitHub → **Settings → Secrets and variables → Actions → Secrets**. `CRON_SECRET` ka value server ke `CRON_SECRET` se match hona chahiye. GitHub logs ya screenshot mein value share na karein.
6. Isi screen par **Variables → New repository variable**. Name `APP_URL` aur value aapka Production HTTPS origin rakhein, jaise `https://www.collabio.online`. **Add variable** ke baad naam list mein dekhein.
7. GitHub → **Actions → Collabio jobs → Run workflow**. Log mein configuration check aur reminders, link checks, aur workflow jobs ke steps dekhein. GitHub scheduled jobs default branch se chalte hain. Naya workflow merge karte waqt purani teen scheduler files remove karein.

## 3. Live Link Checker ko test karein

1. **Link Checker → Test a URL** mein known placement URL, exact anchor aur destination paste karein. Result aur final URL check karein.
2. Ek known published article jismein link missing ho test karein. Pehli genuine miss **Not found · rechecking** dikhayegi. Default rule mein doosri qualifying miss kam az kam do ghante baad chahiye.
3. Bot challenge ya timeout par **Could not check** expect karein. Aise check removal count nahi barhate. Pending guest post ko test karne ke liye published URL chahiye.
4. Kuch din shadow-mode results compare karne ke baad **Settings → Link Checker** mein **Link checker alerts and automatic Live status** select karein aur **Save settings** dabayein. Ye switch default Off hai.
5. Auto-detected request ke details mein **Show check history → Undo auto-Live** se prior status restore hota hai aur same request ka check pause hota hai. Ready hon to **Resume checking** dabayein.

## 4. Do accounts se test karein

1. Browser A mein admin aur Browser B mein partner login karein. Ek doosre ko direct aur request chat mein message bhejein. Doosri page par unread badge bhi check karein.
2. Dono taraf ek hi conversation khol kar typing, reaction toggle, reply, edit/delete, delivered/read ticks aur last seen check karein. Ek account par last seen hide karke dono sides ka view check karein.
3. File menu, drag-and-drop aur screenshot paste use karein. Image thumbnail, upload progress aur download check karein. Ek allowed file aur ek blocked type test karein. Unrelated partner account se chat aur attachment access confirm karein.
4. Partner chip aur Sent/Received select karein. Reload aur doosre browser par last partner check karein. **New Request → Paste & auto-fill → Create & add another**, Copy request, duplicate notice, status selection aur legacy inbox link test karein.
5. Test request email ke action link ko open karein. **Confirm** se pehle request status check karein, phir confirm aur replay test karein. Guest post Mark Live par zaroori published URL dein. Reject par reason required hai.
6. **Profile & preferences** mein timezone, digest hour aur quiet hours save karein. Hourly job aur digest check karein. **Exchange Statements** mein month select karke PDF, CSV aur admin-only Email to partner test karein.
7. **Backups → Back up now** dabayein. File download aur private access check karein. **Bring your old sheet** mein sample CSV aur XLSX preview karein. Mobile par Android Chrome ka install option ya iOS Safari ka **Share → Add to Home Screen** test karein.

## 5. Backup restore aur limits

- Backup ek gzip-compressed JSON export hai. **Backups → Download** se file save karein aur gzip extract karein. Restore karne ke liye pehle alag Supabase test project banayein aur usmein same migrations apply karein. Admin data ko existing IDs aur foreign-key order ke saath review kare. Live DB restore se pehle test project mein rows, balances aur auth mapping verify karein. Is ZIP mein automatic restore tool nahi hai.
- Naye backups mein chat message text, notes, requests aur exchange records hain. Auth credentials, token hashes aur Storage files export se bahar hain. Workspace aur chat files ke liye Storage backup alag rakhna hoga agar aapko full disaster recovery chahiye.
- **Supabase Dashboard → Usage → Storage** mein file/bucket usage aur **Realtime → Reports** mein connections check karein. Chat files aur backups storage quota share karte hain. Default retention 8 backups hai, jo admin Settings mein adjust hoti hai.
- Link checks plain HTML se hoti hain. Bot challenges aur JavaScript-only pages ka result **Could not check** ho sakta hai. Scheduled queues bounded batches mein chalti hain, is liye bari batch agle runs mein complete hoti hai.
- Monthly exchange statement month ki activity ke saath download ke waqt ka running balance dikhati hai. Purane month ke end ka historical balance snapshot is version mein available nahi.

References [Supabase Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization), [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes), [GitHub Actions variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables), [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets), [Vercel Project Settings](https://vercel.com/docs/project-configuration/project-settings).

Scheduler ke naye steps [scheduler.md](scheduler.md) mein hain.


## Is release ki migrations aur password reset

1. **Supabase Dashboard → test project → SQL Editor → New query**. ZIP ke `supabase/migrations/` se **sirf unapplied** SQL files number order mein chalayein. Agar 0019 already applied hai, **0020 se 0025** tak ek file per query run karein. Har baar **Success** dekhein. Fresh test database mein 0001 se shuru karein.
2. **Supabase → Authentication → URL Configuration → Redirect URLs → Add URL** mein `https://YOUR-COLLABIO-DOMAIN/auth/password/recover` add karein. Test domain ke liye test project's exact preview URL plus same path add karein. **Save changes** dabayein. **Site URL** mein existing production URL verify karein.
3. **Supabase → Authentication → Email Templates → Reset Password** mein default confirmation link template verify karein. Existing customized template recovery confirmation link use kare. Password reset mail Supabase Auth bhejta hai. **Authentication → SMTP Settings** mein apni test delivery setup check karein.
4. Collabio **Sign in → Forgot password? → Send reset link**. Mail usi browser mein open karein. **Reset your password** page se save karke email/password se sign in karein. Google sign-in bhi test karein.
5. OpenAI/Claude ya mock setup ke liye [AI Request Creator](ai-request-creator.md), Chrome token ke liye [Extension](extension.md), push ke liye [Automation](automation.md) aur Justin ke check ke liye [Partner recovery](partner-recovery.md) follow karein.
