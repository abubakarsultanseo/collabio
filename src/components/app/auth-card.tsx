import type { ReactNode } from "react";
import { Brand } from "@/components/app/brand";

export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="app-shell grid min-h-[100dvh] place-items-center px-4 py-6">
      <section className="os-card page-enter w-full max-w-md p-6 sm:p-8">
        <Brand />
        <h1 className="mt-6 text-2xl font-semibold">{title}</h1>
        <p className="mb-6 mt-2 text-sm text-[var(--muted)]">{description}</p>
        {children}
      </section>
    </main>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--red)]"
    >
      {children}
    </p>
  );
}
