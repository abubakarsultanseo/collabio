import { InstallWorker } from "@/components/app/install-worker";
import type { Metadata } from "next";
import { type ReactNode } from "react";
import { ToastProvider } from "@/components/app/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Collabio",
  description: "Partner outreach workspace",
  appleWebApp: { capable: true, title: "Collabio" },
  icons: { apple: "/collabio-192.png" },
};

const themeBootstrap = `
  (function () {
    var preference;
    try { preference = localStorage.getItem("collabio-theme"); } catch {}
    document.documentElement.dataset.theme =
      preference === "light" || preference === "dark" ? preference : "dark";
  })();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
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
