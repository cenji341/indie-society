import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { PosterPlaceholder } from "@/components/films/film-poster";
import { ConfirmActionButton } from "@/components/dashboard/confirm-action-button";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deleteDraftAction } from "@/lib/actions/films";
import { deleteSeriesDraftAction } from "@/lib/actions/series";
import { listOwnerSeries } from "@/lib/queries/series";
import { canSubmitFilms } from "@/lib/permissions/roles";
import { MODERATION_STATUS_LABELS } from "@/lib/permissions/status";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate, formatRuntime } from "@/lib/utils/format";
import { firstParam } from "@/lib/validation/queries";
import { cn } from "@/lib/utils/cn";
import type { FilmRow, ModerationStatus } from "@/types/domain";

export const metadata: Metadata = { title: "My projects" };

interface OwnerListRow {
  id: string;
  title: string;
  slug: string | null;
  poster_path: string | null;
  poster_public_path: string | null;
  release_year: number | null;
  runtime_minutes: number | null;
  moderation_status: ModerationStatus;
  publication_status: FilmRow["publication_status"];
  is_featured: boolean;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  updated_at: string;
  primary_genre: { name: string } | { name: string }[] | null;
}

const TABS: Array<{ key: string; label: string }> = [
  { key: "all", label: "All" },
  { key: "draft", label: "Drafts" },
  { key: "pending_review", label: "Pending review" },
  { key: "changes_requested", label: "Changes requested" },
  { key: "approved", label: "Approved" },
  { key: "published", label: "Published" },
  { key: "rejected", label: "Rejected" },
];

