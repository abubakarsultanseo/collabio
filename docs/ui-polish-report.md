# Collabio UI update

Is release ki base aapki uploaded **Collabio-Requests-Theme-and-Tabs-Update(2).zip** hai. Before/after screenshots **docs/ui-screenshots/** aur design guide **docs/ui-guidelines.md** mein hain.

## Pehle aur ab

| Screen | Pehle | Ab |
| --- | --- | --- |
| Requests | Kai toolbar rows aur har request par buttons ki lambi list | Partner aur New Request header mein. Balance expand hone wali ek line mein. Search, status groups, Filters aur Tools compact hain. Desktop table mein Request, Status, Time aur Actions hain. |
| Request row | Copy controls aur doosre actions ke liye zyada jagah lagti thi | Domain clickable hai. Anchor aur target URL ke apne copy icons row mein hain. Status badge, Late chip aur link-health dot apni jagah hain. View aur Chat saamne hain. |
| Requests mobile | Desktop rows phone par stack hoti thin | Request cards, tap par actions ki bottom sheet, aur long-press ya Tools se bulk selection. New Request normal header button hai. |
| New Request aur Details | Form aur details side se khulti thin | Desktop par dono centered pop-ups hain. Lamba content andar scroll hota hai. Create, Create & add another aur Copy request relevant pop-up ke footer mein hain. Phone par full-height sheets hain. |
| Desktop sidebar aur header | Fixed-width sidebar aur page-name search | Drag aur keyboard se sidebar resize hoti hai. Rail mode aur width save hoti hain. Partners aur Workspaces alag hain. Account aur admin links neeche avatar menu mein. Header mein global search, theme aur bell. |
| Notifications | Individual item se read status update hota tha | Bell mein Mark all as read bhi hai. Action current account ke unread items par apply hota hai. |
| Mobile navigation aur Chat | More chhote popup mein khulta tha | Home, Requests, Partners aur More tabs hain. More bottom sheet kholta hai. Floating Chat aur row Chat existing pop-up kholte hain. Open all chats se Chats page milta hai. |
| Dashboard aur partner pages | Purani theme aur mobile tables mein side-scroll | Dashboard ke chaar stats aur recent/attention sections. Quick actions disclosure mein. Partners aur Workspaces mein readable cards. |
| Reports, Statements, Team aur baqi workspace pages | Purane colours aur sizing | Warm surfaces aur shared form controls. Reports, Statements aur Team ki tables phone par labeled rows banti hain. Live Link Checker ke existing scopes milte hain. |
| Login, Accept Invitation aur email request action | Public pages ki spacing alag thi | Centered branded cards aur phone-sized fields. |

## Theme

Naye users ke liye warm cream default hai. Page #f5f3ee aur card #fbfaf7 hai. Filled buttons ke liye #a34d30 use hua hai taake white text readable rahe. Dark mode mein #1f1e1c canvas, #2a2926 card aur #e08a66 accent hai. Header ka theme switch preference save karta hai. Body Inter aur page headings Newsreader use karti hain.

## Purane features kahan milenge

| Feature | Kahan |
| --- | --- |
| Sent, Received, saved partner aur direct links | Requests header aur full-width sliding switch. Navigation se Sent default hai. Direct Received link usi tab mein khulta hai. |
| Server first paint, list cache, older requests aur optimistic create | Requests data flow. Older rows ke liye list ke neeche Load older requests hai. |
| Pending, Live, Cancelled, All, health, type, dates aur export | Status chips aur Filters sheet. Pending & Overdue mein direction filter bhi hai. |
| Exchange ratio, deal aur balance | Requests ki expandable balance row, New Request ka Exchange section aur Edit form. |
| Guest post ke multiple targets, listicle, paste aur published URL | New Request form aur status dropdown ka existing published URL flow. |
| Anchor aur URL copy | Desktop row par separate icons. Phone action sheet aur full details mein copy actions. |
| Full request copy, edit, notes, link check aur delete | Row ke ⋯ menu aur phone action sheet mein. Delete ke liye existing confirmation hai. |
| Presets, density, bulk status aur copy | Filters → Save filter, Tools → Compact view/Select rows, aur bulk bar. |
| Partner scope aur request links | Global search request number, anchor, URL aur notes se search karti hai. Results apni permission ke mutabiq milte hain. |
| Chats, files, emoji, drafts aur receipts | Existing floating ya row Chat pop-up. Chats page search ya pop-up ke Open all chats se. |
| Invitations, permissions, backups, settings aur historical import | Profile menu ke Administration aur Settings links, More aur Requests Tools. |
| Live Link Checker | Tools group aur Requests → Tools → Check live links. |
| Keyboard | Requests mein / table search aur N New Request. Ctrl/⌘ K global search. Esc pop-ups band karta hai. |

Search ka naya read-only endpoint existing request permissions aur Supabase ke existing SEO partner rules use karta hai. Notifications ke existing endpoint par authenticated Mark all as read action add hua hai. Database migrations, RLS policies, email templates, cron, service worker aur deployment settings original files se compare kiye gaye hain.

## Verification

- Typecheck, lint aur production build pass. Existing workflow suite mein 8 se 8 tests pass hue.
- Chromium mein Requests, Dashboard, Chats aur Login ko 360, 390, 768, 1024 aur 1440px par light aur dark mein check kiya. 18 aur routes ko 390px dark par check kiya. Test ki hui Requests table aur pages viewport ke andar fit hue.
- Desktop center pop-ups, phone sheets, full-width switch, keyboard arrows, sidebar drag/rail/reset, saved width, row Chat, dono clipboard buttons, bulk selection aur Live Link Check verify hue.
- Mock server par search ka request scope, denied permission, sign-in requirement, aur Mark all as read ka current-recipient filter verify hua.
- Dono themes ke 26 text/background pairs 4.5:1 ya upar rahe. Inter aur Newsreader production build mein load hue. Package dependencies wahi hain.
- Next.js First Load JS for /requests pehle 253 kB tha, ab 256 kB hai.
- Before/after folders mein 82 screenshots hain. 390px mobile aur 1440px desktop captures dono themes mein hain.

Live Supabase, Google OAuth, Resend delivery, physical iPhone/Android aur Vercel production par verification baqi hai. Screenshots local sample data se hain. Mobile request action sheet ki screenshot after folder mein hai. Phone par refresh Filters → Refresh se milta hai.

## Existing Vercel project par deploy

1. ZIP extract karein. Andar ki **collabio-main** files ko apne existing Git repo mein merge karein. Repo ki environment settings aur Git history apni jagah rakhein.
2. Pehle preview branch par commit aur push karein. **Vercel → Projects → Collabio → Deployments** mein nayi preview row ka **Ready** status dekhein. Preview row khol kar test account se Requests dekhein agar preview domain par Google sign-in configured hai.
3. Production branch ka naam **Vercel → Collabio → Settings → Environments → Production → Branch Tracking** mein dekhein. Preview theek ho to Git repo mein changes usi branch mein merge karein.
4. **Deployments** mein nayi **Production** deployment ka **Ready** status dekhein. Is release ke liye Supabase SQL ya naye environment variables ki zaroorat nahi.

[Vercel Git deploy guide](https://vercel.com/docs/git)

## Phone par check aur install

1. Requests mein Sent/Received switch use karein. Card tap karke View details kholein. Header ka New Request aur bottom-right Chat bhi check karein.
2. Header se theme badlein aur reload karein. More khol kar menu aur account links dekhein.
3. **iPhone Safari** mein **Share → Add to Home Screen** kholein. **Open as Web App** on karke **Add** tap karein. Collabio icon Home Screen par mil jayega. [Apple guide](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
4. **Android Chrome** mein **⋮ → Install and create shortcut → Install** tap karein. Chrome version ke mutabiq **Add to Home screen** bhi nazar aa sakta hai. Collabio icon launcher ya Home Screen mein aayega. [Chrome guide](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)

## Agar ek hissa dobara badalna ho

| Hissa | File |
| --- | --- |
| Theme colours | **src/app/globals.css** ke theme token values edit karein. |
| Default theme | **src/app/layout.tsx** mein default theme aur bootstrap preference edit karein. |
| Sidebar | **src/components/app-navigation.tsx** mein width, groups aur resize controls hain. |
| Requests list | **src/components/request-list-workspace.tsx** mein desktop table aur toolbar hain. |
| Mobile request card | **src/components/requests/request-mobile-card.tsx** mein card style aur selection hain. |
| Request pop-up placement | **src/components/ui/dialog.tsx** mein request placement New Request, View aur Edit ki position control karti hai. |
