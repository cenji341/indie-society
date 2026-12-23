import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function SubmitLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/submit");
  return (
    <div className="container-page w-full max-w-5xl flex-1 py-8 sm:py-10 lg:py-12">{children}</div>
  );
}
