# Collabio release checklist

Test Supabase aur test partner use karein. **Settings → Automation** ke dono switches shuru mein off rehne chahiye.

| Check | Expected result |
| --- | --- |
| Login → Show password, then Hide password | Masking changes. Entered password stays in the field. |
| Login → Forgot password? | Generic confirmation. Test email opens Reset your password in the same browser. After Save, sign in with the new password and separately verify Google. |
| Tools → AI Request Creator without keys | “API key not set yet” and setup instructions. |
| Set AI_PROVIDER=mock, generate from the tool | Relevance, three variations, copy, and Recent drafts. Choosing a partner opens New Request with five populated fields. |
| Chrome extension → Options → Test connection and save | “Connected.” On a test article, generate, choose a variation and share. Check the five fields and press Create request yourself. Revoke the token and verify the extension asks for a new one. |
| Requests → Reject → Reason | Type, cancel with Escape, check status unchanged, then submit one rejection with a reason. |
| Requests → Change status | In a test deployment without Resend, an eligible reversible change shows Undo for 10 seconds. With Resend configured, the queued-email message appears instead. |
| Requests desktop and phone | Sent/Received pill, partner selector, filters, anchor and target copy, row Chat and floating Chat still available. Bell sits left of the theme switch. Resize sidebar with pointer or arrow keys and reload. |
| Keyboard shortcuts | Ctrl/⌘+K opens search, ? opens help, N opens New Request outside text fields, J/K selects rows, C copies and Ctrl/⌘+Enter submits the New Request form. |
| New Request → fill placement, anchor, target | Precheck chips appear without blocking Create request. Keep existing duplicate preview visible. |
| Live Link Checker | Shadow mode stays default. Compare removed, changed and could-not-check explanations, and try a manual link check. |
| Dashboard → Today | Counts link to relevant workflows. |
| Workspace automation → Preview eligible requests | Shows a count without sending or changing status. In a test workspace with Resend, verify untouched requests warn before closing. Keep Accepted and Live requests untouched. |
| Monthly statements | With a test recipient and statement automation enabled, verify one previous-month attachment on day 1 and one admin summary. Confirm a workspace set to Off gets none. |
| Notification on this device | On a test phone, enable device permission from Profile. Test the three event types, quiet hours, tap deep link and unsubscribe. |
| Team & Invitations → Deleted partners | Use a test deleted partner. Confirm restore, verify request/chat history, then optionally send a fresh invitation. |
| Backups, report and reminder flows | Download a test backup. Chat text appears in new exports. PDF/CSV shows balance timestamp. In GitHub Actions, run Collabio jobs and verify all three endpoints. |
| Existing exchange workflows | Verify bulk status, guest post Published link, emails & confirm actions, digest, error alerts and installation/offline page. |

MFA and Slack controls are outside this release. See the release report for limitations.
