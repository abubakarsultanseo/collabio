import { ChatRealtime } from "@/components/chat/chat-realtime";
import { ChatHost } from "@/components/chat/chat-drawer";
import { Suspense, type ReactNode } from "react";
import NavigationProgress from "@/components/app/navigation-progress";
import AppNavigation from "@/components/app-navigation";
import { KeyboardShortcuts } from "@/components/app/keyboard-shortcuts";
import { Topbar } from "@/components/app/topbar";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { requestChoices } from "@/server/request-page";

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();
  const [profile, requestSummary] = await Promise.all([
    getProfile(user.id),
    requestChoices().catch(() => undefined),
  ]);
  const role = profile?.role ?? "partner";
  const account = {
    avatarUrl: profile?.avatar_url,
    name: profile?.full_name || user.email || "Account",
    email: profile?.email ?? user.email ?? "",
    role,
    status: profile?.account_status ?? "active",
  };
  const pending =
    requestSummary?.options.reduce(
      (total, item) => total + Number(item.received_pending ?? 0),
      0,
    ) ?? 0;

  return (
    <ChatRealtime userId={user.id}>
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <div className="app-shell">
        <AppNavigation profile={account} pending={pending} />
        <ChatHost key={user.id} isAdmin={role === "admin"} privateDirectory={profile?.private_directory}>
          <div className="workspace-main">
            <Topbar role={role} userId={user.id} />
            <KeyboardShortcuts admin={role === "admin"} />
            <main className="app-content px-4 py-6 sm:px-6 lg:px-8">
              {children}
            </main>
          </div>
        </ChatHost>
      </div>
    </ChatRealtime>
  );
}
