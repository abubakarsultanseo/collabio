import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Clock3,
  Inbox,
  Archive,
  Search,
  LayoutDashboard,
  MessageSquare,
  Link2,
  Settings,
  UserRound,
  ShieldCheck,
  Users,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  mobileLabel?: string;
};

export const workspaceItems: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    mobileLabel: "Home",
  },
  {
    label: "Partners",
    href: "/partners",
    icon: Users,
    mobileLabel: "Partners",
  },
  { label: "Workspaces", href: "/partnerships", icon: ArrowLeftRight },
  {
    label: "Requests",
    href: "/requests",
    icon: Inbox,
    mobileLabel: "Requests",
  },
  { label: "Live Link Checker", href: "/link-checker", icon: Link2 },
  { label: "Format Request", href: "/requests/format", icon: WandSparkles },
  {
    label: "AI Request Creator",
    href: "/ai-request-creator",
    icon: WandSparkles,
  },
  { label: "Notifications", href: "/notifications", icon: Bell },
  { label: "Pending & Overdue", href: "/pending-overdue", icon: Clock3 },
  {
    label: "Chats",
    href: "/messages",
    icon: MessageSquare,
    mobileLabel: "Chats",
  },
  { label: "Monthly Reports", href: "/reports", icon: BarChart3 },
  {
    label: "Exchange Statements",
    href: "/exchange-statements",
    icon: BarChart3,
  },
  { label: "Domain History", href: "/domain-history", icon: Search },
  { label: "Activity History", href: "/activity-history", icon: Activity },
];

export const adminItems: NavItem[] = [
  { label: "Partner Permissions", href: "/permissions", icon: ShieldCheck },
  { label: "Team & Invitations", href: "/team", icon: Users },
  { label: "Import requests", href: "/requests/import", icon: Inbox },
  { label: "Backups", href: "/backups", icon: Archive },
  { label: "Error alerts", href: "/errors", icon: Activity },
];

export function isActivePage(path: string, href: string) {
  return path === href || path.startsWith(href + "/");
}

export function workspaceNav(isAdmin: boolean) {
  if (isAdmin) return workspaceItems;
  return workspaceItems
    .filter((item) => item.href !== "/ai-request-creator")
    .map((item) =>
      item.href === "/messages"
        ? { ...item, label: "Chat with Abubakar", mobileLabel: "Chat" }
        : item,
    );
}

export const profileItem: NavItem = {
  label: "Profile",
  href: "/profile",
  icon: UserRound,
};
export const settingsItem: NavItem = {
  label: "Settings",
  href: "/settings",
  icon: Settings,
};

export const coreNavigation = [
  "/dashboard",
  "/requests",
  "/partners",
  "/partnerships",
  "/notifications",
  "/pending-overdue",
  "/reports",
].map((href) => workspaceItems.find((item) => item.href === href)!);
export const toolsNavigation = workspaceItems.filter((item) =>
  [
    "/exchange-statements",
    "/domain-history",
    "/activity-history",
    "/link-checker",
    "/requests/format",
    "/ai-request-creator",
  ].includes(item.href),
);

export function selectedNavigation(path: string, href: string) {
  if (href === "/requests") {
    return [
      "/requests",
      "/requests/inbox",
      "/requests/sent",
      "/requests/bring-your-sheet",
    ].includes(path);
  }
  return isActivePage(path, href);
}
