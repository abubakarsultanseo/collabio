import { InstallWorker } from "@/components/app/install-worker";
import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import { type ReactNode } from "react";
import { ToastProvider } from "@/components/app/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Collabio",
  description: "Partner outreach workspace",
  appleWebApp: { capable: true, title: "Collabio" },
  icons: {
    icon: "/collabio-favicon.ico",
    apple: "/collabio-192.png",
  },
};

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-heading",
});

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#1f1e1c",
  interactiveWidget: "resizes-content",
};

const themeBootstrap = `
  (function () {
    var preference;
    try { preference = localStorage.getItem("collabio-theme"); } catch {}
    var theme = preference === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    function setThemeColor() {
      var tag = document.querySelector('meta[name="theme-color"]');
      if (tag) tag.content = document.documentElement.dataset.theme === "dark" ? "#1f1e1c" : "#f5f3ee";
    }
    try {
      var raw = localStorage.getItem("collabio-sidebar-width");
      var width = Number(raw);
      if (raw && Number.isFinite(width) && width >= 200 && width <= 360)
        document.documentElement.style.setProperty("--sidebar-expanded-width", width + "px");
      if (localStorage.getItem("collabio-sidebar-collapsed") === "true")
        document.documentElement.dataset.sidebarCollapsed = "true";
    } catch {}
    setThemeColor();
    document.addEventListener("DOMContentLoaded", setThemeColor, { once: true });
  })();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${inter.variable} ${newsreader.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <InstallWorker />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
