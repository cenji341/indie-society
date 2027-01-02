import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { Wordmark } from "@/components/layout/wordmark";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Auth pages render dynamically so the per-request CSP nonce is applied to
  // Next.js framework scripts (static pre-rendering cannot carry a nonce).
  await connection();
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.35] darkroom-grid"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-40 top-0 h-[520px] w-[520px] rounded-full bg-accent/[0.06] blur-3xl"
        aria-hidden="true"
      />

      <header className="relative z-10">
        <div className="safe-header container-page flex min-h-20 items-center justify-between gap-3">
          <Wordmark />
          <Link
            href="/films"
            className="inline-flex items-center gap-2 rounded-sm px-2 py-2 text-sm text-secondary transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">Catalogue</span><span className="hidden sm:inline">Back to the catalogue</span>
          </Link>
        </div>
      </header>

      <main id="main" className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="cinema-enter w-full max-w-[440px]">{children}</div>
      </main>

      <footer className="safe-footer relative z-10 py-6 text-center text-xs text-muted">
        <p>
          Independent cinema, considered.{" "}
          <Link href="/privacy" className="underline-offset-4 hover:text-secondary hover:underline">
            Privacy
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="underline-offset-4 hover:text-secondary hover:underline">
            Terms
          </Link>
        </p>
      </footer>
    </div>
  );
}
