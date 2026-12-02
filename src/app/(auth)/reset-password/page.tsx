import Link from "next/link";
import { AuthCard } from "@/components/app/auth-card";
import { ResetPasswordForm } from "@/components/app/reset-password-form";

export const metadata = {
  title: "Reset password",
  referrer: "no-referrer" as const,
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const { expired } = await searchParams;
  return (
    <AuthCard
      title="Reset your password"
      description="Use a new password for your Collabio account."
    >
      {expired ? (
        <p role="alert">
          This reset link has expired or was opened in a different browser.{" "}
          <Link href="/login?forgot=1" className="underline">
            Request a fresh link
          </Link>
          .
        </p>
      ) : (
        <ResetPasswordForm />
      )}
    </AuthCard>
  );
}
