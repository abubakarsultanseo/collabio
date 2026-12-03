# Collabio team and sharing update

## Deployment

1. Open your test project in Supabase and select **SQL Editor → New query**. If the project already has migrations through `0025`, paste and run `supabase/migrations/0026_team_connections_and_request_sharing.sql`. The query should finish successfully. On a fresh test project, apply the migrations in numerical order.
2. Repeat the migration in production after testing. Deploy this ZIP's source to Vercel with the existing project settings and environment variables.
3. Open **Partners**. You should see **Partners**, **Teams**, and **Copy profile link**. The existing account access controls are under **Partners → Partner account access**.
4. Extract the new extension ZIP. In Chrome, open `chrome://extensions`, turn on **Developer mode**, and choose **Load unpacked** with the folder that contains `manifest.json`. If replacing the files in the same folder, click **Reload** on the existing extension instead. The extension should show version `1.1.0`.

## Everyday use

- **Partner profile link.** Open **Partners → Copy profile link**. The other person signs in to request a connection. Accept it under **Partners → Connection requests** to open a workspace. A person without an account should use an invitation.
- **Request link.** Open **Requests → ⋯ → Share request** and create the link. Anyone who receives it can see the current placement preview for seven days. Creating another link replaces the old one. Choose **Revoke link** to close access early. A signed-in participant with request access can choose **Open in Collabio**. Forward the link only to intended viewers.
- **Teams.** An admin can invite coworkers in **Partners → Teams**. Coworkers accept using the invited Google account and invite their own partners from **Partners**. Team membership does not give either account access to the other's partner workspaces. The team owner can remove membership without deleting the coworker's account or workspaces. Private workspace content is excluded from the global admin backup export.
- **Claude extension.** Open a publisher page or enter a domain and add your anchor and target link. Click **Open in Claude**, paste the prepared prompt, and submit it in your Claude account. Copy the result into **Requests → New Request → Paste to auto-fill**. Choose a placement, check the publisher quote, and create the request. The extension's manual handoff uses the site's excerpt when available. The optional **Generate with Collabio API** path still uses the existing token and provider settings.

## Local verification

Run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. Install the fixture dependencies from `tests/integration/package.json` to run `node tests/integration/migrations.mjs` and the browser checks. On your deployed test project, try a Google team invitation, a private partner invitation, an incognito request link, and the Claude handoff.
