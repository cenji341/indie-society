import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { SubmitButton } from "@/components/shared/submit-button";
import { requireUser } from "@/lib/auth/session";
import { listNotifications } from "@/lib/queries/dashboard";
import {
  markAllNotificationsReadAction,
  markNotificationReadFormAction,
  openNotificationAction,
} from "@/lib/actions/community";
import { formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { user } = await requireUser("/dashboard/notifications");
  const notifications = await listNotifications(user.id);
  const unread = notifications.filter((item) => !item.read_at).length;

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="accent-dot" aria-hidden="true" /> In-app updates
          </p>
          <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">Notifications</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-secondary">
            Submission confirmations, moderation decisions and publication updates are recorded here. These
            are in-app notifications — transactional emails are not sent in Phase 1.
          </p>
        </div>
        {unread > 0 ? (
          <form action={markAllNotificationsReadAction}>
            <SubmitButton variant="secondary" size="sm" pendingLabel="Marking…">
              <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark all as read
            </SubmitButton>
          </form>
        ) : null}
      </header>

      {notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="When you submit a film, receive moderator feedback or have a film published, you'll see it here."
          action={
            <Button asChild variant="secondary">
              <Link href="/dashboard">Back to dashboard</Link>
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-border-subtle overflow-hidden rounded-md border border-border-subtle bg-card">
          {notifications.map((item) => {
            const isUnread = !item.read_at;
            const hasLink = Boolean(item.link_path && item.link_path.startsWith("/"));
            return (
              <li key={item.id} className={cn("p-4 sm:p-5", isUnread && "bg-surface/50")}>
                <div className="flex items-start gap-3.5">
                  <span className="mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center">
                    {isUnread ? (
                      <span className="accent-dot" aria-label="Unread" />
                    ) : (
                      <Bell className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h2 className={cn("text-sm", isUnread ? "font-medium text-foreground" : "text-secondary")}>
                        {isUnread && hasLink ? (
                          <form action={openNotificationAction} className="inline">
                            <input type="hidden" name="notificationId" value={item.id} />
                            <input type="hidden" name="linkPath" value={item.link_path ?? ""} />
                            <button
                              type="submit"
                              className="text-left underline-offset-4 hover:text-accent-hover hover:underline"
                            >
                              {item.title}
                            </button>
                          </form>
                        ) : isUnread ? (
                          item.title
                        ) : hasLink ? (
                          <Link href={item.link_path ?? "/dashboard"} className="underline-offset-4 hover:text-foreground hover:underline">
                            {item.title}
                          </Link>
                        ) : (
                          item.title
                        )}
                      </h2>
                      <span className="shrink-0 text-[11px] text-muted">{formatDateTime(item.created_at)}</span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">{item.body}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      {hasLink ? (
                        <Link
                          href={item.link_path ?? "/dashboard"}
                          className="text-xs text-secondary underline-offset-4 hover:text-foreground hover:underline"
                        >
                          Open related page →
                        </Link>
                      ) : null}
                      {isUnread ? (
                        <form action={markNotificationReadFormAction}>
                          <input type="hidden" name="notificationId" value={item.id} />
                          <button
                            type="submit"
                            className="text-xs text-muted underline-offset-4 hover:text-foreground hover:underline"
                          >
                            Mark as read
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
