import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";
import { HUMAN_CREATED_FILM_POLICY_VERSION } from "../../lib/policy/ai-visuals";

/**
 * Curated open-licensed film workflow and security tests against the linked
 * Supabase project: admin-only creation, private drafts, human approval,
 * publication, public attribution/license exposure and owner-less isolation.
 */
describe("curated open-licensed films", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let member: TestUser;
  let moderator: TestUser;
  let adminUser: TestUser;
  let genreId = "";
  let filmId = "";
  const createdUserIds: string[] = [];

  function curatedArgs(overrides: Record<string, unknown> = {}) {
    return {
      p_film_id: null,
      p_title: "Curated DB Test Film",
      p_slug: `curated-db-test-${Date.now().toString(36)}`,
      p_tagline: "A test of the curated import pipeline.",
      p_synopsis: "A curated open-licensed test record used only to verify server-side workflow and RLS.",
      p_release_year: 2020,
      p_runtime_minutes: 10,
      p_runtime_seconds: 600,
      p_country: "Netherlands",
      p_language: "English",
      p_primary_genre_id: genreId,
      p_genre_ids: [genreId],
      p_production_company: "Blender Foundation",
      p_release_info: "Test record",
      p_poster_path: "curated/db-test/poster.jpg",
      p_viewing_url: "https://www.youtube.com/watch?v=eRsGyueVLvQ",
      p_trailer_url: "",
      p_official_website_url: "https://durian.blender.org/",
      p_credits: [{ person_name: "Test Director", credit_type: "director" }],
      p_stills: [{ storage_path: "curated/db-test/still-1.jpg", alt_text: "Test still" }],
      p_creator_name: "Test Director",
      p_production_studio: "Blender Foundation — Test Project",
      p_license_name: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      p_license_url: "https://creativecommons.org/licenses/by/4.0/",
      p_required_attribution: "© Test Producer | example.org",
      p_copyright_notice: "© Test Producer",
      p_license_exceptions: "Logos and trademarks excluded.",
      p_modifications: "Film embedded unmodified; poster cropped from a licensed frame.",
      p_original_source_url: "https://example.org/about",
      p_video_source_url: "https://www.youtube.com/watch?v=eRsGyueVLvQ",
      p_video_source_label: "Official test upload",
      p_evidence_url: "https://example.org/license",
      p_evidence_notes: "Official page states CC BY 4.0 and links the upload.",
      p_no_ai_evidence:
        "Human-made traditional 3D animation produced before generative AI tools; credits list the human team.",
      p_verified_on: new Date().toISOString().slice(0, 10),
      p_poster_source_url: "https://example.org/frame.jpg",
      p_poster_usage_notes: "Official licensed frame cropped to 2:3; no logos.",
      p_still_sources: [{ source_url: "https://example.org/frame.jpg", usage_notes: "Official licensed still." }],
      p_end_credits_notes: "Full upload runtime verified including end credits roll.",
      p_playback_notes: "Embed test verified.",
      ...overrides,
    };
  }

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();
    member = await createTestUser(admin, "curatedmember", "member");
    moderator = await createTestUser(admin, "curatedmod", "moderator");
    adminUser = await createTestUser(admin, "curatedadmin", "admin");
    createdUserIds.push(member.id, moderator.id, adminUser.id);
    const { data: genre, error } = await admin.from("genres").select("id").eq("slug", "animation").single();
    if (error || !genre) throw new Error("Animation genre missing");
    genreId = genre.id as string;
  });

  afterAll(async () => {
    if (admin && filmId) await admin.from("films").delete().eq("id", filmId);
    if (admin) await cleanupTestUsers(admin, createdUserIds);
  });

  it("only administrators can create curated records; non-admins are denied", async () => {
    for (const client of [member.client, moderator.client, anon]) {
      const { error } = await client.rpc("admin_save_curated_film", curatedArgs());
      expect(error).not.toBeNull();
    }
    const { data, error } = await adminUser.client.rpc("admin_save_curated_film", curatedArgs());
    expect(error).toBeNull();
    expect(typeof data).toBe("string");
    filmId = data as string;

    // Non-admins cannot set the curated AI disclosure; admins record it explicitly.
    for (const client of [member.client, moderator.client, anon]) {
      const { error } = await client.rpc("admin_set_curated_ai_disclosure", {
        p_film_id: filmId,
        p_ai_visual_use: "minor_supporting",
        p_ai_visual_use_explanation: "Not allowed.",
      });
      expect(error).not.toBeNull();
    }
    const { error: disclosureError } = await adminUser.client.rpc("admin_set_curated_ai_disclosure", {
      p_film_id: filmId,
      p_ai_visual_use: "minor_supporting",
      p_ai_visual_use_explanation: "Minor AI cleanup on a test still; created by a human team.",
    });
    expect(disclosureError).toBeNull();

    const { data: film } = await admin
      .from("films")
      .select("source_type, owner_id, moderation_status, publication_status, is_featured, runtime_minutes, ai_visual_use, ai_visual_use_explanation, ai_policy_version")
      .eq("id", filmId)
      .single();
    expect(film).toMatchObject({
      source_type: "curated_open_license",
      owner_id: null,
      moderation_status: "draft",
      publication_status: "unpublished",
      is_featured: false,
      runtime_minutes: 10,
      ai_visual_use: "minor_supporting",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
    });
    expect(film?.ai_visual_use_explanation).toContain("Minor AI cleanup");

    const { data: metadata } = await admin
      .from("curated_film_metadata")
      .select("license_name, runtime_seconds, creator_name, production_studio, visual_authorship_notes")
      .eq("film_id", filmId)
      .single();
    expect(metadata).toMatchObject({
      license_name: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      runtime_seconds: 600,
      creator_name: "Test Director",
      production_studio: "Blender Foundation — Test Project",
    });
    expect(metadata?.visual_authorship_notes).toContain("traditional 3D animation");

    const { data: credits } = await admin.from("credits").select("person_name, credit_type, profile_id").eq("film_id", filmId);
    expect(credits).toEqual([{ person_name: "Test Director", credit_type: "director", profile_id: null }]);
  });

  it("drafts and licensing metadata stay private to the public while staff can review them", async () => {
    for (const client of [anon, member.client]) {
      const { data: films } = await client.from("films").select("id").eq("id", filmId);
      expect(films ?? []).toHaveLength(0);
      const { data: meta } = await client.from("curated_film_metadata").select("film_id").eq("film_id", filmId);
      expect(meta ?? []).toHaveLength(0);
      const { data: credits } = await client.from("credits").select("id").eq("film_id", filmId);
      expect(credits ?? []).toHaveLength(0);
    }
    for (const client of [anon, member.client, moderator.client]) {
      const { data: published } = await client.from("published_films").select("id").eq("id", filmId);
      expect(published ?? []).toHaveLength(0);
    }
    const { data: adminView } = await adminUser.client.from("films").select("id").eq("id", filmId);
    expect(adminView ?? []).toHaveLength(1);
    const { data: modMeta } = await moderator.client.from("curated_film_metadata").select("film_id").eq("film_id", filmId);
    expect(modMeta ?? []).toHaveLength(1);
  });

  it("enforces human submission, approval and publication with audit logs and no fake owner notifications", async () => {
    // Cannot publish before approval; moderator cannot submit (admin-only).
    const { error: earlyPublish } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.jpg`,
      p_media_public: {},
    });
    expect(earlyPublish).not.toBeNull();
    const { error: modSubmit } = await moderator.client.rpc("admin_submit_curated_film", { p_film_id: filmId });
    expect(modSubmit).not.toBeNull();

    const { error: submitError } = await adminUser.client.rpc("admin_submit_curated_film", { p_film_id: filmId });
    expect(submitError).toBeNull();
    const { data: pending } = await admin.from("films").select("moderation_status, submitted_at").eq("id", filmId).single();
    expect(pending?.moderation_status).toBe("pending_review");
    expect(pending?.submitted_at).toBeTruthy();

    // Curated records cannot be edited while pending; changes_requested is not allowed.
    const { error: editPending } = await adminUser.client.rpc("admin_save_curated_film", curatedArgs({ p_film_id: filmId }));
    expect(editPending).not.toBeNull();
    const { error: changesError } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "changes_requested",
      p_filmmaker_feedback: "not allowed for curated",
    });
    expect(changesError).not.toBeNull();

    const { error: approveError } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "approved",
      p_private_notes: "License and source checked in human review.",
      p_filmmaker_feedback: "Licensing verified.",
    });
    expect(approveError).toBeNull();
    const { error: publishError } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.jpg`,
      p_media_public: {},
    });
    expect(publishError).toBeNull();

    const { data: audit } = await admin
      .from("moderation_audit_logs")
      .select("action, actor_id, metadata")
      .eq("film_id", filmId)
      .order("created_at", { ascending: true });
    const actions = (audit ?? []).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(["curated_created", "curated_submitted", "approved", "published"]));
    expect((audit ?? []).some((row) => row.metadata?.service_role_preparation === false)).toBe(true);

    // No in-app or email notification should be generated for an owner-less curated record.
    const { data: notifications } = await admin
      .from("notifications")
      .select("id")
      .contains("metadata", { film_id: filmId });
    expect(notifications ?? []).toHaveLength(0);
  });

  it("published curated records expose attribution/license publicly without a fake filmmaker identity", async () => {
    const { data: publicFilm, error } = await anon
      .from("published_films")
      .select("*")
      .eq("id", filmId)
      .single();
    expect(error).toBeNull();
    expect(publicFilm).toMatchObject({
      title: "Curated DB Test Film",
      source_type: "curated_open_license",
      filmmaker_id: null,
      filmmaker_username: null,
      filmmaker_name: "Test Director",
      filmmaker_role: null,
      production_company: "Blender Foundation",
    });

    const { data: publicMeta, error: metaError } = await anon
      .from("curated_film_metadata")
      .select("license_name, license_url, required_attribution, original_source_url, visual_authorship_notes")
      .eq("film_id", filmId)
      .single();
    expect(metaError).toBeNull();
    expect(publicMeta).toMatchObject({
      license_name: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      license_url: "https://creativecommons.org/licenses/by/4.0/",
      original_source_url: "https://example.org/about",
    });
    expect(publicMeta?.visual_authorship_notes).toContain("traditional 3D animation");

    const { data: publicCredits } = await anon
      .from("published_film_credits")
      .select("person_name, credit_type, slug")
      .eq("film_id", filmId);
    expect(publicCredits).toEqual([{ person_name: "Test Director", credit_type: "director", slug: String(publicFilm!.slug) }]);

    // Filmmaker submission path remains isolated: member cannot forge a curated record.
    const { error: memberInsertError } = await member.client.from("films").insert({
      owner_id: null,
      source_type: "curated_open_license",
      title: "Forged curated film",
      synopsis: "A member should never be able to create a curated record or owner-less film.",
    });
    expect(memberInsertError).not.toBeNull();
  });
});
