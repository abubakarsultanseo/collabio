import { ChatRealtime } from "@/components/chat/chat-realtime";
import { ChatHost } from "@/components/chat/chat-drawer";
import { Suspense, type ReactNode } from "react";
import NavigationProgress from "@/components/app/navigation-progress";
import AppNavigation from "@/components/app-navigation";
import { Topbar } from "@/components/app/topbar";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  const role = profile?.role ?? "partner";

  return (
    <ChatRealtime userId={user.id}>
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <div className="app-shell">
        <AppNavigation isAdmin={role === "admin"} />
        <ChatHost key={user.id} isAdmin={role === "admin"}>
          <div className="min-w-0 lg:ml-56">
            <Topbar
              profile={{
                avatarUrl: profile?.avatar_url,
                name: profile?.full_name || user.email || "Account",
                email: profile?.email ?? user.email ?? "",
                role,
                status: profile?.account_status ?? "active",
              }}
            />
            <main className="app-content min-w-0 px-4 py-6 sm:px-6 lg:px-8">
              {children}
            </main>
          </div>
        </ChatHost>
      </div>
    </ChatRealtime>
  );
}
