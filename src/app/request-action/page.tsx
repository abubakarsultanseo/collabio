import type { Metadata } from "next";
import EmailActionConfirmation from "./confirmation";

export const metadata: Metadata = {
  title: "Confirm request action · Collabio",
  referrer: "no-referrer",
};

export default function RequestActionPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <EmailActionConfirmation />
    </main>
  );
}
