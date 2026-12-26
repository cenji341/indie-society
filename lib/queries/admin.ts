import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PAGE_SIZE } from "@/lib/validation/queries";
import type {
  AuditLogRow,
  CuratedFilmMetadata,
  FilmCredit,
  FilmMediaRow,
  FilmRevisionRow,
  FilmRow,
  Genre,
  ModerationReviewRow,
  Profile,
  ReportRow,
  WebsiteOnlyExceptionRow,
  WebsiteOnlyExceptionWithActors,
} from "@/types/domain";

export interface AdminFilmCounts {
  pending: number;
  approved: number;
  rejected: number;
  changes: number;
  drafts: number;
  published: number;
  users: number;
  filmmakers: number;
  openReports: number;
}

export async function getAdminCounts(): Promise<AdminFilmCounts> {
  const supabase = await createClient();
  const count = (table: string, apply?: (q: ReturnType<typeof buildQuery>) => ReturnType<typeof buildQuery>) => {
    let q = buildQuery(table);
    if (apply) q = apply(q);
    return q;
  };
  function buildQuery(table: string) {
    return supabase.from(table).select("id", { count: "exact", head: true });
  }
  const [pending, approved, rejected, changes, drafts, published, users, filmmakers, openReports, pendingRevisions] =
    await Promise.all([
      count("films", (q) => q.eq("moderation_status", "pending_review")),
      count("films", (q) => q.eq("moderation_status", "approved")),
      count("films", (q) => q.eq("moderation_status", "rejected")),
      count("films", (q) => q.eq("moderation_status", "changes_requested")),
      count("films", (q) => q.eq("moderation_status", "draft")),
      count("films", (q) => q.eq("publication_status", "published")),
      count("profiles"),
      count("profiles", (q) => q.eq("role", "filmmaker")),
      count("reports", (q) => q.in("status", ["open", "under_review"])),
      count("film_revisions", (q) => q.eq("status", "pending")),
    ]);
  return {
    pending: pending.count ?? 0,
    approved: approved.count ?? 0,
    rejected: rejected.count ?? 0,
    changes: (changes.count ?? 0) + (pendingRevisions.count ?? 0),
    drafts: drafts.count ?? 0,
    published: published.count ?? 0,
    users: users.count ?? 0,
    filmmakers: filmmakers.count ?? 0,
    openReports: openReports.count ?? 0,
  };
}

export interface AdminQueueItem {
  id: string;
  title: string;
  slug: string | null;
  moderation_status: FilmRow["moderation_status"];
  publication_status: FilmRow["publication_status"];
  submitted_at: string | null;
  updated_at: string;
  runtime_minutes: number | null;
  release_year: number | null;
  poster_path: string | null;
  owner_name: string;
  owner_username: string;
  genre_name: string | null;
  pending_revision: boolean;
  website_only: boolean;
}

