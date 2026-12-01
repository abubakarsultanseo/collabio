# Collabio UI update

Is ZIP mein poora Collabio project hai. Screen comparisons `docs/ui-screenshots/` mein hain. Future UI changes ke liye `docs/ui-guidelines.md` dekhein.

## Pehle aur ab

| Screen | Pehle | Ab |
| --- | --- | --- |
| App shell | Sidebar mein poori list khuli thi. Mobile ka More menu chhota popup tha. | Desktop par Dashboard, Requests, Chats aur Partners saamne hain. More aur Administration zaroorat par khulte hain. Phone par Home, Requests, Chats aur More tabs hain. More ek bottom sheet kholta hai. |
| Top bar aur theme | Top bar par theme aur chats ke extra buttons the. Naye users dark theme mein khulte the. | Search, notifications aur account menu top bar mein hain. Dark theme account menu aur mobile More sheet se milti hai. Naye users ke liye light theme hai. Saved theme dobara kholne par apply hoti hai. |
| Requests | Partner name, chips aur tools alag alag rows mein the. Har request ki row par kaafi buttons dikhte the. | Partner aur New Request upar hain. Sent/Received switch, exchange balance, search aur filters ke baad list aati hai. Desktop row par View, Chat aur ⋯ hain. Phone par request card action sheet kholta hai. |
| Partner picker aur bulk actions | Lambi partner list ke search aur select alag controls the. Row selection hamesha dikhti thi. | Chhoti list chips mein aur lambi list ek searchable picker mein aati hai. Tools → Select rows se bulk bar aati hai. Phone par request ko daba kar hold karne se bhi selection shuru hoti hai. |
| New Request, details aur edit | Actions tak pohanchne ke liye form ke end tak scroll karna padta tha. | Drawer ka title aur Create buttons scroll par nazar aate hain. Mobile details aur edit full-screen sheets mein hain. Paste to auto-fill zaroorat par khulta hai. |
| Dashboard | Metrics aur quick-action tiles ki kai layers thin. | Chaar headline numbers ke baad Recent requests aur Needs attention lists hain. Partner workspaces dashboard ke disclosure mein hain. |
| Chats | Contact list se chat floating window mein khulti thi. | Desktop Chats mein list aur conversation side by side hain. Phone par thread full-screen khulta hai aur back arrow contact list par laata hai. |
| Partners aur workspace detail | Do milte-julte sidebar labels aur create form page par khula tha. | Sidebar mein Partners ka ek entry point hai. Saved partner sites ka link andar milta hai. Workspace mein single aur bulk creation New request sheet mein hain. |
| Notifications, Pending &amp; Overdue, Live Link Checker, Activity aur Domain History | Layout aur controls ki sizing page ke hisaab se badalti thi. | Shared theme, cards, labels, focus aur mobile touch sizing apply hoti hai. Pending &amp; Overdue bhi nayi request list use karta hai. |
| Reports, Statements, Team, Permissions, Backups, Errors, Settings aur Profile | Kuch tables mobile par side-scroll karti thin. | Monthly Reports, Statements aur Team ki tables phone par labeled cards ki tarah stack hoti hain. Baqi screens shared spacing, controls aur card style use karti hain. |
| Login, invitation aur email request action | Public pages ki spacing aur card style alag thi. | Teeno mein centered, branded card aur mobile-size controls hain. |

## Purane features kahan milenge

| Feature | Kahan |
| --- | --- |
| Sent, Received, partner memory, counts aur direct request links | Requests header, tabs aur URL. Menu se kholne par Sent default hai. |
| First paint, cache, optimistic create aur older requests | Requests list aur neeche Load older requests. New Request submit ke baad Sent list update hoti hai. |
| Exchange ratio, balance aur link slots | Patli balance line expand karein. New Request mein Exchange section hai. |
| Link insertion, guest post, listicle, guest post ke kai links aur published URL | New Request form. Live status mein published URL field usi flow mein aati hai. |
| Original aur Edited Content, clipboard aur link actions | Request details ki Copy action aur row ke ⋯ ya mobile action sheet mein Copy request, Copy anchor text, Copy target URL aur Open placement page. |
| Link health, current-view checks aur check history | Filters → Link health, Tools → Check live links, row → Check link, aur details ke andar Link history. Live Link Checker More mein hai. |
| Presets, export, refresh aur date/type/status filters | Filters sheet. Direction filter Pending &amp; Overdue mein milta hai. Requests mein Sent/Received switch isi kaam ke liye hai. |
| Compact view, bulk status aur copy | Tools → Compact view ya Select rows. Selection bar mein Copy selected aur Change status hain. |
| Request chat, notes, edit, delete aur domain history | Desktop row ya mobile card ki action sheet. Admin-only actions apni existing permissions se control hote hain. |
| Format Request aur Bring your old sheet | Requests → Tools. Format Request sidebar ke More mein bhi hai. Admin Import requests Administration mein hai. |
| Single aur bulk workspace requests | Partners → workspace → New request → One request ya Bulk entry. |
| Chat uploads, drafts, reactions, read receipts aur typing | Existing chat thread aur composer. |
| Invitations, permissions, backups, email jobs aur reports | Existing pages aur server flows. Sidebar ki Administration aur More groups se kholein. |

