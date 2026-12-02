import { redirect } from "next/navigation";
import { AuthCard } from "@/components/app/auth-card";
import { PasswordSignIn } from "@/components/app/password-sign-in";
import { GoogleSignIn } from "@/components/app/google-sign-in";
import { googleErrors, isGoogleError } from "@/lib/google-sign-in";
import { returnPath } from "@/lib/return-path";
import { getWorkspaceAccess } from "@/server/auth";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; forgot?: string }>;
}) {
  const { next, error, forgot } = await searchParams;
  const destination = returnPath(next);
  if (next && !error && (await getWorkspaceAccess()).state === "active")
    redirect(destination);
  return (
    <AuthCard
      title="Sign in to Collabio"
      description="Use the email address invited to your workspace."
    >
      <div className="space-y-5">
        <GoogleSignIn
          next={destination}
          initialError={isGoogleError(error) ? googleErrors[error] : undefined}
        />
        <p className="flex items-center gap-3 text-xs text-[var(--muted)] before:h-px before:flex-1 before:bg-[var(--border)] after:h-px after:flex-1 after:bg-[var(--border)]">
          Or sign in with email
        </p>
        <PasswordSignIn next={destination} startForgot={forgot === "1"} />
      </div>
    </AuthCard>
  );
}
