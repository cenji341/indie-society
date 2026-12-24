import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/misc";
import { requireStaff } from "@/lib/auth/session";
import { listAuthorizationsForStaff } from "@/lib/queries/series";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Authorization evidence" };

const STATUS_TONES: Record<string, string> = {
  active: "border-success/40 bg-success/10 text-success",
  superseded: "border-border bg-elevated text-secondary",
  disputed: "border-warning/40 bg-warning/10 text-warning",
  withdrawn: "border-accent/40 bg-accent/10 text-accent-hover",
  revoked: "border-error/40 bg-error/10 text-error",
};

export default async function AdminAuthorizationsPage() {
  await requireStaff();
  const rows = await listAuthorizationsForStaff();
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl text-foreground">Authorization evidence</h2>
        <p className="mt-1 max-w-3xl text-sm text-secondary">
          Private staff-only record of YouTube Distribution Agreement acceptances. Original acceptance fields are immutable; every version, rights declaration, timestamp, export and dispute/removal event is retained.
        </p>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No authorizations recorded yet" description="Acceptances appear here when creators affirmatively accept the distribution agreement for a film or episode." />
      ) : (
        <div className="overflow-hidden rounded-md border border-border-subtle bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Work</th>
                  <th className="px-4 py-3 font-medium">Creator</th>
                  <th className="px-4 py-3 font-medium">Agreement</th>
                  <th className="px-4 py-3 font-medium">Accepted</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-surface/40">
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-foreground">{row.work_title}</p>
                      <p className="text-[11px] uppercase tracking-[0.1em] text-muted">{row.work_type} · {row.id.slice(0, 8)}</p>
                    </td>
                    <td className="px-4 py-3.5 text-secondary">
                      {row.creator_display_name ?? "Unknown"}
                      {row.creator_username ? <span className="block text-xs text-muted">@{row.creator_username}</span> : null}
                    </td>
                    <td className="px-4 py-3.5 text-secondary">v{row.agreement_version}<span className="block break-all font-mono text-[10px] text-muted">{row.agreement_sha256.slice(0, 16)}…</span></td>
                    <td className="px-4 py-3.5 text-secondary">{formatDateTime(row.accepted_at)}</td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex rounded-xs border px-2 py-0.5 text-[11px] font-medium ${STATUS_TONES[row.status] ?? ""}`}>{row.status}</span>
                      {row.upload_count > 0 ? <span className="mt-1 block text-[11px] text-muted">{row.upload_count} upload record{row.upload_count === 1 ? "" : "s"}</span> : null}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link href={`/admin/authorizations/${row.id}`} className="inline-flex h-8 items-center rounded-sm border border-border px-3 text-xs text-foreground hover:bg-elevated">View &amp; export</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
