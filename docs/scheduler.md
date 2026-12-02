# Collabio scheduler

1. GitHub → repository → **Settings → Secrets and variables → Actions → Secrets** mein Vercel wala CRON_SECRET set karein.
2. **Variables → New repository variable** mein APP_URL set karein, misal https://collabio.online.
3. Repo ki default branch mein `.github/workflows/collabio-jobs.yml` add karein. Agar files upload karke update kar rahe hain, `reminders.yml`, `link-checks.yml` aur `workflow-jobs.yml` purane workflow files delete karein.
4. **Actions → Collabio jobs → Run workflow** se check karein. Configuration check aur teen endpoints ka order run log mein nazar aayega.

30 din × 48 runs = 1,440 jobs. Har job ek minute ke andar ho to takreeban 1,440 billed minutes. GitHub per job round up karta hai, is liye slow runs, retries aur doosre workflows usage barha sakte hain. GitHub billing mein actual usage dekhein. Free external cron provider, misal cron-job.org, bhi ye authenticated HTTPS GET endpoints call kar sakta hai. Ek hi scheduler active rakhein.

Digest database user/local-date lease use karta hai. Weekly backup Sunday UTC 02:00 ke baad existing weekly marker claim karta hai. Link checks existing lease use karte hain. Reminders processed row aur email idempotency key check karte hain.