interface RawQueueRow {
  id: string;
  title: string;
  slug: string | null;
  moderation_status: FilmRow["moderation_status"];
  publication_status: FilmRow["publication_status"];
  submitted_at: string | null;
  updated_at: string;
  runtime_minutes: number | null;
  release_year: number | null;
  poster_path: string | null;
  owner: { display_name: string; username: string } | { display_name: string; username: string }[] | null;
  primary_genre: { name: string } | { name: string }[] | null;
  source_type: "filmmaker_submission" | "curated_open_license" | null;
}

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export async function listAdminSubmissions(
  status: string,
  page: number,
): Promise<{ items: AdminQueueItem[]; total: number; page: number; pageCount: number }> {
  const supabase = await createClient();
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * ADMIN_PAGE_SIZE;
  const to = from + ADMIN_PAGE_SIZE - 1;

  const { data: pendingRevisionRows } = await supabase
    .from("film_revisions")
    .select("film_id")
    .eq("status", "pending");
  const pendingRevisionIds = [
    ...new Set(((pendingRevisionRows ?? []) as Array<{ film_id: string }>).map((row) => row.film_id)),
  ];
  const pendingRevisionFilms = new Set<string>(pendingRevisionIds);

  let query = supabase
    .from("films")
    .select(
      "id, title, slug, moderation_status, publication_status, submitted_at, updated_at, runtime_minutes, release_year, poster_path, source_type, owner:profiles!films_owner_id_fkey(display_name, username), primary_genre:genres!films_primary_genre_id_fkey(name)",
      { count: "exact" },
    );
  if (status === "changes_requested") {
    // Pending revisions of approved films are queue items awaiting staff review,
    // alongside submissions on which a moderator requested changes.
    if (pendingRevisionIds.length > 0) {
      query = query.or(`moderation_status.eq.changes_requested,id.in.(${pendingRevisionIds.join(",")})`);
    } else {
      query = query.eq("moderation_status", "changes_requested");
    }
  } else if (status !== "all") {
    query = query.eq("moderation_status", status);
  }
  const { data, count, error } = await query
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .range(from, to);
  if (error) throw new Error("Unable to load the moderation queue.");

  const rows = (data ?? []) as unknown as RawQueueRow[];
  const rowIds = rows.map((row) => row.id);
  const { data: exceptionRows } =
    rowIds.length > 0
      ? await supabase
          .from("website_only_exceptions")
          .select("film_id")
          .eq("work_type", "film")
          .is("removed_at", null)
          .in("film_id", rowIds)
      : { data: [] };
  const websiteOnlyFilms = new Set(
    ((exceptionRows ?? []) as Array<{ film_id: string | null }>)
      .map((row) => row.film_id)
      .filter((id): id is string => Boolean(id)),
  );

  const total = count ?? 0;
  return {
    items: rows.map((row) => {
      const owner = firstEmbed(row.owner);
      const genre = firstEmbed(row.primary_genre);
      return {
        id: row.id,
        title: row.title,
        slug: row.slug,
        moderation_status: row.moderation_status,
        publication_status: row.publication_status,
        submitted_at: row.submitted_at,
        updated_at: row.updated_at,
        runtime_minutes: row.runtime_minutes,
        release_year: row.release_year,
        poster_path: row.poster_path,
        owner_name:
          owner?.display_name ??
          (row.source_type === "curated_open_license" ? "Curated Open Film" : "Unknown"),
        owner_username: owner?.username ?? "",
        genre_name: genre?.name ?? null,
        pending_revision: pendingRevisionFilms.has(row.id),
        website_only: websiteOnlyFilms.has(row.id),
      };
    }),
    total,
    page: safePage,
    pageCount: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)),
  };
}

export interface AdminSubmissionDetail {
  film: FilmRow & { owner_username: string; owner_display_name: string };
  credits: FilmCredit[];
  media: FilmMediaRow[];
  genres: Genre[];
  genreIds: string[];
  reviews: Array<ModerationReviewRow & { moderator_name: string }>;
  auditLogs: AuditLogRow[];
  pendingRevision: FilmRevisionRow | null;
  signedUrls: Record<string, string>;
  curated: CuratedFilmMetadata | null;
  websiteOnlyException: WebsiteOnlyExceptionWithActors | null;
  websiteOnlyUploads: Array<{
    id: string;
    work_type: "film" | "episode";
    status: string;
    upload_method: "manual" | "automatic";
    video_id: string | null;
    title: string;
    created_at: string;
    published_at: string | null;
  }>;
}

