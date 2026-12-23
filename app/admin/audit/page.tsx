import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/misc";
import { Pagination } from "@/components/shared/pagination";
import { requireStaff } from "@/lib/auth/session";
import { listAuditLogs } from "@/lib/queries/admin";
import { formatDateTime, pluralize } from "@/lib/utils/format";
import { firstParam, type RawSearchParams } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Audit log" };

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await requireStaff();
  const params = await searchParams;
  const rawPage = Number(firstParam(params.page) ?? "1");
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 500 ? rawPage : 1;
  const result = await listAuditLogs(page);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl text-foreground">Audit log</h2>
        <p className="mt-1 max-w-2xl text-sm text-secondary">
          Append-only record of moderation decisions, publications, revisions, reports, role changes and
          spotlight updates. Records cannot be edited or deleted by any user through the application.
        </p>
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          title="No audit entries yet"
          description="Moderation actions, submissions, publications and role changes will be recorded here automatically."
        />
      ) : (
        <>
          <p className="text-sm text-secondary">{pluralize(result.total, "record")} · page {result.page} of {result.pageCount}</p>
          <div className="overflow-hidden rounded-md border border-border-subtle bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">When</th>
                    <th scope="col" className="px-4 py-3 font-medium">Actor</th>
                    <th scope="col" className="px-4 py-3 font-medium">Action</th>
                    <th scope="col" className="px-4 py-3 font-medium">Film</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status change</th>
                    <th scope="col" className="px-4 py-3 font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {result.items.map((log) => (
                    <tr key={log.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-secondary">{formatDateTime(log.created_at)}</td>
                      <td className="px-4 py-3.5 text-secondary">
                        {log.actor_name ?? "System"}
                        {log.actor_username ? <span className="block text-xs text-muted">@{log.actor_username}</span> : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-xs border border-border bg-elevated px-2 py-0.5 text-[11px] font-medium leading-5 text-foreground">
                          {log.action.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {log.film_id ? (
                          <Link href={`/admin/submissions/${log.film_id}`} className="text-secondary underline-offset-4 hover:text-foreground hover:underline">
                            {log.film_title ?? "View film"}
                          </Link>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-secondary">
                        {log.previous_status ?? "—"} → {log.new_status ?? "—"}
                      </td>
                      <td className="max-w-[260px] px-4 py-3.5 text-xs leading-relaxed text-secondary">
                        {log.reason ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination
            page={result.page}
            pageCount={result.pageCount}
            hrefFor={(p) => (p > 1 ? `/admin/audit?page=${p}` : "/admin/audit")}
            className="pt-2"
          />
        </>
      )}
    </div>
  );
}
