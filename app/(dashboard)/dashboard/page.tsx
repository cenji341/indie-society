import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Check,
  Circle,
  Clapperboard,
  Film,
  MessageSquare,
  Settings,
  Shield,
  Star,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { FilmRow } from "@/components/films/film-row";
import { requireUser } from "@/lib/auth/session";
import { getDashboardOverview } from "@/lib/queries/dashboard";
import { listContinueWatching } from "@/lib/queries/engagement";
import { canSubmitFilms, isStaff } from "@/lib/permissions/roles";
import { formatDate, pluralize } from "@/lib/utils/format";
import { firstParam } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Overview" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile, user } = await requireUser("/dashboard");
  const params = await searchParams;
  const error = firstParam(params.error);
  const [overview, continueWatching] = await Promise.all([
    getDashboardOverview(user.id, profile),
    listContinueWatching(user.id, 8),
  ]);
  const continueFilms = continueWatching.map((item) => item.film);
  const continueProgress = Object.fromEntries(
    continueWatching.map((item) => [item.film.id, item.percent]),
  ) as Record<string, number>;
  const canSubmit = canSubmitFilms(profile.role);
  const firstName = profile.display_name.split(/\s+/)[0] ?? profile.display_name;

  const stats: Array<{ label: string; value: number; hint: string }> = [
    { label: "Drafts", value: overview.counts.draft, hint: "Not yet submitted" },
    { label: "Pending review", value: overview.counts.pending, hint: "Awaiting a moderator" },
    { label: "Changes requested", value: overview.counts.changes, hint: "Needs your edits" },
    { label: "Approved", value: overview.counts.approved, hint: "Cleared for publication" },
    { label: "Published", value: overview.counts.published, hint: "Live in the catalogue" },
    { label: "Rejected", value: overview.counts.rejected, hint: "Not accepted" },
  ];

  return (
    <div className="space-y-8">
      {error === "forbidden" ? (
        <Alert tone="error">You don&apos;t have access to that area. Staff tools require a moderator or administrator role.</Alert>
      ) : null}

      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="accent-dot" aria-hidden="true" /> Filmmaker workspace
          </p>
          <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">
            Welcome back, {firstName}.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
            Track your submissions, respond to moderator feedback and keep your filmmaker profile up to date.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSubmit ? (
            <Button asChild>
              <Link href="/submit">
                <Upload className="h-4 w-4" aria-hidden="true" /> Submit a project
              </Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href="/dashboard/filmmaker">
                <Clapperboard className="h-4 w-4" aria-hidden="true" /> Activate filmmaker profile
              </Link>
            </Button>
          )}
          <Button asChild variant="secondary">
            <Link href="/dashboard/settings">
              <Settings className="h-4 w-4" aria-hidden="true" /> Edit profile
            </Link>
          </Button>
        </div>
      </header>

      {!overview.filmmakerProfile ? (
        <section className="relative overflow-hidden rounded-md border border-accent/25 bg-card p-6 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <p className="eyebrow flex items-center gap-2">
                <span className="accent-dot" aria-hidden="true" /> Your next step
              </p>
              <h2 className="mt-2 font-display text-2xl leading-tight text-foreground">
                Ready to share your work? Activate your filmmaker profile.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-secondary">
                It takes a minute and does not need approval. You&apos;ll get a public filmmaker page, and you
                can start building film submissions straight away. Every film is reviewed before it appears
                publicly.
              </p>
            </div>
            <Button asChild size="lg" className="shrink-0">
              <Link href="/dashboard/filmmaker">
                Set up filmmaker profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </section>
      ) : null}

      {continueFilms.length > 0 ? (
        <section aria-labelledby="dashboard-continue-heading">
          <h2 id="dashboard-continue-heading" className="sr-only">
            Continue watching
          </h2>
          <FilmRow
            id="dashboard-continue-watching"
            eyebrow="Saved viewing progress"
            title="Continue Watching"
            films={continueFilms}
            progressByFilmId={continueProgress}
            viewAllHref="/films"
            viewAllLabel="Browse films"
          />
        </section>
      ) : null}

      <section aria-labelledby="submission-overview-heading">
        <h2 id="submission-overview-heading" className="sr-only">
          Submission overview
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-md border border-border-subtle bg-card p-4">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{stat.label}</dt>
              <dd className="mt-2 font-display text-3xl leading-none text-foreground">{stat.value}</dd>
              <dd className="mt-2 text-[11px] leading-snug text-muted">{stat.hint}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-md border border-border-subtle bg-card p-5 sm:p-6" aria-labelledby="recent-films-heading">
          <div className="flex items-center justify-between gap-4">
            <h2 id="recent-films-heading" className="font-display text-xl text-foreground">
              Your projects
            </h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/films">
                View all <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          {overview.films.length > 0 || overview.series.length > 0 ? (
            <ul className="mt-4 divide-y divide-border-subtle">
              {overview.series.slice(0, 3).map((series) => (
                <li key={`series-${series.id}`} className="py-3.5 first:pt-1 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/series/${series.id}`}
                        className="font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline"
                      >
                        {series.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted">
                        Series · {series.season_count} season{series.season_count === 1 ? "" : "s"} ·{" "}
                        {series.episode_count} episode{series.episode_count === 1 ? "" : "s"} · Updated {formatDate(series.updated_at)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <ModerationBadge status={series.moderation_status} />
                        {series.moderation_status === "approved" ? <PublicationBadge status={series.publication_status} /> : null}
                      </div>
                    </div>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/dashboard/series/${series.id}`}>Manage</Link>
                    </Button>
                  </div>
                </li>
              ))}
              {overview.films.slice(0, 5).map((film) => (
                <li key={film.id} className="py-3.5 first:pt-1 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/films/${film.id}`}
                        className="font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline"
                      >
                        {film.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted">
                        {film.primary_genre_name ?? "No genre yet"}
                        {film.release_year ? ` · ${film.release_year}` : ""} · Updated {formatDate(film.updated_at)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <ModerationBadge status={film.moderation_status} />
                        {film.moderation_status === "approved" ? (
                          <PublicationBadge status={film.publication_status} />
                        ) : null}
                        {film.pending_revision ? (
                          <span className="rounded-xs border border-info/40 bg-info/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-info">
                            Revision pending
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/dashboard/films/${film.id}`}>Open</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-5">
              <EmptyState
                title="No submissions yet"
                description={
                  canSubmit
                    ? "Start with the basics — you can save a draft at any point and return when you're ready."
                    : "Activate your filmmaker profile to start submitting films for review."
                }
                action={
                  canSubmit ? (
                    <Button asChild>
                      <Link href="/submit">Create a project</Link>
                    </Button>
                  ) : (
                    <Button asChild>
                      <Link href="/dashboard/filmmaker">Activate filmmaker profile</Link>
                    </Button>
                  )
                }
                className="py-9"
              />
            </div>
          )}
        </section>

        <div className="min-w-0 space-y-6">
          <section className="min-w-0 rounded-md border border-border-subtle bg-card p-5 sm:p-6" aria-labelledby="completion-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="completion-heading" className="font-display text-xl text-foreground">
                Profile completion
              </h2>
              <span className="font-mono text-sm text-accent-hover">{overview.completion.percent}%</span>
            </div>
            <div
              className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-elevated"
              role="progressbar"
              aria-valuenow={overview.completion.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-labelledby="completion-heading"
            >
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${overview.completion.percent}%` }}
              />
            </div>
            <ul className="mt-4 space-y-2.5">
              {overview.completion.items.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex items-center gap-2.5 rounded-sm text-sm text-secondary transition-colors hover:text-foreground"
                  >
                    {item.done ? (
                      <Check className="h-4 w-4 shrink-0 text-success" aria-label="Done" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-muted" aria-label="To do" />
                    )}
                    <span className={item.done ? "text-muted line-through decoration-border" : undefined}>
                      {item.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="min-w-0 rounded-md border border-border-subtle bg-card p-5 sm:p-6" aria-labelledby="latest-feedback-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="latest-feedback-heading" className="font-display text-xl text-foreground">
                Latest moderator feedback
              </h2>
              <MessageSquare className="h-4 w-4 text-muted" aria-hidden="true" />
            </div>
            {overview.recentFeedback.length > 0 ? (
              <ul className="mt-4 space-y-3.5">
                {overview.recentFeedback.slice(0, 3).map((feedback) => {
                  const film = overview.films.find((item) => item.id === feedback.film_id);
                  return (
                    <li key={feedback.id} className="rounded-sm border border-border-subtle bg-surface/60 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/dashboard/films/${feedback.film_id}`}
                          className="truncate text-sm font-medium text-foreground hover:text-accent-hover"
                        >
                          {film?.title ?? "Your film"}
                        </Link>
                        <span className="shrink-0 text-[11px] text-muted">{formatDate(feedback.created_at)}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-secondary">
                        {feedback.filmmaker_feedback ?? "No written feedback was included."}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 text-sm leading-relaxed text-secondary">
                Feedback from moderators — including requested changes and decisions — will appear here and on
                each film&apos;s page.
              </p>
            )}
          </section>

          <section className="grid min-w-0 grid-cols-2 gap-3" aria-label="Quick links">
            <Link
              href="/dashboard/watchlist"
              className="group min-w-0 rounded-md border border-border-subtle bg-card p-4 transition-colors hover:border-border"
            >
              <Star className="h-4 w-4 text-muted transition-colors group-hover:text-accent-hover" aria-hidden="true" />
              <p className="mt-3 break-words text-sm text-foreground">Watchlist</p>
              <p className="mt-0.5 break-words text-xs text-muted">{pluralize(overview.watchlistCount, "saved film")}</p>
            </Link>
            <Link
              href="/dashboard/notifications"
              className="group min-w-0 rounded-md border border-border-subtle bg-card p-4 transition-colors hover:border-border"
            >
              <Bell className="h-4 w-4 text-muted transition-colors group-hover:text-accent-hover" aria-hidden="true" />
              <p className="mt-3 break-words text-sm text-foreground">Notifications</p>
              <p className="mt-0.5 break-words text-xs text-muted">
                {overview.unreadNotifications > 0 ? `${overview.unreadNotifications} unread` : "All caught up"}
              </p>
            </Link>
            {isStaff(profile.role) ? (
              <Link
                href="/admin"
                className="group col-span-2 flex items-center justify-between rounded-md border border-border-subtle bg-card p-4 transition-colors hover:border-border"
              >
                <span className="flex items-center gap-2.5 text-sm text-foreground">
                  <Shield className="h-4 w-4 text-accent-hover" aria-hidden="true" /> Staff moderation tools
                </span>
                <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
              </Link>
            ) : null}
          </section>
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
        <Film className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          Signed in as <span className="break-all">{user.email}</span>. Your email address is never shown on
          public profiles.
        </span>
      </p>
    </div>
  );
}