export async function getAdminSubmissionDetail(filmId: string): Promise<AdminSubmissionDetail | null> {
  const supabase = await createClient();
  const { data: filmRow } = await supabase.from("films").select("*").eq("id", filmId).maybeSingle();
  if (!filmRow) return null;
  const film = filmRow as unknown as FilmRow;

  const [
    ownerRes,
    creditsRes,
    mediaRes,
    genresRes,
    filmGenresRes,
    reviewsRes,
    logsRes,
    revisionRes,
    curatedRes,
    exceptionRes,
    uploadsRes,
  ] = await Promise.all([
      film.owner_id
        ? supabase.from("profiles").select("username, display_name").eq("id", film.owner_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("credits")
        .select("id, film_id, profile_id, person_name, credit_type, display_order, created_at")
        .eq("film_id", filmId)
        .order("display_order", { ascending: true }),
      supabase
        .from("film_media")
        .select("id, film_id, storage_path, public_path, media_type, alt_text, display_order, created_at")
        .eq("film_id", filmId)
        .order("display_order", { ascending: true }),
      supabase.from("genres").select("id, name, slug, display_order").order("display_order", { ascending: true }),
      supabase.from("film_genres").select("genre_id").eq("film_id", filmId),
      supabase
        .from("moderation_reviews")
        .select("id, film_id, revision_id, moderator_id, decision, private_notes, filmmaker_feedback, violation_category, created_at")
        .eq("film_id", filmId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("moderation_audit_logs")
        .select("id, film_id, actor_id, action, previous_status, new_status, reason, metadata, created_at")
        .eq("film_id", filmId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("film_revisions")
        .select("*")
        .eq("film_id", filmId)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      film.source_type === "curated_open_license"
        ? supabase.from("curated_film_metadata").select("*").eq("film_id", filmId).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("website_only_exceptions")
        .select("*")
        .eq("work_type", "film")
        .eq("film_id", filmId)
        .is("removed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("youtube_uploads")
        .select("id, work_type, status, upload_method, video_id, title, created_at, published_at")
        .eq("work_type", "film")
        .eq("film_id", filmId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  const media = (mediaRes.data ?? []) as unknown as FilmMediaRow[];
  const pendingRevision = (revisionRes.data ?? null) as unknown as FilmRevisionRow | null;
  const websiteOnlyRow = (exceptionRes.data ?? null) as unknown as WebsiteOnlyExceptionRow | null;

  // Resolve moderator names for reviews and audit logs.
  const moderatorIds = new Set<string>();
  for (const review of (reviewsRes.data ?? []) as Array<{ moderator_id: string }>) moderatorIds.add(review.moderator_id);
  for (const log of (logsRes.data ?? []) as Array<{ actor_id: string | null }>) if (log.actor_id) moderatorIds.add(log.actor_id);
  if (websiteOnlyRow?.created_by) moderatorIds.add(websiteOnlyRow.created_by);
  if (websiteOnlyRow?.updated_by) moderatorIds.add(websiteOnlyRow.updated_by);
  const nameMap = new Map<string, string>();
  if (moderatorIds.size > 0) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", [...moderatorIds]);
    for (const prof of (profs ?? []) as Array<{ id: string; display_name: string }>) {
      nameMap.set(prof.id, prof.display_name);
    }
  }

  const paths = new Set<string>();
  if (film.poster_path) paths.add(film.poster_path);
  for (const item of media) paths.add(item.storage_path);
  if (pendingRevision?.proposed_data) {
    const data = pendingRevision.proposed_data as Record<string, unknown>;
    if (typeof data.poster_path === "string") paths.add(data.poster_path);
    if (Array.isArray(data.media)) {
      for (const entry of data.media) {
        const record = entry as Record<string, unknown>;
        if (typeof record.storage_path === "string") paths.add(record.storage_path);
      }
    }
  }
  const signedUrls: Record<string, string> = {};
  if (paths.size > 0) {
    const { data: signed } = await supabase.storage
      .from("submission-media")
      .createSignedUrls([...paths], 3600);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedUrls[item.path] = item.signedUrl;
    }
  }

  const owner = (ownerRes.data ?? null) as { username: string; display_name: string } | null;
  const curated = (curatedRes.data ?? null) as unknown as CuratedFilmMetadata | null;

  return {
    film: {
      ...film,
      owner_username: owner?.username ?? "",
      owner_display_name:
        film.source_type === "curated_open_license"
          ? "Curated Open Film"
          : owner?.display_name ?? "Unknown filmmaker",
    },
    credits: (creditsRes.data ?? []) as unknown as FilmCredit[],
    media,
    genres: (genresRes.data ?? []) as unknown as Genre[],
    genreIds: ((filmGenresRes.data ?? []) as Array<{ genre_id: string }>).map((row) => row.genre_id),
    reviews: (
      (reviewsRes.data ?? []) as unknown as ModerationReviewRow[]
    ).map((review) => ({ ...review, moderator_name: nameMap.get(review.moderator_id) ?? "Moderator" })),
    auditLogs: (logsRes.data ?? []) as unknown as AuditLogRow[],
    pendingRevision,
    signedUrls,
    curated,
    websiteOnlyException: websiteOnlyRow
      ? {
          ...websiteOnlyRow,
          created_by_name: websiteOnlyRow.created_by ? (nameMap.get(websiteOnlyRow.created_by) ?? null) : null,
          updated_by_name: websiteOnlyRow.updated_by ? (nameMap.get(websiteOnlyRow.updated_by) ?? null) : null,
        }
      : null,
    websiteOnlyUploads: (uploadsRes.data ?? []) as unknown as AdminSubmissionDetail["websiteOnlyUploads"],
  };
}

export interface AdminFilmItem {
  id: string;
  title: string;
  slug: string | null;
  moderation_status: FilmRow["moderation_status"];
  publication_status: FilmRow["publication_status"];
  is_featured: boolean;
  featured_order: number | null;
  poster_path: string | null;
  poster_public_path: string | null;
  published_at: string | null;
  updated_at: string;
  owner_name: string;
  owner_username: string;
  website_only: boolean;
  website_only_note: string | null;
}

export async function listAdminApprovedFilms(): Promise<AdminFilmItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("films")
    .select(
      "id, title, slug, moderation_status, publication_status, is_featured, featured_order, poster_path, poster_public_path, published_at, updated_at, owner:profiles!films_owner_id_fkey(display_name, username)",
    )
    .eq("moderation_status", "approved")
    .order("updated_at", { ascending: false })
    .limit(200);
  const rawRows = (data ?? []) as unknown as Array<{
    id: string;
    title: string;
    slug: string | null;
    moderation_status: FilmRow["moderation_status"];
    publication_status: FilmRow["publication_status"];
    is_featured: boolean;
    featured_order: number | null;
    poster_path: string | null;
    poster_public_path: string | null;
    published_at: string | null;
    updated_at: string;
    owner: { display_name: string; username: string } | { display_name: string; username: string }[] | null;
  }>;
  const filmIds = rawRows.map((row) => row.id);
  const { data: exceptionRows } =
    filmIds.length > 0
      ? await supabase
          .from("website_only_exceptions")
          .select("film_id, internal_note")
          .eq("work_type", "film")
          .is("removed_at", null)
          .in("film_id", filmIds)
      : { data: [] };
  const exceptionMap = new Map(
    ((exceptionRows ?? []) as Array<{ film_id: string | null; internal_note: string }>)
      .filter((row): row is { film_id: string; internal_note: string } => Boolean(row.film_id))
      .map((row) => [row.film_id, row.internal_note]),
  );
  return rawRows.map((row) => {
    const owner = firstEmbed(row.owner);
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      moderation_status: row.moderation_status,
      publication_status: row.publication_status,
      is_featured: row.is_featured,
      featured_order: row.featured_order,
      poster_path: row.poster_path,
      poster_public_path: row.poster_public_path,
      published_at: row.published_at,
      updated_at: row.updated_at,
      owner_name: owner?.display_name ?? "Unknown",
      owner_username: owner?.username ?? "",
      website_only: exceptionMap.has(row.id),
      website_only_note: exceptionMap.get(row.id) ?? null,
    };
  });
}

export interface AdminReportItem extends ReportRow {
  reporter_name: string;
  reporter_username: string;
  handler_name: string | null;
  target_label: string;
  target_href: string | null;
}

export async function listAdminReports(): Promise<AdminReportItem[]> {
  const supabase = await createClient();
  const { data: reports } = await supabase
    .from("reports")
    .select("id, target_type, target_id, reporter_id, reason, details, status, resolution_notes, handled_by, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (reports ?? []) as unknown as ReportRow[];
  if (rows.length === 0) return [];

  const profileIds = new Set<string>();
  for (const row of rows) {
    profileIds.add(row.reporter_id);
    if (row.handled_by) profileIds.add(row.handled_by);
  }
  const filmIds = rows.filter((row) => row.target_type === "film").map((row) => row.target_id);
  const filmmakerIds = rows.filter((row) => row.target_type === "filmmaker").map((row) => row.target_id);
  for (const id of filmmakerIds) profileIds.add(id);

  const [profilesRes, filmsRes] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name").in("id", [...profileIds]),
    filmIds.length > 0
      ? supabase.from("films").select("id, title, slug, moderation_status, publication_status").in("id", filmIds)
      : Promise.resolve({ data: [] }),
  ]);

  const profileMap = new Map(
    ((profilesRes.data ?? []) as Array<{ id: string; username: string; display_name: string }>).map((p) => [p.id, p]),
  );
  const filmMap = new Map(
    ((filmsRes.data ?? []) as Array<{
      id: string;
      title: string;
      slug: string | null;
      moderation_status: string;
      publication_status: string;
    }>).map((f) => [f.id, f]),
  );

  return rows.map((row) => {
    const reporter = profileMap.get(row.reporter_id);
    const handler = row.handled_by ? profileMap.get(row.handled_by) : null;
    let targetLabel = "Unknown target";
    let targetHref: string | null = null;
    if (row.target_type === "film") {
      const film = filmMap.get(row.target_id);
      if (film) {
        targetLabel = film.title;
        targetHref =
          film.moderation_status === "approved" && film.publication_status === "published" && film.slug
            ? `/films/${film.slug}`
            : null;
      } else {
        targetLabel = "Deleted film";
      }
    } else {
      const target = profileMap.get(row.target_id);
      if (target) {
        targetLabel = `${target.display_name} (@${target.username})`;
        targetHref = `/filmmakers/${target.username}`;
      } else {
        targetLabel = "Deleted filmmaker profile";
      }
    }
    return {
      ...row,
      reporter_name: reporter?.display_name ?? "Former member",
      reporter_username: reporter?.username ?? "",
      handler_name: handler?.display_name ?? null,
      target_label: targetLabel,
      target_href: targetHref,
    };
  });
}

export interface AdminUserItem {
  id: string;
  username: string;
  display_name: string;
  role: Profile["role"];
  created_at: string;
  is_self: boolean;
}

export async function listAdminUsers(viewerId: string): Promise<AdminUserItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, role, created_at")
    .order("created_at", { ascending: false })
    .limit(300);
  return ((data ?? []) as Array<{ id: string; username: string; display_name: string; role: Profile["role"]; created_at: string }>).map(
    (row) => ({ ...row, is_self: row.id === viewerId }),
  );
}

export interface AuditLogItem extends AuditLogRow {
  actor_name: string | null;
  actor_username: string | null;
  film_title: string | null;
}

export async function listAuditLogs(page: number): Promise<{ items: AuditLogItem[]; total: number; page: number; pageCount: number }> {
  const supabase = await createClient();
  const perPage = 30;
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * perPage;
  const to = from + perPage - 1;
  const { data, count, error } = await supabase
    .from("moderation_audit_logs")
    .select(
      "id, film_id, actor_id, action, previous_status, new_status, reason, metadata, created_at, actor:profiles!moderation_audit_logs_actor_id_fkey(display_name, username), film:films!moderation_audit_logs_film_id_fkey(title)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, to);
  if (error) throw new Error("Unable to load the audit log.");
  const rows = (data ?? []) as unknown as Array<
    AuditLogRow & {
      actor: { display_name: string; username: string } | { display_name: string; username: string }[] | null;
      film: { title: string } | { title: string }[] | null;
    }
  >;
  const total = count ?? 0;
  return {
    items: rows.map((row) => {
      const actor = firstEmbed(row.actor);
      const film = firstEmbed(row.film);
      return {
        id: row.id,
        film_id: row.film_id,
        actor_id: row.actor_id,
        action: row.action,
        previous_status: row.previous_status,
        new_status: row.new_status,
        reason: row.reason,
        metadata: row.metadata,
        created_at: row.created_at,
        actor_name: actor?.display_name ?? null,
        actor_username: actor?.username ?? null,
        film_title: film?.title ?? null,
      };
    }),
    total,
    page: safePage,
    pageCount: Math.max(1, Math.ceil(total / perPage)),
  };
}
