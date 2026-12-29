import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  authorizeFilmForTest,
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";
import { HUMAN_CREATED_FILM_POLICY_VERSION } from "../../lib/policy/ai-visuals";
import { evaluateRevisionDisclosure, revisionApprovalBlocker } from "../../lib/policy/revision-disclosure";
import { revisionProposedDataSchema } from "../../lib/validation/film";

/**
 * Regression coverage for the revision approval workflow:
 * published films, legacy policy versions, metadata-only revisions, material
 * disclosure changes, rejection, and preservation of original approval history.
 */
describe("revision policy inheritance and approval", () => {
  let admin: SupabaseClient;
  let filmmaker: TestUser;
  let moderator: TestUser;
  let genreId = "";
  const createdUserIds: string[] = [];
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;

  beforeAll(async () => {
    admin = createAdminClient();
    filmmaker = await createTestUser(admin, "revpolicyfilm", "filmmaker");
    moderator = await createTestUser(admin, "revpolicymod", "moderator");
    createdUserIds.push(filmmaker.id, moderator.id);
    const { data: genre, error } = await admin.from("genres").select("id").eq("slug", "drama").single();
    if (error || !genre) throw new Error(`genre lookup failed: ${error?.message}`);
    genreId = genre.id as string;
  });

  afterAll(async () => {
    if (admin) await cleanupTestUsers(admin, createdUserIds);
  });

  function revisionProposedData(
    posterPath: string,
    title: string,
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      title,
      tagline: "Revised tagline",
      synopsis: "A revised synopsis for the approved and published test film, long enough for validation.",
      release_year: 2026,
      runtime_minutes: 7,
      primary_genre_id: genreId,
      genre_ids: [genreId],
      country: "Testland",
      language: "English",
      production_company: "Revision Test Studio",
      release_info: "Updated release information",
      creative_process_notes: "Human-made stop motion with practical lighting.",
      trailer_url: "",
      viewing_url: "https://example.com/watch-revision",
      official_website_url: "",
      poster_path: posterPath,
      credits: [{ person_name: "Revision Test Director", credit_type: "director", display_order: 0 }],
      media: [],
      is_original_work: true,
      has_artwork_permission: true,
      is_publicly_available: true,
      has_mature_content: false,
      has_graphic_violence: false,
      has_sensitive_subject: false,
      ai_visual_use: "none",
      ai_visual_use_explanation: null,
      ...overrides,
    };
  }

  async function createApprovedPublishedFilm(label: string): Promise<{ id: string; title: string; posterPath: string }> {
    const title = `Revision Policy ${label} ${stamp}`;
    const posterPath = `${filmmaker.id}/pending-${label}-${stamp}/poster.png`;
    const { data: draft, error: draftError } = await filmmaker.client
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title,
        synopsis: "A published test film used to verify ordinary revision policy inheritance end to end.",
        release_year: 2026,
        runtime_minutes: 6,
        country: "Testland",
        language: "English",
        primary_genre_id: genreId,
        poster_path: posterPath,
        is_original_work: true,
        has_artwork_permission: true,
        ai_visual_use: "none",
        creative_process_notes: "Hand-built miniature sets and practical lighting.",
      })
      .select("id")
      .single();
    expect(draftError).toBeNull();
    const filmId = draft!.id as string;

    const { error: genreError } = await filmmaker.client
      .from("film_genres")
      .insert({ film_id: filmId, genre_id: genreId });
    expect(genreError).toBeNull();
    const { error: creditError } = await filmmaker.client
      .from("credits")
      .insert({ film_id: filmId, person_name: "Revision Test Director", credit_type: "director", display_order: 0 });
    expect(creditError).toBeNull();

    await authorizeFilmForTest(filmmaker.client, filmId);
    const { error: submitError } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(submitError).toBeNull();
    const { error: approveError } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "approved",
      p_private_notes: "Original approval notes",
      p_filmmaker_feedback: "Original approval feedback.",
      p_reason: null,
      p_violation_category: null,
    });
    expect(approveError).toBeNull();
    const { error: publishError } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.png`,
      p_media_public: {},
    });
    expect(publishError).toBeNull();
    return { id: filmId, title, posterPath };
  }

  it("publishes filmmaker notes only after review and preserves them across older revisions", async () => {
    const film = await createApprovedPublishedFilm("Note");
    const anon = createAnonClient();
    const directEdit = await filmmaker.client.from("films").update({ filmmaker_note: "Unreviewed" }).eq("id", film.id).select("id");
    expect(directEdit.data ?? []).toHaveLength(0);
    const proposed = revisionProposedData(film.posterPath, film.title, { filmmaker_note: "A story about home." });
    const { data: revision, error } = await filmmaker.client.from("film_revisions")
      .insert({ film_id: film.id, proposed_data: proposed, submitted_by: filmmaker.id }).select("id").single();
    expect(error).toBeNull();
    const before = await anon.from("films").select("filmmaker_note").eq("id", film.id).single();
    expect(before.data?.filmmaker_note).toBeNull();
    const reviewed = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id, p_decision: "approved", p_feedback: "Approved",
      p_private_notes: "", p_poster_public_path: null, p_media_public: {},
    });
    expect(reviewed.error).toBeNull();
    const after = await anon.from("films").select("filmmaker_note").eq("id", film.id).single();
    expect(after.data?.filmmaker_note).toBe("A story about home.");
    const legacy = revisionProposedData(film.posterPath, film.title);
    const oldRevision = await filmmaker.client.from("film_revisions")
      .insert({ film_id: film.id, proposed_data: legacy, submitted_by: filmmaker.id }).select("id").single();
    expect(oldRevision.error).toBeNull();
    const oldReview = await moderator.client.rpc("review_film_revision", {
      p_revision_id: oldRevision.data!.id, p_decision: "approved", p_feedback: "Approved",
      p_private_notes: "", p_poster_public_path: null, p_media_public: {},
    });
    expect(oldReview.error).toBeNull();
    const retained = await anon.from("films").select("filmmaker_note").eq("id", film.id).single();
    expect(retained.data?.filmmaker_note).toBe("A story about home.");
  });

  it("metadata-only revision of a published film inherits its disclosure and preserves history until approval", async () => {
    const film = await createApprovedPublishedFilm("Metadata");
    const { data: originalFilm, error: originalError } = await admin
      .from("films")
      .select(
        "title, publication_status, published_at, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, no_ai_policy_version, no_ai_confirmed_at",
      )
      .eq("id", film.id)
      .single();
    expect(originalError).toBeNull();
    expect(originalFilm?.publication_status).toBe("published");
    expect(originalFilm?.ai_visual_use).toBe("none");
    expect(originalFilm?.ai_policy_version).toBe(HUMAN_CREATED_FILM_POLICY_VERSION);

    const { data: originalReview } = await moderator.client
      .from("moderation_reviews")
      .select("id, decision, filmmaker_feedback")
      .eq("film_id", film.id)
      .single();
    const { data: originalAuth } = await filmmaker.client
      .from("distribution_authorizations")
      .select("id, status, accepted_at, agreement_version")
      .eq("work_type", "film")
      .eq("film_id", film.id)
      .single();
    const { data: originalAudits } = await admin
      .from("moderation_audit_logs")
      .select("id, action")
      .eq("film_id", film.id)
      .in("action", ["submitted", "approved", "published"]);

    const proposed = revisionProposedData(film.posterPath, `${film.title} Revised`);
    delete proposed.ai_visual_use;
    delete proposed.ai_visual_use_explanation;
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({ film_id: film.id, proposed_data: proposed, submitted_by: filmmaker.id })
      .select("id, status, ai_visual_use, ai_policy_version, ai_confirmed_at, ai_disclosure_source")
      .single();
    expect(revisionError).toBeNull();
    expect(revision?.ai_visual_use).toBe("none");
    expect(revision?.ai_policy_version).toBe(originalFilm?.ai_policy_version);
    expect(revision?.ai_confirmed_at).toBe(originalFilm?.ai_confirmed_at);
    expect(revision?.ai_disclosure_source).toBe("inherited");

    // Published public record stays exactly unchanged while the revision is pending.
    const { data: beforeApproval } = await admin
      .from("films")
      .select("title, publication_status, published_at")
      .eq("id", film.id)
      .single();
    expect(beforeApproval).toMatchObject({
      title: film.title,
      publication_status: "published",
      published_at: originalFilm?.published_at,
    });
    const { data: publicBefore } = await admin.from("published_films").select("title").eq("id", film.id).single();
    expect(publicBefore?.title).toBe(film.title);

    const { error: reviewError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Ordinary metadata update approved.",
      p_private_notes: "Inherited original disclosure verified.",
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(reviewError).toBeNull();

    const { data: applied } = await admin
      .from("films")
      .select(
        "title, publication_status, published_at, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at",
      )
      .eq("id", film.id)
      .single();
    expect(applied).toMatchObject({
      title: `${film.title} Revised`,
      publication_status: "published",
      published_at: originalFilm?.published_at,
      ai_visual_use: "none",
      ai_visual_use_explanation: null,
      ai_policy_version: originalFilm?.ai_policy_version,
      ai_confirmed_at: originalFilm?.ai_confirmed_at,
    });

    const { data: reviews } = await moderator.client
      .from("moderation_reviews")
      .select("id, decision, revision_id, filmmaker_feedback")
      .eq("film_id", film.id);
    expect(reviews).toHaveLength(2);
    expect(reviews?.some((row) => row.id === originalReview?.id)).toBe(true);
    expect(reviews?.some((row) => row.revision_id === revision!.id && row.decision === "approved")).toBe(true);

    const { data: audits } = await moderator.client
      .from("moderation_audit_logs")
      .select("id, action, metadata")
      .eq("film_id", film.id);
    for (const original of originalAudits ?? []) {
      expect(audits?.some((row) => row.id === original.id)).toBe(true);
    }
    const revisionAudit = audits?.find((row) => row.action === "revision_approved");
    expect(revisionAudit?.metadata).toMatchObject({
      revision_id: revision!.id,
      ai_visual_use: "none",
      ai_policy_version: originalFilm?.ai_policy_version,
      ai_confirmed_at: originalFilm?.ai_confirmed_at,
    });

    const { data: authAfter } = await filmmaker.client
      .from("distribution_authorizations")
      .select("id, status, accepted_at, agreement_version")
      .eq("work_type", "film")
      .eq("film_id", film.id)
      .single();
    expect(authAfter).toEqual(originalAuth);

    const { data: publicAfter } = await admin.from("published_films").select("title").eq("id", film.id).single();
    expect(publicAfter?.title).toBe(`${film.title} Revised`);
  });

  it("legacy approval under an earlier policy version remains valid for an ordinary revision", async () => {
    const film = await createApprovedPublishedFilm("Legacy");
    const legacyVersion = "2026-12-23.1";
    const legacyConfirmedAt = "2026-12-20T10:00:00.000Z";
    const { error: legacyUpdateError } = await admin
      .from("films")
      .update({
        ai_policy_version: legacyVersion,
        ai_confirmed_at: legacyConfirmedAt,
      })
      .eq("id", film.id);
    expect(legacyUpdateError).toBeNull();

    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({
        film_id: film.id,
        proposed_data: revisionProposedData(film.posterPath, `${film.title} Legacy Revised`, {
          ai_policy_version: legacyVersion,
        }),
        submitted_by: filmmaker.id,
      })
      .select("id, ai_policy_version, ai_confirmed_at, ai_disclosure_source")
      .single();
    expect(revisionError).toBeNull();
    expect(revision?.ai_policy_version).toBe(legacyVersion);
    expect(new Date(revision?.ai_confirmed_at ?? "").toISOString()).toBe(legacyConfirmedAt);
    expect(revision?.ai_disclosure_source).toBe("inherited");

    const { error: reviewError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Legacy disclosure inherited for ordinary update.",
      p_private_notes: null,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(reviewError).toBeNull();

    const { data: applied } = await admin
      .from("films")
      .select("title, publication_status, ai_visual_use, ai_policy_version, ai_confirmed_at")
      .eq("id", film.id)
      .single();
    expect(applied).toMatchObject({
      title: `${film.title} Legacy Revised`,
      publication_status: "published",
      ai_visual_use: "none",
      ai_policy_version: legacyVersion,
    });
    expect(new Date(applied?.ai_confirmed_at ?? "").toISOString()).toBe(legacyConfirmedAt);

    const { data: audit } = await moderator.client
      .from("moderation_audit_logs")
      .select("metadata")
      .eq("film_id", film.id)
      .eq("action", "revision_approved")
      .single();
    expect(audit?.metadata).toMatchObject({
      revision_id: revision!.id,
      ai_policy_version: legacyVersion,
    });
    expect(new Date((audit?.metadata as { ai_confirmed_at?: string })?.ai_confirmed_at ?? "").toISOString()).toBe(
      legacyConfirmedAt,
    );
  });

  it("material AI disclosure changes require and record a revision-specific current disclosure", async () => {
    const film = await createApprovedPublishedFilm("Material");
    const { data: originalFilm } = await admin
      .from("films")
      .select("ai_confirmed_at")
      .eq("id", film.id)
      .single();
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({
        film_id: film.id,
        proposed_data: revisionProposedData(film.posterPath, `${film.title} Material Revised`, {
          ai_visual_use: "minor_supporting",
          ai_visual_use_explanation: "Two small background elements were generated with AI tools.",
          ai_policy_version: "old-version",
          ai_confirmed_at: "2026-12-24T20:30:00.000Z",
        }),
        submitted_by: filmmaker.id,
      })
      .select("id, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, ai_disclosure_source")
      .single();
    expect(revisionError).toBeNull();
    expect(revision?.ai_visual_use).toBe("minor_supporting");
    expect(revision?.ai_disclosure_source).toBe("revision");
    expect(revision?.ai_policy_version).toBe(HUMAN_CREATED_FILM_POLICY_VERSION);
    expect(revision?.ai_confirmed_at).toBeTruthy();
    expect(revision?.ai_confirmed_at).not.toBe(originalFilm?.ai_confirmed_at);

    const { error: reviewError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Updated AI disclosure reviewed and approved.",
      p_private_notes: "Material disclosure change verified.",
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(reviewError).toBeNull();

    const { data: applied } = await admin
      .from("films")
      .select("ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, publication_status")
      .eq("id", film.id)
      .single();
    expect(applied).toMatchObject({
      ai_visual_use: "minor_supporting",
      ai_visual_use_explanation: "Two small background elements were generated with AI tools.",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: revision?.ai_confirmed_at,
      publication_status: "published",
    });

    const { data: audit } = await moderator.client
      .from("moderation_audit_logs")
      .select("metadata")
      .eq("film_id", film.id)
      .eq("action", "revision_approved")
      .single();
    expect(audit?.metadata).toMatchObject({
      ai_visual_use: "minor_supporting",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: revision?.ai_confirmed_at,
    });
  });

  it("staff can reject a pending revision without changing the published film or its history", async () => {
    const film = await createApprovedPublishedFilm("Reject");
    const { data: originalFilm } = await admin
      .from("films")
      .select("title, publication_status, ai_policy_version, ai_confirmed_at")
      .eq("id", film.id)
      .single();
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({
        film_id: film.id,
        proposed_data: revisionProposedData(film.posterPath, `${film.title} Rejected Change`),
        submitted_by: filmmaker.id,
      })
      .select("id, ai_disclosure_source")
      .single();
    expect(revisionError).toBeNull();
    expect(revision?.ai_disclosure_source).toBe("inherited");

    const { error: rejectError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "rejected",
      p_feedback: "Please keep the original title; the proposed metadata is not accurate.",
      p_private_notes: "Rejected during staff moderation test.",
      p_poster_public_path: null,
      p_media_public: {},
      p_violation_category: "misleading_information",
    });
    expect(rejectError).toBeNull();

    const { data: filmAfter } = await admin
      .from("films")
      .select("title, publication_status, ai_policy_version, ai_confirmed_at")
      .eq("id", film.id)
      .single();
    expect(filmAfter).toEqual(originalFilm);

    const { data: revisionAfter } = await admin
      .from("film_revisions")
      .select("status, reviewer_feedback")
      .eq("id", revision!.id)
      .single();
    expect(revisionAfter?.status).toBe("rejected");
    expect(revisionAfter?.reviewer_feedback).toContain("original title");

    const { data: reviews } = await moderator.client
      .from("moderation_reviews")
      .select("decision, violation_category, revision_id")
      .eq("film_id", film.id)
      .eq("revision_id", revision!.id);
    expect(reviews?.[0]).toMatchObject({
      decision: "rejected",
      violation_category: "misleading_information",
    });
    const { data: audit } = await moderator.client
      .from("moderation_audit_logs")
      .select("action, metadata")
      .eq("film_id", film.id)
      .eq("action", "revision_rejected")
      .single();
    expect(audit?.metadata).toMatchObject({
      revision_id: revision!.id,
      violation_category: "misleading_information",
    });
  });

  it("production-like ordinary pending revision with JSON-null explanation is schema-valid and approves", async () => {
    const film = await createApprovedPublishedFilm("ProdFixture");
    const { data: originalFilm } = await admin
      .from("films")
      .select("title, ai_visual_use, ai_policy_version, ai_confirmed_at, publication_status")
      .eq("id", film.id)
      .single();
    const proposed = revisionProposedData(film.posterPath, `${film.title} Prod Updated`, {
      // Exact shape the database trigger writes for the "none" option: JSON null.
      ai_visual_use: "none",
      ai_visual_use_explanation: null,
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: "2026-12-24T20:29:34.985228+00:00",
      has_mature_content: true,
      has_sensitive_subject: true,
      runtime_minutes: 2,
      genre_ids: [genreId],
      credits: [{ person_name: "Revision Test Director", credit_type: "director", display_order: 0 }],
    });
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({ film_id: film.id, proposed_data: proposed, submitted_by: filmmaker.id })
      .select("id, proposed_data, ai_disclosure_source, ai_visual_use, ai_policy_version, ai_confirmed_at")
      .single();
    expect(revisionError).toBeNull();
    expect(revision?.ai_disclosure_source).toBe("inherited");
    expect(revisionProposedDataSchema.safeParse(revision?.proposed_data).success).toBe(true);

    const evaluation = evaluateRevisionDisclosure(
      {
        ...originalFilm,
        is_original_work: true,
        has_artwork_permission: true,
        owner_id: filmmaker.id,
      },
      revision as unknown as Parameters<typeof evaluateRevisionDisclosure>[1],
    );
    expect(evaluation.valid).toBe(true);
    expect(evaluation.inherited).toBe(true);
    expect(revisionApprovalBlocker(true, evaluation)).toBeNull();

    const { error: reviewError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Exact production-like fixture approved.",
      p_private_notes: "Verified schema and inheritance.",
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(reviewError).toBeNull();
    const { data: applied } = await admin
      .from("films")
      .select("title, publication_status, ai_visual_use, ai_policy_version, ai_confirmed_at")
      .eq("id", film.id)
      .single();
    expect(applied).toMatchObject({
      title: `${film.title} Prod Updated`,
      publication_status: "published",
      ai_visual_use: "none",
      ai_policy_version: originalFilm?.ai_policy_version,
      ai_confirmed_at: originalFilm?.ai_confirmed_at,
    });
  });

  it("concurrent approval attempts apply once and do not duplicate reviews, audits or notifications", async () => {
    const film = await createApprovedPublishedFilm("Concurrent");
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({
        film_id: film.id,
        proposed_data: revisionProposedData(film.posterPath, `${film.title} Concurrent Updated`),
        submitted_by: filmmaker.id,
      })
      .select("id")
      .single();
    expect(revisionError).toBeNull();

    const results = await Promise.all([
      moderator.client.rpc("review_film_revision", {
        p_revision_id: revision!.id,
        p_decision: "approved",
        p_feedback: "Concurrent approval A.",
        p_private_notes: null,
        p_poster_public_path: null,
        p_media_public: {},
      }),
      moderator.client.rpc("review_film_revision", {
        p_revision_id: revision!.id,
        p_decision: "approved",
        p_feedback: "Concurrent approval B.",
        p_private_notes: null,
        p_poster_public_path: null,
        p_media_public: {},
      }),
    ]);
    expect(results.filter((result) => result.error === null)).toHaveLength(1);
    expect(results.filter((result) => result.error !== null)).toHaveLength(1);

    const { data: applied } = await admin.from("films").select("title").eq("id", film.id).single();
    expect(applied?.title).toBe(`${film.title} Concurrent Updated`);
    const { data: reviews } = await admin
      .from("moderation_reviews")
      .select("id, decision, revision_id")
      .eq("film_id", film.id)
      .eq("revision_id", revision!.id);
    expect(reviews).toHaveLength(1);
    expect(reviews?.[0]?.decision).toBe("approved");
    const { data: audits } = await admin
      .from("moderation_audit_logs")
      .select("id")
      .eq("film_id", film.id)
      .eq("action", "revision_approved");
    expect(audits).toHaveLength(1);
    const { data: notifications } = await admin
      .from("notifications")
      .select("id")
      .eq("user_id", filmmaker.id)
      .eq("type", "revision_approved")
      .contains("metadata", { revision_id: revision!.id });
    expect(notifications).toHaveLength(1);
  });

  it("unauthorized users cannot approve revisions and the public film remains unchanged", async () => {
    const film = await createApprovedPublishedFilm("Unauthorized");
    const { data: originalFilm } = await admin
      .from("films")
      .select("title, publication_status")
      .eq("id", film.id)
      .single();
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({
        film_id: film.id,
        proposed_data: revisionProposedData(film.posterPath, `${film.title} Unauthorized Updated`),
        submitted_by: filmmaker.id,
      })
      .select("id")
      .single();
    expect(revisionError).toBeNull();

    const { error: attackError } = await filmmaker.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Attack.",
      p_private_notes: null,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(attackError).not.toBeNull();
    const { data: stillPending } = await admin
      .from("film_revisions")
      .select("status")
      .eq("id", revision!.id)
      .single();
    expect(stillPending?.status).toBe("pending");
    const { data: filmAfter } = await admin
      .from("films")
      .select("title, publication_status")
      .eq("id", film.id)
      .single();
    expect(filmAfter).toEqual(originalFilm);
  });

  it("a failed approval transaction leaves the film and pending revision unchanged", async () => {
    const film = await createApprovedPublishedFilm("Rollback");
    const { data: originalFilm } = await admin
      .from("films")
      .select("title, poster_path, publication_status")
      .eq("id", film.id)
      .single();
    const newPosterPath = `${filmmaker.id}/${film.id}/new-poster.png`;
    const { data: revision, error: revisionError } = await filmmaker.client
      .from("film_revisions")
      .insert({
        film_id: film.id,
        proposed_data: revisionProposedData(newPosterPath, `${film.title} Rollback Updated`),
        submitted_by: filmmaker.id,
      })
      .select("id")
      .single();
    expect(revisionError).toBeNull();

    // A published film requires a copied public poster path when the poster changes.
    const { error: failedApproval } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Should roll back.",
      p_private_notes: null,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(failedApproval).not.toBeNull();
    const { data: filmAfter } = await admin
      .from("films")
      .select("title, poster_path, publication_status")
      .eq("id", film.id)
      .single();
    expect(filmAfter).toEqual(originalFilm);
    const { data: revisionAfter } = await admin
      .from("film_revisions")
      .select("status, reviewed_at")
      .eq("id", revision!.id)
      .single();
    expect(revisionAfter).toMatchObject({ status: "pending", reviewed_at: null });
    const { data: reviews } = await admin
      .from("moderation_reviews")
      .select("id")
      .eq("revision_id", revision!.id);
    expect(reviews ?? []).toHaveLength(0);

    // Once the public copy is provided, the same proposal applies atomically.
    const { error: retryError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revision!.id,
      p_decision: "approved",
      p_feedback: "Approved after public copy was prepared.",
      p_private_notes: null,
      p_poster_public_path: `${film.id}/poster-public.png`,
      p_media_public: {},
    });
    expect(retryError).toBeNull();
    const { data: applied } = await admin
      .from("films")
      .select("title, poster_public_path")
      .eq("id", film.id)
      .single();
    expect(applied).toMatchObject({
      title: `${film.title} Rollback Updated`,
      poster_public_path: `${film.id}/poster-public.png`,
    });
  });
});
