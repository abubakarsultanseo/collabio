import type { Metadata } from "next";
import EmailActionConfirmation from "./confirmation";

export const metadata: Metadata = {
  title: "Confirm request action · Collabio",
  referrer: "no-referrer",
};

export default function RequestActionPage() {
  return (
    <main className="app-shell grid min-h-[100dvh] place-items-center px-4 py-6">
      <EmailActionConfirmation />
    </main>
  );
}
