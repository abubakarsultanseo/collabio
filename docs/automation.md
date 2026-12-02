# Workspace automation

Dono email automations default off hain. **Settings → Automation** mein switch on karne se pehle test Supabase, scheduler aur Resend configure karein.

- **Auto-close requests with no response** purani requests check karta hai jo open nahi hui, jin par receiver ne reply ya status change nahi kiya aur jo Accepted, Live ya closed state mein nahi hain. **Preview eligible requests** sirf count dikhata hai. Default 7 days hain, aur warning 2 days pehle aati hai. Agar warning late deliver ho, to poora warning period milta hai. Agar warning email deliver fail ho, request close nahi hoti. Status history aur activity mein auto-cancel entry aati hai.
- **Monthly statements** partner ko previous month ka PDF bhejte hain. Scheduler first day ko admin ke timezone mein check karta hai. Default Asia/Karachi hai. Global switch sab deliveries rokta hai, aur workspace override individually exclude kar sakta hai. Admin ko successful batch ka in-app summary milta hai. PDF par balance calculation ka generation time dikhaya jata hai.
- **Message partner** kisi removed ya changed live link ki request details mein milta hai. Message edit karein, phir email ya in-app notification choose karein. Send button aapke review ke baad hi message bhejta hai.
- **Quick replies** chat composer mein template insert karti hain. Send karne se pehle aap message edit kar sakte hain.
- **Device notifications** Profile mein is device ki permission se on hoti hain. New request, status change aur chat ke switches aur quiet hours alag set kar sakte hain. Push alert mein generic title hota hai. Quiet hours mein push suppress hoti hai aur in-app activity available rehti hai.

## Device notification setup

1. Terminal mein project folder se `npx web-push generate-vapid-keys` chalayein. Public aur private key output milegi.
2. **Vercel → Project → Settings → Environment Variables** mein **VAPID_PUBLIC_KEY**, **VAPID_PRIVATE_KEY**, aur **VAPID_SUBJECT** add karein. Subject workspace contact ho, misal `mailto:admin@example.com`. Private key server par rakhein.
3. **Vercel → Deployments → latest deployment → ⋯ → Redeploy** karein. Collabio **Profile → Notifications on this device → Turn on on this device** dabayein aur browser permission allow karein.
4. iPhone/iPad par iOS/iPadOS 16.4+ aur Home Screen install chahiye. Safari **Share → Add to Home Screen → Add** karein. Home Screen se Collabio khol kar switch on karein.
5. Test partner ke account se test request ya chat bhejein. Receiver ke device par generic Collabio alert aur tap par request/chat khulna chahiye.
