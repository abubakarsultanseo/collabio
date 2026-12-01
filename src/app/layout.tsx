import { InstallWorker } from "@/components/app/install-worker";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { type ReactNode } from "react";
import { ToastProvider } from "@/components/app/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Collabio",
  description: "Partner outreach workspace",
  appleWebApp: { capable: true, title: "Collabio" },
  icons: { apple: "/collabio-192.png" },
};

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#f6f7f9",
  interactiveWidget: "resizes-content",
};

const themeBootstrap = `
  (function () {
    var preference;
    try { preference = localStorage.getItem("collabio-theme"); } catch {}
    var theme = preference === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    function setThemeColor() {
      var tag = document.querySelector('meta[name="theme-color"]');
      if (tag) tag.content = document.documentElement.dataset.theme === "dark" ? "#111315" : "#f6f7f9";
    }
    setThemeColor();
    document.addEventListener("DOMContentLoaded", setThemeColor, { once: true });
  })();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={inter.variable}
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