export default async function DashboardFilmsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, profile } = await requireUser("/dashboard/films");
  const params = await searchParams;
  const statusParam = firstParam(params.status) ?? "all";
  const tab = TABS.some((item) => item.key === statusParam) ? statusParam : "all";
  const justSubmitted = firstParam(params.submitted) === "1";

  const supabase = await createClient();
  const series = await listOwnerSeries(user.id);
  const [filmsRes, revisionsRes] = await Promise.all([
    supabase
      .from("films")
      .select(
        "id, title, slug, poster_path, poster_public_path, release_year, runtime_minutes, moderation_status, publication_status, is_featured, submitted_at, approved_at, published_at, updated_at, primary_genre:genres!films_primary_genre_id_fkey(name)",
      )
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase.from("film_revisions").select("film_id").eq("submitted_by", user.id).eq("status", "pending"),
  ]);

  const allFilms = ((filmsRes.data ?? []) as unknown as OwnerListRow[]).map((film) => ({
    ...film,
    genre_name: Array.isArray(film.primary_genre) ? (film.primary_genre[0]?.name ?? null) : (film.primary_genre?.name ?? null),
  }));
  const pendingRevisionFilms = new Set(
    ((revisionsRes.data ?? []) as Array<{ film_id: string }>).map((row) => row.film_id),
  );

  const matchesStatus = (item: { moderation_status: ModerationStatus; publication_status: string }, key: string) => {
    if (key === "all") return true;
    if (key === "published") return item.publication_status === "published";
    return item.moderation_status === key;
  };
  const filtered = allFilms.filter((film) => matchesStatus(film, tab));
  const filteredSeries = series.filter((item) => matchesStatus(item, tab));

  const privatePosterPaths = allFilms
    .filter((film) => film.poster_path)
    .map((film) => film.poster_path as string);
  const signedPosterMap: Record<string, string> = {};
  if (privatePosterPaths.length > 0) {
    const { data: signed } = await supabase.storage
      .from("submission-media")
      .createSignedUrls([...new Set(privatePosterPaths)], 3600);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedPosterMap[item.path] = item.signedUrl;
    }
  }

  const privateSeriesPaths = [
    ...series.map((item) => item.poster_path).filter((path): path is string => Boolean(path)),
  ];
  if (privateSeriesPaths.length > 0) {
    const { data: signed } = await supabase.storage
      .from("submission-media")
      .createSignedUrls([...new Set(privateSeriesPaths)], 3600);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedPosterMap[item.path] = item.signedUrl;
    }
  }

  const countFor = (key: string) =>
    allFilms.filter((film) => matchesStatus(film, key)).length +
    series.filter((item) => matchesStatus(item, key)).length;

  const canSubmit = canSubmitFilms(profile.role);

  return (
    <div className="space-y-7">
      {justSubmitted ? (
        <Alert tone="success">
          Your submission is in the moderation queue. You can follow its status here — we&apos;ll notify you in-app
          when a moderator has reviewed it.
        </Alert>
      ) : null}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="accent-dot" aria-hidden="true" /> Projects
          </p>
          <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">My projects</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-secondary">
            Films and episodic series in draft, review, changes requested, approved or published states.
          </p>
        </div>
        {canSubmit ? (
          <Button asChild>
            <Link href="/submit">
              <Plus className="h-4 w-4" aria-hidden="true" /> New project
            </Link>
          </Button>
        ) : null}
      </header>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="navigation" aria-label="Filter submissions by status">
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <Link
              key={item.key}
              href={item.key === "all" ? "/dashboard/films" : `/dashboard/films?status=${item.key}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
                active
                  ? "border-accent/60 bg-accent/10 text-foreground"
                  : "border-border text-secondary hover:border-secondary/60 hover:text-foreground",
              )}
            >
              {item.label}
              <span className="text-[11px] text-muted">{countFor(item.key)}</span>
            </Link>
          );
        })}
      </div>

      {filteredSeries.length > 0 ? (
        <section aria-labelledby="my-series-heading" className="space-y-3">
          <h2 id="my-series-heading" className="font-display text-xl text-foreground">Series projects</h2>
          <ul className="space-y-4">
            {filteredSeries.map((item) => {
              const posterUrl = item.poster_public_path
                ? publicStorageUrl("series-media", item.poster_public_path)
                : item.poster_path
                  ? signedPosterMap[item.poster_path] ?? null
                  : null;
              const editable = item.moderation_status === "draft" || item.moderation_status === "changes_requested";
              return (
                <li key={item.id} className="rounded-md border border-border-subtle bg-card p-4 sm:p-5">
                  <div className="flex gap-4 sm:gap-5">
                    <Link href={`/dashboard/series/${item.id}`} className="relative block w-[72px] shrink-0 overflow-hidden rounded-xs sm:w-[92px]" aria-label={`Open ${item.title}`}>
                      <div className="poster-frame rounded-xs">
                        {posterUrl ? <Image src={posterUrl} alt="" fill sizes="92px" className="object-cover" /> : <PosterPlaceholder title={item.title} />}
                      </div>
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-xl leading-tight text-foreground">
                            <Link href={`/dashboard/series/${item.id}`} className="underline-offset-4 hover:text-accent-hover hover:underline">{item.title}</Link>
                          </h3>
                          <p className="mt-1 text-xs text-secondary">
                            Series · {item.release_year ?? "Year TBA"} · {item.season_count} season{item.season_count === 1 ? "" : "s"} · {item.episode_count} episode{item.episode_count === 1 ? "" : "s"} ({item.published_episode_count} published · {item.draft_episode_count} draft)
                            {item.primary_genre_name ? ` · ${item.primary_genre_name}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">Series</span>
                          <ModerationBadge status={item.moderation_status} />
                          {item.moderation_status === "approved" ? <PublicationBadge status={item.publication_status} /> : null}
                        </div>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-muted">
                        {item.moderation_status === "draft" ? `Last saved ${formatDate(item.updated_at)}`
                          : item.moderation_status === "pending_review" ? "Submitted and awaiting moderator review"
                          : item.moderation_status === "changes_requested" ? "A moderator requested changes. Open the series to review feedback and resubmit."
                          : item.moderation_status === "approved" ? (item.publication_status === "published" ? "Published and visible to viewers" : "Approved and awaiting publication")
                          : "Reviewed. Open the series to see moderator feedback."}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {editable ? (
                          <Button asChild size="sm"><Link href={`/submit/series/${item.id}`}>Continue editing</Link></Button>
                        ) : null}
                        <Button asChild size="sm" variant="secondary"><Link href={`/dashboard/series/${item.id}`}>Manage series</Link></Button>
                        {item.publication_status === "published" && item.slug ? (
                          <Button asChild size="sm" variant="ghost"><Link href={`/series/${item.slug}`}>View public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link></Button>
                        ) : null}
                        {item.moderation_status === "draft" ? (
                          <ConfirmActionButton
                            label={<><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete draft</>}
                            title={`Delete “${item.title}”?`}
                            description="This permanently removes the series draft, its seasons, episodes and uploaded artwork. This cannot be undone."
                            confirmLabel="Delete draft"
                            pendingLabel="Deleting…"
                            variant="ghost"
                            size="sm"
                            action={deleteSeriesDraftAction.bind(null, item.id)}
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}



      {filtered.length === 0 && filteredSeries.length === 0 && allFilms.length === 0 && series.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description={
            canSubmit
              ? "Create a standalone film or an episodic series. You can save a draft at any point and return when you're ready."
              : "Activate your filmmaker profile to start submitting projects for review."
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
        />
      ) : filtered.length === 0 && filteredSeries.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-5 text-sm text-secondary">No projects match this status filter.</p>
      ) : filtered.length === 0 ? null : (
        <ul className="space-y-4">
          {filtered.map((film) => {
            const posterUrl = film.poster_public_path
              ? publicStorageUrl("film-posters", film.poster_public_path)
              : film.poster_path
                ? signedPosterMap[film.poster_path] ?? null
                : null;
            const editable = film.moderation_status === "draft" || film.moderation_status === "changes_requested";
            const pendingRevision = pendingRevisionFilms.has(film.id);
            return (
              <li
                key={film.id}
                className="rounded-md border border-border-subtle bg-card p-4 transition-colors hover:border-border sm:p-5"
              >
                <div className="flex gap-4 sm:gap-5">
                  <Link
                    href={`/dashboard/films/${film.id}`}
                    className="relative block w-[72px] shrink-0 overflow-hidden rounded-xs sm:w-[92px]"
                    aria-label={`Open ${film.title}`}
                  >
                    <div className="poster-frame rounded-xs">
                      {posterUrl ? (
                        <Image src={posterUrl} alt="" fill sizes="92px" className="object-cover" />
                      ) : (
                        <PosterPlaceholder title={film.title} />
                      )}
                    </div>
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="font-display text-xl leading-tight text-foreground">
                          <Link href={`/dashboard/films/${film.id}`} className="underline-offset-4 hover:text-accent-hover hover:underline">
                            {film.title}
                          </Link>
                        </h2>
                        <p className="mt-1 text-xs text-secondary">
                          {film.release_year ?? "Year TBA"} · {formatRuntime(film.runtime_minutes)}
                          {film.genre_name ? ` · ${film.genre_name}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ModerationBadge status={film.moderation_status} />
                        {film.moderation_status === "approved" ? (
                          <PublicationBadge status={film.publication_status} />
                        ) : null}
                        {film.is_featured ? (
                          <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">
                            Featured
                          </span>
                        ) : null}
                        {pendingRevision ? (
                          <span className="rounded-xs border border-info/40 bg-info/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-info">
                            Revision pending
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-muted">
                      {film.moderation_status === "draft"
                        ? `Last saved ${formatDate(film.updated_at)}`
                        : film.moderation_status === "pending_review"
                          ? `Submitted ${formatDate(film.submitted_at ?? film.updated_at)} — awaiting moderator review`
                          : film.moderation_status === "changes_requested"
                            ? "A moderator requested changes — review the feedback and resubmit"
                            : film.moderation_status === "approved"
                              ? film.publication_status === "published"
                                ? `Published ${formatDate(film.published_at)}`
                                : `Approved ${formatDate(film.approved_at)} — awaiting publication by a moderator`
                              : `Reviewed ${formatDate(film.updated_at)}`}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {editable ? (
                        <Button asChild size="sm">
                          <Link href={`/submit/${film.id}`}>
                            {film.moderation_status === "draft" ? "Continue editing" : "Edit & resubmit"}
                          </Link>
                        </Button>
                      ) : null}
                      {film.moderation_status === "approved" && !pendingRevision ? (
                        <Button asChild size="sm" variant="secondary">
                          <Link href={`/submit/${film.id}?revision=1`}>Propose changes</Link>
                        </Button>
                      ) : null}
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/dashboard/films/${film.id}`}>Details</Link>
                      </Button>
                      {film.publication_status === "published" && film.slug ? (
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/films/${film.slug}`}>
                            View public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      ) : null}
                      {film.moderation_status === "draft" ? (
                        <ConfirmActionButton
                          label={
                            <>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete draft
                            </>
                          }
                          title={`Delete “${film.title}”?`}
                          description="This permanently removes the draft, its credits, genres and uploaded artwork. This cannot be undone."
                          confirmLabel="Delete draft"
                          pendingLabel="Deleting…"
                          variant="ghost"
                          size="sm"
                          action={deleteDraftAction.bind(null, film.id)}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs leading-relaxed text-muted">
        Status guide: {Object.values(MODERATION_STATUS_LABELS).join(" · ")}. Publication is a separate step —
        approved films become public only when a moderator publishes them.
      </p>
    </div>
  );
}