Notification preview response mein ek optional `unreadRequests` count add hua hai. Requests badge isi existing refresh ke saath update hota hai. Database migrations, RLS files, service worker, emails, cron aur request/chat write endpoints original project ke jaise hain.

## Tests aur limits

- `npm run typecheck`, `npm run lint` aur production `npm run build` pass. Existing workflow tests 8 mein se 8 pass.
- Playwright Chromium mein Requests, Dashboard, Chats aur Login 360, 390, 768, 1024 aur 1440px par dono themes mein check kiye. Page-level horizontal scroll detect nahi hua. 18 aur routes 390px dark mode mein open karke check kiye.
- Keyboard se partner search, Sent/Received arrows, browser Back, Filters, row menu, mobile sheet aur focus return check kiye. Mock workspace mein mobile long-press selection, Create & add another, Check live links aur dark theme reload bhi test kiye. Partner view mein Administration hide hoti hai aur Live Link Checker ke teen tabs hain.
- Light aur dark mein text, status aur primary button ke 22 token pairs check kiye. Sab 4.5:1 ya upar the. Inter build mein Google se load hua. App ke package dependencies mein koi addition nahi.
- `/requests` ka Next.js First Load JS **253 kB se 248 kB** hua. Chat thread ab kholne par load hota hai.
- `docs/ui-screenshots/` mein 82 PNG captures hain. Har before/after folder mein 390px aur 1440px ki light aur dark captures hain.

Live Supabase, Google OAuth sign-in, Resend delivery, Vercel production, real devices aur unke installed app mode ko directly test nahi kiya. Browser screenshots mock partners aur mock requests se banaye gaye hain. Request action sheet pehle version mein maujood nahi thi, isliye uski image sirf `after` mein hai. Pull-to-refresh optional tha. Filters → Refresh se request list update hoti hai.

## Existing Vercel project par update karna

1. ZIP extract karein. Andar ke `collabio-main` folder ki files apne existing connected repo mein merge karein. Repo ki local env file aur Git history apni jagah rakhein.
2. Pehle ek preview branch par commit aur push karein. **Vercel → Projects → Collabio → Deployments** khol kar us branch ki nayi deployment ka status **Ready** dekhein. Preview kholne ke liye deployment ki row select karein. Agar preview domain par Google sign-in pehle se configured hai to test account se Requests kholein.
3. Jab preview theek lage, production branch confirm karein. **Vercel → Collabio → Settings → Environments → Production → Branch Tracking** mein branch ka naam milta hai. Repo mein apni preview branch ko us production branch mein merge karein.
4. **Vercel → Collabio → Deployments** mein nayi **Production** deployment ka **Ready** status dekhein. Existing Vercel environment variables se build chalega. Is update ke liye Supabase SQL chalane ki zaroorat nahi.

[Vercel Git deploy guide](https://vercel.com/docs/git) · [Vercel Deployments guide](https://vercel.com/docs/deployments/managing-deployments)

### Phone par check aur install

1. Live site kholein. **Requests** par Sent pehle active hoga. Partner choose karein, Received par switch karein, card tap karke **View details** kholein aur **+** se New Request form dekhein.
2. **Chats** kholein, contact choose karein aur keyboard khol kar dekhein ke composer nazar aa raha hai. **More → Dark theme** toggle karke page reload karein.
3. **iPhone Safari** mein **Share → Add to Home Screen** kholein. **Open as Web App** on karke **Add** tap karein. Collabio icon Home Screen par nazar aayega. [Apple guide](https://support.apple.com/guide/iphone/iphea86e5236/ios)
4. **Android Chrome** mein **⋮ → Install and create shortcut → Install** tap karein. Chrome version ke hisaab se menu mein **Add to Home screen → Install** bhi nazar aa sakta hai. Collabio icon Home Screen ya launcher mein aayega. [Chrome guide](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)

## Agar kisi ek cheez ka look badalna ho

| Hissa | File aur chhota rollback |
| --- | --- |
| Sidebar aur mobile tabs | `src/components/app-navigation.tsx` mein labels, spacing aur groups badlein. Purana sidebar poora restore karte waqt `src/app/(admin)/layout.tsx` ki desktop margin bhi uski width se match karein. |
| Requests desktop list | `src/components/request-list-workspace.tsx` mein desktop table block ya toolbar ki styling badlein. Poora purana component restore karna ho to `unified-requests-workspace.tsx` bhi usi version se restore karein. |
| Mobile request cards | `src/components/requests/request-mobile-card.tsx` card ke padding, border aur selection ko control karti hai. Card ke andar dikhne wali fields `request-list-workspace.tsx` ki mobile list mein hain. |
| Theme default | `src/app/layout.tsx` mein default dataset aur bootstrap value badlein. Dono themes ke colours `src/app/globals.css` mein hain. |
