import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  authorizeFilmForTest,
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  TINY_PNG,
  type TestUser,
} from "../helpers/supabase";
import { HUMAN_CREATED_FILM_POLICY_VERSION } from "../../lib/policy/ai-visuals";

/**
 * Database security tests executed against the linked Supabase project with
 * real JWTs (anon publishable key + password sign-in) so that PostgREST, RLS,
 * column privileges, triggers and SECURITY DEFINER RPCs all run for real.
 * Accounts are created with clearly test-only addresses and removed afterwards.
 */
describe("RLS, privilege escalation and storage isolation", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let memberA: TestUser;
  let memberB: TestUser;
  let filmmaker: TestUser;
  let filmmakerB: TestUser;
  let moderator: TestUser;
  let adminUser: TestUser;
  let activator: TestUser;
  let dramaId: string;
  let comedyId: string;
  let filmId: string;
  let revisionId: string;
  let policyVersion: string;
  const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";
  let ownerEmailBefore: boolean | null = null;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();
    // Submission tests trigger the staff alert, which includes the real owner.
    // Keep the live email worker from delivering test alerts while assertions
    // run; notifications are cleaned up with the test films.
    const { data: owner } = await admin
      .from("profiles")
      .select("email_notifications_enabled")
      .eq("id", OWNER_PROFILE_ID)
      .maybeSingle();
    if (owner) {
      ownerEmailBefore = owner.email_notifications_enabled;
      await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", OWNER_PROFILE_ID);
    }
    memberA = await createTestUser(admin, "membera", "member");
    memberB = await createTestUser(admin, "memberb", "member");
    filmmaker = await createTestUser(admin, "filmmaker", "filmmaker");
    filmmakerB = await createTestUser(admin, "filmmakerb", "filmmaker");
    moderator = await createTestUser(admin, "moderator", "moderator");
    adminUser = await createTestUser(admin, "adminuser", "admin");
    activator = await createTestUser(admin, "activator", "member");
    createdUserIds.push(
      memberA.id,
      memberB.id,
      filmmaker.id,
      filmmakerB.id,
      moderator.id,
      adminUser.id,
      activator.id,
    );

    const { data: genres, error } = await admin.from("genres").select("id, slug").in("slug", ["drama", "comedy"]);
    if (error || !genres) throw new Error(`genre lookup failed: ${error?.message}`);
    dramaId = genres.find((g) => g.slug === "drama")!.id;
    comedyId = genres.find((g) => g.slug === "comedy")!.id;

    const { data: dbPolicyVersion, error: policyError } = await admin.rpc(
      "current_human_created_film_policy_version",
    );
    if (policyError || !dbPolicyVersion) throw new Error(`policy version lookup failed: ${policyError?.message}`);
    policyVersion = dbPolicyVersion as string;
  });

  it("the Human-Created Film Policy version matches between app and database", async () => {
    expect(policyVersion).toBe(HUMAN_CREATED_FILM_POLICY_VERSION);
  });

  afterAll(async () => {
    if (admin) await cleanupTestUsers(admin, createdUserIds);
    if (admin && ownerEmailBefore !== null) {
      await admin
        .from("profiles")
        .update({ email_notifications_enabled: ownerEmailBefore })
        .eq("id", OWNER_PROFILE_ID);
    }
  });

  it("new accounts start as members and profiles never store email addresses", async () => {
    const { data: profile } = await admin
      .from("profiles")
      .select("*")
      .eq("id", memberA.id)
      .single();
    expect(profile?.role).toBe("member");
    expect(Object.keys(profile ?? {})).not.toContain("email");
    // Public profile fields are readable by anonymous visitors.
    const { data: publicProfile } = await anon.from("profiles").select("username, display_name").eq("id", memberA.id).single();
    expect(publicProfile?.username).toBe(memberA.username);
  });

  it("members cannot create film drafts (filmmaker accounts only)", async () => {
    const { error } = await memberA.client.from("films").insert({
      owner_id: memberA.id,
      title: "Member draft attempt",
      synopsis: "Members should not be able to create film submissions.",
    });
    expect(error).not.toBeNull();
  });

  it("filmmakers can create private drafts and cannot smuggle status or featured flags on insert", async () => {
    const { data: draft, error } = await filmmaker.client
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: "Test Draft Film",
        synopsis: "A sufficiently long synopsis used for verifying security policies end to end.",
        release_year: 2025,
        runtime_minutes: 12,
        country: "Testland",
        language: "English",
        primary_genre_id: dramaId,
      })
      .select("id, moderation_status, publication_status, is_featured, slug")
      .single();
    expect(error).toBeNull();
    expect(draft).toMatchObject({ moderation_status: "draft", publication_status: "unpublished", is_featured: false, slug: null });
    filmId = draft!.id as string;

    // A film cannot be inserted already approved.
    const { error: smuggled } = await filmmaker.client.from("films").insert({
      owner_id: filmmaker.id,
      title: "Approved on insert?",
      synopsis: "Attempting to insert an approved film should fail at the database layer.",
      moderation_status: "approved",
    });
    expect(smuggled).not.toBeNull();

    // Someone else's owner_id is rejected.
    const { error: spoofedOwner } = await filmmaker.client.from("films").insert({
      owner_id: memberA.id,
      title: "Spoofed owner",
      synopsis: "Attempting to insert a film owned by another user should fail.",
    });
    expect(spoofedOwner).not.toBeNull();
  });

  it("drafts are invisible to other members, other filmmakers, moderators' public view... and anonymous visitors", async () => {
    for (const client of [anon, memberA.client, memberB.client, filmmakerB.client]) {
      const { data } = await client.from("films").select("id").eq("id", filmId);
      expect(data ?? []).toHaveLength(0);
    }
    const { data: own } = await filmmaker.client.from("films").select("id").eq("id", filmId);
    expect(own).toHaveLength(1);
    const { data: publicView } = await anon.from("published_films").select("id").eq("id", filmId);
    expect(publicView ?? []).toHaveLength(0);
  });

  it("filmmakers cannot approve, publish, feature or transfer their own film via direct updates", async () => {
    const { error: approveError, count: approveCount } = await filmmaker.client
      .from("films")
      .update({ moderation_status: "approved" })
      .eq("id", filmId)
      .select("id");
    expect(approveError ?? approveCount === 0).toBeTruthy();

    const { error: publishError, count: publishCount } = await filmmaker.client
      .from("films")
      .update({ publication_status: "published" })
      .eq("id", filmId)
      .select("id");
    expect(publishError ?? publishCount === 0).toBeTruthy();

    const { error: featureError, count: featureCount } = await filmmaker.client
      .from("films")
      .update({ is_featured: true })
      .eq("id", filmId)
      .select("id");
    expect(featureError ?? featureCount === 0).toBeTruthy();

    const { error: ownerError, count: ownerCount } = await filmmaker.client
      .from("films")
      .update({ owner_id: memberA.id })
      .eq("id", filmId)
      .select("id");
    expect(ownerError ?? ownerCount === 0).toBeTruthy();

    const { data: unchanged } = await admin
      .from("films")
      .select("moderation_status, publication_status, is_featured, owner_id")
      .eq("id", filmId)
      .single();
    expect(unchanged).toMatchObject({
      moderation_status: "draft",
      publication_status: "unpublished",
      is_featured: false,
      owner_id: filmmaker.id,
    });
  });

  it("other users cannot modify, delete or read credits of another filmmaker's film", async () => {
    // Other member attempts to write credits on the draft.
    const { error: memberCredit } = await memberB.client
      .from("credits")
      .insert({ film_id: filmId, person_name: "Intruder", credit_type: "director", display_order: 0 });
    expect(memberCredit).not.toBeNull();

    const { error: otherFilmmakerCredit } = await filmmakerB.client
      .from("credits")
      .insert({ film_id: filmId, person_name: "Other filmmaker", credit_type: "director", display_order: 0 });
    expect(otherFilmmakerCredit).not.toBeNull();

    // Other users cannot update or delete the film.
    const { data: updatedByOther } = await filmmakerB.client
      .from("films")
      .update({ title: "Hijacked title" })
      .eq("id", filmId)
      .select("id");
    expect(updatedByOther ?? []).toHaveLength(0);
    const { data: deletedByOther } = await memberB.client.from("films").delete().eq("id", filmId).select("id");
    expect(deletedByOther ?? []).toHaveLength(0);

    // Other users cannot add genres to the film.
    const { error: genreIntrude } = await memberB.client.from("film_genres").insert({ film_id: filmId, genre_id: comedyId });
    expect(genreIntrude).not.toBeNull();

    // Owner can add credits, but credits of a private draft stay invisible publicly.
    const { data: credit, error: creditError } = await filmmaker.client
      .from("credits")
      .insert({ film_id: filmId, person_name: "Test filmmaker", credit_type: "director", display_order: 0, profile_id: filmmaker.id })
      .select("id")
      .single();
    expect(creditError).toBeNull();
    const { data: anonCredits } = await anon.from("credits").select("id").eq("film_id", filmId);
    expect(anonCredits ?? []).toHaveLength(0);
    const { data: memberCredits } = await memberA.client.from("credits").select("id").eq("film_id", filmId);
    expect(memberCredits ?? []).toHaveLength(0);
    const { data: ownerCredits } = await filmmaker.client.from("credits").select("id").eq("film_id", filmId);
    expect(ownerCredits).toHaveLength(1);

    // Others cannot change or delete that credit.
    const { data: creditEdit } = await memberB.client
      .from("credits")
      .update({ person_name: "Changed" })
      .eq("id", credit!.id)
      .select("id");
    expect(creditEdit ?? []).toHaveLength(0);
    const { data: creditDelete } = await filmmakerB.client.from("credits").delete().eq("id", credit!.id).select("id");
    expect(creditDelete ?? []).toHaveLength(0);

    const { error: genreError } = await filmmaker.client.from("film_genres").insert({ film_id: filmId, genre_id: dramaId });
    expect(genreError).toBeNull();
  });

  it("submitting for review requires completeness and ownership", async () => {
    // Incomplete draft (no poster, no rights declarations) cannot be submitted.
    const { error: incomplete } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(incomplete).not.toBeNull();

    const posterPath = `${filmmaker.id}/${filmId}/poster.png`;
    const { error: updateError } = await filmmaker.client
      .from("films")
      .update({ poster_path: posterPath, is_original_work: true, has_artwork_permission: true })
      .eq("id", filmId);
    expect(updateError).toBeNull();

    // Policy: submission is blocked server-side until the filmmaker answers
    // the Human-Created Film Policy AI visual-use question.
    const { error: missingDisclosure } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(missingDisclosure).not.toBeNull();
    expect(missingDisclosure?.message ?? "").toMatch(/Human-Created Film Policy/i);

    // Disclosure metadata is database-managed: owners cannot write the version or timestamp directly.
    const { error: spoofVersion } = await filmmaker.client
      .from("films")
      .update({ ai_policy_version: "spoofed-version" })
      .eq("id", filmId);
    expect(spoofVersion).not.toBeNull();
    const { error: spoofTimestamp } = await filmmaker.client
      .from("films")
      .update({ ai_confirmed_at: new Date().toISOString() })
      .eq("id", filmId);
    expect(spoofTimestamp).not.toBeNull();

    // Choosing "minor supporting AI" records the disclosure, policy version and
    // timestamp, and must not prevent submission/approval/publication later.
    const { error: confirmError } = await filmmaker.client
      .from("films")
      .update({
        ai_visual_use: "minor_supporting",
        ai_visual_use_explanation: "AI-assisted cleanup on two background plates; all principal animation is hand-made.",
        creative_process_notes: "Practical lighting, 16mm film, hand-built sets.",
      })
      .eq("id", filmId);
    expect(confirmError).toBeNull();
    const { data: declared } = await admin
      .from("films")
      .select("ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, no_ai_visuals_confirmed, creative_process_notes")
      .eq("id", filmId)
      .single();
    expect(declared?.ai_visual_use).toBe("minor_supporting");
    expect(declared?.ai_visual_use_explanation).toContain("background plates");
    expect(declared?.ai_policy_version).toBe(policyVersion);
    expect(declared?.ai_confirmed_at).toBeTruthy();
    expect(declared?.no_ai_visuals_confirmed).toBe(false);
    expect(declared?.creative_process_notes).toContain("16mm");

    // Another filmmaker cannot submit someone else's draft.
    const { error: notOwner } = await filmmakerB.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(notOwner).not.toBeNull();

    // Owner must confirm guidelines.
    const { error: noGuidelines } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: false,
    });
    expect(noGuidelines).not.toBeNull();

    await authorizeFilmForTest(filmmaker.client, filmId);
    const { error: submitError } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(submitError).toBeNull();

    const { data: film } = await admin
      .from("films")
      .select("moderation_status, slug, submitted_at, ai_visual_use, ai_policy_version, no_ai_visuals_confirmed")
      .eq("id", filmId)
      .single();
    expect(film?.moderation_status).toBe("pending_review");
    expect(film?.slug).toBeTruthy();
    expect(film?.submitted_at).toBeTruthy();
    expect(film?.ai_visual_use).toBe("minor_supporting");
    expect(film?.ai_policy_version).toBe(policyVersion);

    // Once submitted, the owner cannot edit the film, its disclosure or its credits directly.
    const { data: directEdit } = await filmmaker.client.from("films").update({ title: "Edit after submit" }).eq("id", filmId).select("id");
    expect(directEdit ?? []).toHaveLength(0);
    const { data: declarationEdit } = await filmmaker.client
      .from("films")
      .update({ ai_visual_use: "none" })
      .eq("id", filmId)
      .select("id");
    expect(declarationEdit ?? []).toHaveLength(0);
    const { data: creditDelete } = await filmmaker.client.from("credits").delete().eq("film_id", filmId).select("id");
    expect(creditDelete ?? []).toHaveLength(0);
    // Pending submissions are not public.
    const { data: publicRows } = await anon.from("films").select("id").eq("id", filmId);
    expect(publicRows ?? []).toHaveLength(0);
  });

  it("only moderators can moderate; feedback is visible to the owner while private notes stay private", async () => {
    // Owner / other member cannot self-approve through the RPC.
    for (const client of [filmmaker.client, memberA.client, anon]) {
      const { error } = await client.rpc("moderate_film", {
        p_film_id: filmId,
        p_decision: "approved",
        p_private_notes: null,
        p_filmmaker_feedback: null,
        p_reason: null,
      });
      expect(error).not.toBeNull();
    }

    // Rejecting / requesting changes requires feedback.
    const { error: noFeedback } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "changes_requested",
      p_private_notes: "internal only note",
      p_filmmaker_feedback: "",
      p_reason: null,
    });
    expect(noFeedback).not.toBeNull();

    const { error: requestChanges } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "changes_requested",
      p_private_notes: "internal only note: verify chain of title",
      p_filmmaker_feedback: "Please tighten the synopsis and add a still.",
      p_reason: "Presentation needs work",
    });
    expect(requestChanges).toBeNull();

    // Private notes are never exposed to owners or other members.
    const { data: ownerReviews } = await filmmaker.client.from("moderation_reviews").select("*").eq("film_id", filmId);
    expect(ownerReviews ?? []).toHaveLength(0);
    const { data: memberReviews } = await memberA.client.from("moderation_reviews").select("*").eq("film_id", filmId);
    expect(memberReviews ?? []).toHaveLength(0);
    const { data: anonReviews } = await anon.from("moderation_reviews").select("*").eq("film_id", filmId);
    expect(anonReviews ?? []).toHaveLength(0);
    const { data: staffReviews } = await moderator.client.from("moderation_reviews").select("*").eq("film_id", filmId);
    expect(staffReviews).toHaveLength(1);
    expect(staffReviews?.[0]?.private_notes).toContain("internal only note");
    const { data: adminReviews } = await adminUser.client.from("moderation_reviews").select("id").eq("film_id", filmId);
    expect(adminReviews).toHaveLength(1);

    // Owner reads the feedback through the controlled view — without private notes.
    const { data: feedback } = await filmmaker.client.from("my_film_feedback").select("*").eq("film_id", filmId);
    expect(feedback).toHaveLength(1);
    expect(feedback?.[0]?.filmmaker_feedback).toContain("tighten the synopsis");
    expect(Object.keys(feedback?.[0] ?? {})).not.toContain("private_notes");
    // Other members see no feedback rows.
    const { data: otherFeedback } = await memberA.client.from("my_film_feedback").select("*").eq("film_id", filmId);
    expect(otherFeedback ?? []).toHaveLength(0);

    // A notification was recorded for the filmmaker, and only they can read it.
    const { data: notifications } = await filmmaker.client.from("notifications").select("type, read_at, link_path").eq("user_id", filmmaker.id);
    expect(notifications?.some((n) => n.type === "changes_requested")).toBe(true);
    const { data: otherNotifications } = await memberA.client.from("notifications").select("id").eq("user_id", filmmaker.id);
    expect(otherNotifications ?? []).toHaveLength(0);
  });

  it("owner can edit after changes requested, resubmit, and only staff can approve", async () => {
    const { error: editError } = await filmmaker.client
      .from("films")
      .update({ synopsis: "An updated synopsis addressing the moderator's presentation feedback in full." })
      .eq("id", filmId);
    expect(editError).toBeNull();

    const { error: resubmit } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(resubmit).toBeNull();

    // Non-staff cannot approve.
    const { error: selfApprove } = await filmmaker.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "approved",
      p_private_notes: null,
      p_filmmaker_feedback: null,
      p_reason: null,
    });
    expect(selfApprove).not.toBeNull();

    const { error: approve } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "approved",
      p_private_notes: "rights look good",
      p_filmmaker_feedback: "Approved — strong work.",
      p_reason: null,
    });
    expect(approve).toBeNull();

    const { data: film } = await admin.from("films").select("moderation_status, publication_status, approved_at").eq("id", filmId).single();
    expect(film).toMatchObject({ moderation_status: "approved", publication_status: "unpublished" });
    expect(film?.approved_at).toBeTruthy();

    // Approved-but-unpublished films are still private.
    const { data: anonRows } = await anon.from("published_films").select("id").eq("id", filmId);
    expect(anonRows ?? []).toHaveLength(0);
    const { data: otherRows } = await memberA.client.from("films").select("id").eq("id", filmId);
    expect(otherRows ?? []).toHaveLength(0);

    // Owner cannot directly edit, delete, or feature an approved film.
    const { data: ownerEdit } = await filmmaker.client.from("films").update({ title: "Unreviewed change" }).eq("id", filmId).select("id");
    expect(ownerEdit ?? []).toHaveLength(0);
    const { data: ownerDelete } = await filmmaker.client.from("films").delete().eq("id", filmId).select("id");
    expect(ownerDelete ?? []).toHaveLength(0);
    const { error: ownerFeature } = await filmmaker.client.rpc("set_film_featured", {
      p_film_id: filmId,
      p_featured: true,
      p_order: 1,
    });
    expect(ownerFeature).not.toBeNull();
  });

  it("approved films only change through revisions, and only one revision can be pending", async () => {
    const proposed = {
      title: "Test Film — Revised Cut",
      tagline: "A revised tagline",
      synopsis: "A revised synopsis for the approved film, still comfortably long enough for validation.",
      release_year: 2025,
      runtime_minutes: 14,
      primary_genre_id: dramaId,
      genre_ids: [dramaId, comedyId],
      country: "Testland",
      language: "English",
      production_company: "Test Collective",
      release_info: "",
      trailer_url: "",
      viewing_url: "https://example.com/watch",
      official_website_url: "",
      poster_path: `${filmmaker.id}/${filmId}/poster.png`,
      credits: [
        { person_name: "Test filmmaker", credit_type: "director", display_order: 0 },
        { person_name: "Second Director", credit_type: "director", display_order: 1 },
      ],
      media: [],
      is_original_work: true,
      has_artwork_permission: true,
      is_publicly_available: false,
      has_mature_content: false,
      has_graphic_violence: false,
      has_sensitive_subject: false,
      ai_visual_use: "minor_supporting",
      ai_visual_use_explanation: "Grade cleanup from AI-assisted tooling; all animated shots hand-crafted.",
      creative_process_notes: "Shot on 16mm with practical lighting; no generative imagery was created.",
    };

    // Another user cannot propose changes to someone else's film.
    const { error: intruderRevision } = await filmmakerB.client
      .from("film_revisions")
      .insert({ film_id: filmId, proposed_data: proposed, submitted_by: filmmakerB.id });
    expect(intruderRevision).not.toBeNull();

    // A revision without an AI visual-use disclosure can be saved as a pending
    // proposal, but it cannot be approved until the filmmaker discloses.
    const { ai_visual_use: _omitUse, ai_visual_use_explanation: _omitExplanation, ...unconfirmedProposed } = proposed;
    void _omitUse;
    void _omitExplanation;
    const { data: revision, error: revError } = await filmmaker.client
      .from("film_revisions")
      .insert({ film_id: filmId, proposed_data: unconfirmedProposed, submitted_by: filmmaker.id })
      .select("id, status, ai_visual_use, ai_policy_version, ai_confirmed_at")
      .single();
    expect(revError).toBeNull();
    expect(revision?.status).toBe("pending");
    expect(revision?.ai_visual_use).toBeNull();
    expect(revision?.ai_policy_version).toBeNull();
    expect(revision?.ai_confirmed_at).toBeNull();
    revisionId = revision!.id as string;

    // The public film stays exactly as approved while a revision is pending.
    const { data: beforeApproval } = await admin.from("films").select("title").eq("id", filmId).single();
    expect(beforeApproval?.title).toBe("Test Draft Film");

    // Moderators cannot approve a revision that lacks the current declaration.
    const { error: undeclaredReview } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revisionId,
      p_decision: "approved",
      p_feedback: null,
      p_private_notes: null,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(undeclaredReview).not.toBeNull();
    expect(undeclaredReview?.message ?? "").toMatch(/Human-Created Film Policy/i);
    const { data: stillUnchanged } = await admin.from("films").select("title").eq("id", filmId).single();
    expect(stillUnchanged?.title).toBe("Test Draft Film");

    // The owner updates the proposal with the declaration ticked; the trigger
    // records the canonical policy version and confirmation timestamp.
    const { error: updateRevision } = await filmmaker.client
      .from("film_revisions")
      .update({ proposed_data: proposed })
      .eq("id", revisionId)
      .eq("status", "pending");
    expect(updateRevision).toBeNull();
    const { data: declaredRevision } = await admin
      .from("film_revisions")
      .select("ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, no_ai_visuals_confirmed")
      .eq("id", revisionId)
      .single();
    expect(declaredRevision?.ai_visual_use).toBe("minor_supporting");
    expect(declaredRevision?.ai_visual_use_explanation).toContain("AI-assisted");
    expect(declaredRevision?.ai_policy_version).toBe(policyVersion);
    expect(declaredRevision?.ai_confirmed_at).toBeTruthy();
    expect(declaredRevision?.no_ai_visuals_confirmed).toBe(false);

    // A second pending revision is rejected by the unique index.
    const { error: duplicate } = await filmmaker.client
      .from("film_revisions")
      .insert({ film_id: filmId, proposed_data: proposed, submitted_by: filmmaker.id });
    expect(duplicate).not.toBeNull();

    // Owners cannot approve their own revision.
    const { error: selfReview } = await filmmaker.client.rpc("review_film_revision", {
      p_revision_id: revisionId,
      p_decision: "approved",
      p_feedback: null,
      p_private_notes: null,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(selfReview).not.toBeNull();

    const { error: reviewError } = await moderator.client.rpc("review_film_revision", {
      p_revision_id: revisionId,
      p_decision: "approved",
      p_feedback: "Revision looks good.",
      p_private_notes: "checked credits",
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(reviewError).toBeNull();

    const { data: applied } = await admin
      .from("films")
      .select("title, runtime_minutes, viewing_url, production_company, creative_process_notes, ai_visual_use, ai_policy_version")
      .eq("id", filmId)
      .single();
    expect(applied).toMatchObject({
      title: "Test Film — Revised Cut",
      runtime_minutes: 14,
      viewing_url: "https://example.com/watch",
      production_company: "Test Collective",
      creative_process_notes: "Shot on 16mm with practical lighting; no generative imagery was created.",
      ai_visual_use: "minor_supporting",
      ai_policy_version: policyVersion,
    });
    const { data: credits } = await admin.from("credits").select("person_name").eq("film_id", filmId).eq("credit_type", "director");
    expect(credits).toHaveLength(2);
    const { data: genres } = await admin.from("film_genres").select("genre_id").eq("film_id", filmId);
    expect(genres).toHaveLength(2);
  });

  it("publishing requires staff, approved status and public copies; featured placement is admin-only", async () => {
    // Non-staff cannot publish.
    for (const client of [filmmaker.client, memberA.client]) {
      const { error } = await client.rpc("set_film_publication", {
        p_film_id: filmId,
        p_publish: true,
        p_poster_public_path: `${filmId}/poster.png`,
        p_media_public: {},
      });
      expect(error).not.toBeNull();
    }

    // Publishing without a public poster copy is refused.
    const { error: noPoster } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(noPoster).not.toBeNull();

    const { error: publishError } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.png`,
      p_media_public: {},
    });
    expect(publishError).toBeNull();

    // Now the film is visible to anonymous visitors and other members.
    const { data: publicFilm } = await anon.from("published_films").select("id, title, filmmaker_username").eq("id", filmId).single();
    expect(publicFilm?.title).toBe("Test Film — Revised Cut");
    expect(publicFilm?.filmmaker_username).toBe(filmmaker.username);
    const { data: memberView } = await memberA.client.from("films").select("id").eq("id", filmId);
    expect(memberView).toHaveLength(1);
    const { data: anonCredits } = await anon.from("credits").select("person_name").eq("film_id", filmId);
    expect(anonCredits).toHaveLength(2);

    // Moderators cannot feature films; administrators can.
    const { error: moderatorFeature } = await moderator.client.rpc("set_film_featured", {
      p_film_id: filmId,
      p_featured: true,
      p_order: 1,
    });
    expect(moderatorFeature).not.toBeNull();

    const { error: featureError } = await adminUser.client.rpc("set_film_featured", {
      p_film_id: filmId,
      p_featured: true,
      p_order: 2,
    });
    expect(featureError).toBeNull();
    const { data: featured } = await anon.from("published_films").select("is_featured, featured_order").eq("id", filmId).single();
    expect(featured).toMatchObject({ is_featured: true, featured_order: 2 });

    // Unpublishing hides the film and clears featured placement in one step.
    const { error: unpublishError } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: false,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(unpublishError).toBeNull();
    const { data: hidden } = await anon.from("published_films").select("id").eq("id", filmId);
    expect(hidden ?? []).toHaveLength(0);
    const { data: record } = await admin.from("films").select("publication_status, is_featured, featured_order, poster_public_path").eq("id", filmId).single();
    expect(record).toMatchObject({ publication_status: "unpublished", is_featured: false, featured_order: null, poster_public_path: null });

    // Featuring an unpublished film is refused.
    const { error: featureHidden } = await adminUser.client.rpc("set_film_featured", {
      p_film_id: filmId,
      p_featured: true,
      p_order: 1,
    });
    expect(featureHidden).not.toBeNull();

    // Re-publish for the remaining community tests.
    const { error: republish } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.png`,
      p_media_public: {},
    });
    expect(republish).toBeNull();
  });

  it("users cannot escalate their own role; only administrators can change roles", async () => {
    // Direct column update is blocked by column privileges.
    const { error: directRole } = await memberA.client.from("profiles").update({ role: "admin" }).eq("id", memberA.id);
    expect(directRole).not.toBeNull();

    // Regular profile updates still work and cannot touch timestamps or ids.
    const { error: allowed } = await memberA.client
      .from("profiles")
      .update({ display_name: "Member A Updated", bio: "A short bio for testing." })
      .eq("id", memberA.id);
    expect(allowed).toBeNull();
    const { data: updated } = await admin.from("profiles").select("display_name, bio, role").eq("id", memberA.id).single();
    expect(updated).toMatchObject({ display_name: "Member A Updated", bio: "A short bio for testing.", role: "member" });

    // Members and moderators cannot call the admin RPC.
    for (const client of [memberA.client, moderator.client, anon]) {
      const { error } = await client.rpc("admin_set_user_role", { p_user_id: memberA.id, p_role: "admin" });
      expect(error).not.toBeNull();
    }
    const { data: stillMember } = await admin.from("profiles").select("role").eq("id", memberA.id).single();
    expect(stillMember?.role).toBe("member");

    // An administrator cannot change their own role.
    const { error: selfChange } = await adminUser.client.rpc("admin_set_user_role", { p_user_id: adminUser.id, p_role: "member" });
    expect(selfChange).not.toBeNull();

    // An administrator can promote another user (and the change is audited + notified).
    const { error: promote } = await adminUser.client.rpc("admin_set_user_role", { p_user_id: activator.id, p_role: "moderator" });
    expect(promote).toBeNull();
    const { data: promoted } = await admin.from("profiles").select("role").eq("id", activator.id).single();
    expect(promoted?.role).toBe("moderator");
    const { data: auditRows } = await admin
      .from("moderation_audit_logs")
      .select("action, previous_status, new_status")
      .eq("action", "role_changed")
      .contains("metadata", { target_user_id: activator.id });
    expect(auditRows?.length).toBe(1);
    expect(auditRows?.[0]).toMatchObject({ previous_status: "member", new_status: "moderator" });

    // Demote back to member for the activation test.
    const { error: demote } = await adminUser.client.rpc("admin_set_user_role", { p_user_id: activator.id, p_role: "member" });
    expect(demote).toBeNull();
  });

  it("audit logs are immutable and hidden from ordinary users", async () => {
    const { data: adminLogs } = await admin.from("moderation_audit_logs").select("id").limit(1);
    const logId = adminLogs?.[0]?.id as string;
    expect(logId).toBeTruthy();

    for (const client of [memberA.client, filmmaker.client, anon]) {
      const { data } = await client.from("moderation_audit_logs").select("id");
      expect(data ?? []).toHaveLength(0);
    }
    const { data: staffVisible } = await moderator.client.from("moderation_audit_logs").select("id").limit(5);
    expect((staffVisible ?? []).length).toBeGreaterThan(0);

    // Even staff (and service role) cannot rewrite or delete audit records.
    for (const client of [moderator.client, adminUser.client, admin]) {
      const { error: updateError } = await client.from("moderation_audit_logs").update({ reason: "rewritten" }).eq("id", logId);
      expect(updateError).not.toBeNull();
      const { error: deleteError } = await client.from("moderation_audit_logs").delete().eq("id", logId);
      expect(deleteError).not.toBeNull();
    }
    const { data: intact } = await admin.from("moderation_audit_logs").select("id, reason").eq("id", logId).single();
    expect(intact?.reason).not.toBe("rewritten");
  });

  it("ratings are private to the rater, unique per film, and only allowed on published films", async () => {
    // Member B does not own member A's ratings.
    const { error: rate } = await memberA.client.from("ratings").insert({ film_id: filmId, user_id: memberA.id, score: 4 });
    expect(rate).toBeNull();

    const { error: duplicate } = await memberA.client.from("ratings").insert({ film_id: filmId, user_id: memberA.id, score: 5 });
    expect(duplicate).not.toBeNull();

    const { error: spoof } = await memberB.client.from("ratings").insert({ film_id: filmId, user_id: memberA.id, score: 3 });
    expect(spoof).not.toBeNull();

    const { data: otherView } = await memberB.client.from("ratings").select("*").eq("film_id", filmId);
    expect(otherView ?? []).toHaveLength(0);
    const { data: anonView } = await anon.from("ratings").select("*").eq("film_id", filmId);
    expect(anonView ?? []).toHaveLength(0);

    const { data: ownUpdate } = await memberA.client.from("ratings").update({ score: 5 }).eq("film_id", filmId).eq("user_id", memberA.id).select("score");
    expect(ownUpdate?.[0]?.score).toBe(5);
    const { data: otherUpdate } = await memberB.client.from("ratings").update({ score: 1 }).eq("film_id", filmId).select("score");
    expect(otherUpdate ?? []).toHaveLength(0);

    // Old rating check constraint still limits scores to 1–5.
    const { error: badScore } = await memberA.client.from("ratings").update({ score: 99 }).eq("film_id", filmId).eq("user_id", memberA.id);
    expect(badScore).not.toBeNull();

    // Ratings on unpublished films are refused (unpublish, try, republish).
    await moderator.client.rpc("set_film_publication", { p_film_id: filmId, p_publish: false, p_poster_public_path: null, p_media_public: {} });
    const { error: unpublishedRating } = await memberB.client.from("ratings").insert({ film_id: filmId, user_id: memberB.id, score: 4 });
    expect(unpublishedRating).not.toBeNull();
    await moderator.client.rpc("set_film_publication", { p_film_id: filmId, p_publish: true, p_poster_public_path: `${filmId}/poster.png`, p_media_public: {} });
  });

  it("reports are private, validated, rate-limited and never auto-remove content", async () => {
    // Reporter must be the authenticated user.
    const { error: spoofReporter } = await memberA.client.from("reports").insert({
      target_type: "film",
      target_id: filmId,
      reporter_id: memberB.id,
      reason: "copyright",
      details: "Spoofed reporter",
    });
    expect(spoofReporter).not.toBeNull();

    // Invalid reason values are rejected by the database constraint.
    const { error: badReason } = await memberA.client.from("reports").insert({
      target_type: "film",
      target_id: filmId,
      reporter_id: memberA.id,
      reason: "not-a-reason",
      details: "Invalid reason",
    });
    expect(badReason).not.toBeNull();

    const { data: report, error: reportError } = await memberA.client
      .from("reports")
      .insert({ target_type: "film", target_id: filmId, reporter_id: memberA.id, reason: "copyright", details: "Testing the report flow." })
      .select("id, status")
      .single();
    expect(reportError).toBeNull();
    expect(report?.status).toBe("open");

    // Duplicate open report for the same target is refused.
    const { error: duplicate } = await memberA.client.from("reports").insert({
      target_type: "film",
      target_id: filmId,
      reporter_id: memberA.id,
      reason: "misleading",
      details: "Second open report",
    });
    expect(duplicate).not.toBeNull();

    // Reports are private to the reporter and staff.
    const { data: otherReports } = await memberB.client.from("reports").select("id");
    expect(otherReports ?? []).toHaveLength(0);
    const { data: anonReports } = await anon.from("reports").select("id");
    expect(anonReports ?? []).toHaveLength(0);
    const { data: staffReports } = await moderator.client.from("reports").select("id").eq("id", report!.id);
    expect(staffReports).toHaveLength(1);

    // Reporters cannot change report status themselves.
    const { data: selfUpdate } = await memberA.client.from("reports").update({ status: "dismissed" }).eq("id", report!.id).select("status");
    expect(selfUpdate ?? []).toHaveLength(0);

    // Members cannot run the moderation RPC.
    const { error: memberModerate } = await memberA.client.rpc("moderate_report", {
      p_report_id: report!.id,
      p_status: "resolved",
      p_notes: "self resolved",
    });
    expect(memberModerate).not.toBeNull();

    // Resolving requires a note.
    const { error: noNote } = await moderator.client.rpc("moderate_report", {
      p_report_id: report!.id,
      p_status: "resolved",
      p_notes: "",
    });
    expect(noNote).not.toBeNull();

    const { error: resolve } = await moderator.client.rpc("moderate_report", {
      p_report_id: report!.id,
      p_status: "resolved",
      p_notes: "Reviewed with the filmmaker; no action needed.",
    });
    expect(resolve).toBeNull();
    const { data: resolved } = await moderator.client.from("reports").select("status, handled_by, resolution_notes").eq("id", report!.id).single();
    expect(resolved).toMatchObject({ status: "resolved", handled_by: moderator.id });

    // The reported film remains published — reports never auto-remove content.
    const { data: publicFilm } = await anon.from("published_films").select("id").eq("id", filmId);
    expect(publicFilm).toHaveLength(1);

    // Reporter receives an in-app notification about the update.
    const { data: reporterNotifications } = await memberA.client.from("notifications").select("type").eq("user_id", memberA.id).eq("type", "report_updated");
    expect(reporterNotifications?.length).toBeGreaterThanOrEqual(1);

    // Published films can be reported for suspected AI-generated visuals.
    const { data: aiReport, error: aiReportError } = await memberB.client
      .from("reports")
      .insert({
        target_type: "film",
        target_id: filmId,
        reporter_id: memberB.id,
        reason: "ai_generated_visuals",
        details: "The poster looks generated; please ask the filmmaker for their process notes.",
      })
      .select("id, reason, status")
      .single();
    expect(aiReportError).toBeNull();
    expect(aiReport).toMatchObject({ reason: "ai_generated_visuals", status: "open" });

    const { data: aiReportForModerator } = await moderator.client.from("reports").select("id, reason").eq("id", aiReport!.id);
    expect(aiReportForModerator).toHaveLength(1);
    expect(aiReportForModerator?.[0]?.reason).toBe("ai_generated_visuals");
    const { data: aiReportForOther } = await memberA.client.from("reports").select("id").eq("id", aiReport!.id);
    expect(aiReportForOther ?? []).toHaveLength(0);

    // Human moderation resolves the report; the film is not removed automatically.
    const { error: dismissAiReport } = await moderator.client.rpc("moderate_report", {
      p_report_id: aiReport!.id,
      p_status: "dismissed",
      p_notes: "Human review completed: filmmaker provided process notes; no action needed.",
    });
    expect(dismissAiReport).toBeNull();
    const { data: stillPublished } = await anon.from("published_films").select("id").eq("id", filmId);
    expect(stillPublished).toHaveLength(1);
  });

  it("Human-Created Film Policy: substantial disclosure can be submitted, then moderator rejection category, audit trail and ineligibility for publication", async () => {
    // A filmmaker creates and submits a film while disclosing substantial AI visual content.
    const { data: policyFilm, error: createError } = await filmmakerB.client
      .from("films")
      .insert({
        owner_id: filmmakerB.id,
        title: "AI Policy Test Film",
        synopsis: "A film submitted to verify the Human-Created Film Policy moderation category end to end.",
        release_year: 2026,
        runtime_minutes: 9,
        country: "Testland",
        language: "English",
        primary_genre_id: dramaId,
        poster_path: `${filmmakerB.id}/ai-policy/poster.png`,
        is_original_work: true,
        has_artwork_permission: true,
        ai_visual_use: "substantial",
        ai_visual_use_explanation: "Two sequences were built with generative image tools at the filmmaker's direction.",
        creative_process_notes: "Live-action footage combined with generated background plates in two scenes.",
      })
      .select("id, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at")
      .single();
    expect(createError).toBeNull();
    expect(policyFilm?.ai_visual_use).toBe("substantial");
    expect(policyFilm?.ai_visual_use_explanation).toContain("Two sequences");
    expect(policyFilm?.ai_policy_version).toBe(policyVersion);
    expect(policyFilm?.ai_confirmed_at).toBeTruthy();
    const policyFilmId = policyFilm!.id as string;

    const { error: genreError } = await filmmakerB.client.from("film_genres").insert({ film_id: policyFilmId, genre_id: dramaId });
    expect(genreError).toBeNull();
    const { error: creditError } = await filmmakerB.client
      .from("credits")
      .insert({ film_id: policyFilmId, person_name: "Filmmaker B", credit_type: "director", display_order: 0 });
    expect(creditError).toBeNull();
    await authorizeFilmForTest(filmmakerB.client, policyFilmId);
    const { error: submitError } = await filmmakerB.client.rpc("submit_film_for_review", {
      p_film_id: policyFilmId,
      p_guidelines_confirmed: true,
    });
    expect(submitError).toBeNull();

    // A violation category cannot be attached to an approval.
    const { error: badCategory } = await moderator.client.rpc("moderate_film", {
      p_film_id: policyFilmId,
      p_decision: "approved",
      p_violation_category: "ai_generated_visuals",
    });
    expect(badCategory).not.toBeNull();

    // Invalid category values are rejected by the RPC and the database constraint.
    const { error: invalidCategory } = await moderator.client.rpc("moderate_film", {
      p_film_id: policyFilmId,
      p_decision: "rejected",
      p_filmmaker_feedback: "Testing an invalid category value.",
      p_violation_category: "not_a_real_category",
    });
    expect(invalidCategory).not.toBeNull();

    // Rejection for AI-generated visuals requires feedback and records the category.
    const { error: noFeedback } = await moderator.client.rpc("moderate_film", {
      p_film_id: policyFilmId,
      p_decision: "rejected",
      p_filmmaker_feedback: "",
      p_violation_category: "ai_generated_visuals",
    });
    expect(noFeedback).not.toBeNull();

    const { error: rejectError } = await moderator.client.rpc("moderate_film", {
      p_film_id: policyFilmId,
      p_decision: "rejected",
      p_private_notes: "Background plate appears generated; filmmaker's notes did not account for it.",
      p_filmmaker_feedback: "Rejected under the Human-Created Film Policy: the disclosed generative visuals form a substantial part of the film. Please contact the moderation team with evidence if you believe this is in error.",
      p_reason: "Primarily/substantially AI-generated visual content",
      p_violation_category: "ai_generated_visuals",
    });
    expect(rejectError).toBeNull();

    const { data: rejectedFilm } = await admin
      .from("films")
      .select("moderation_status, publication_status, approved_at")
      .eq("id", policyFilmId)
      .single();
    expect(rejectedFilm).toMatchObject({ moderation_status: "rejected", publication_status: "unpublished", approved_at: null });

    const { data: reviewRow } = await admin
      .from("moderation_reviews")
      .select("decision, violation_category, filmmaker_feedback, private_notes")
      .eq("film_id", policyFilmId)
      .single();
    expect(reviewRow?.decision).toBe("rejected");
    expect(reviewRow?.violation_category).toBe("ai_generated_visuals");
    expect(reviewRow?.private_notes).toContain("Background plate");

    const { data: auditRow } = await admin
      .from("moderation_audit_logs")
      .select("action, previous_status, new_status, metadata")
      .eq("film_id", policyFilmId)
      .eq("action", "rejected")
      .single();
    expect(auditRow?.metadata).toMatchObject({
      violation_category: "ai_generated_visuals",
      ai_visual_use: "substantial",
      ai_policy_version: policyVersion,
    });

    // The filmmaker is notified with the policy reason and sees the category in feedback (not private notes).
    const { data: notification } = await filmmakerB.client
      .from("notifications")
      .select("type, title, body, metadata")
      .eq("user_id", filmmakerB.id)
      .eq("type", "submission_rejected")
      .order("created_at", { ascending: false })
      .limit(1)
      .single();
    expect(notification?.body).toMatch(/Human-Created Film Policy/);
    expect(notification?.metadata).toMatchObject({ violation_category: "ai_generated_visuals" });

    const { data: ownerFeedback } = await filmmakerB.client
      .from("my_film_feedback")
      .select("decision, violation_category, filmmaker_feedback")
      .eq("film_id", policyFilmId)
      .single();
    expect(ownerFeedback).toMatchObject({ decision: "rejected", violation_category: "ai_generated_visuals" });
    expect(Object.keys(ownerFeedback ?? {})).not.toContain("private_notes");
    const { data: ownerReviews } = await filmmakerB.client.from("moderation_reviews").select("id").eq("film_id", policyFilmId);
    expect(ownerReviews ?? []).toHaveLength(0);

    // A rejected film cannot be published and never appears publicly.
    const { error: publishRejected } = await moderator.client.rpc("set_film_publication", {
      p_film_id: policyFilmId,
      p_publish: true,
      p_poster_public_path: `${policyFilmId}/poster.png`,
      p_media_public: {},
    });
    expect(publishRejected).not.toBeNull();
    const { data: publicRows } = await anon.from("published_films").select("id").eq("id", policyFilmId);
    expect(publicRows ?? []).toHaveLength(0);

    // Rejected/unpublished films cannot be reported by the public.
    const { error: reportRejected } = await memberA.client.from("reports").insert({
      target_type: "film",
      target_id: policyFilmId,
      reporter_id: memberA.id,
      reason: "ai_generated_visuals",
      details: "Trying to report a film that is not published should be refused.",
    });
    expect(reportRejected).not.toBeNull();
  });

  it("favorites are private and limited to the owner and published films", async () => {
    const { error: favorite } = await memberA.client.from("user_favorites").insert({ user_id: memberA.id, film_id: filmId });
    expect(favorite).toBeNull();
    const { error: duplicate } = await memberA.client.from("user_favorites").insert({ user_id: memberA.id, film_id: filmId });
    expect(duplicate).not.toBeNull();
    const { error: spoof } = await memberB.client.from("user_favorites").insert({ user_id: memberA.id, film_id: filmId });
    expect(spoof).not.toBeNull();

    const { data: otherView } = await memberB.client.from("user_favorites").select("*");
    expect(otherView ?? []).toHaveLength(0);
    const { data: anonView } = await anon.from("user_favorites").select("*");
    expect(anonView ?? []).toHaveLength(0);
    const { data: ownView } = await memberA.client.from("user_favorites").select("film_id").eq("user_id", memberA.id);
    expect(ownView).toHaveLength(1);

    // Unpublished films cannot be favorited.
    await moderator.client.rpc("set_film_publication", { p_film_id: filmId, p_publish: false, p_poster_public_path: null, p_media_public: {} });
    const { error: unpublishedFavorite } = await memberB.client.from("user_favorites").insert({ user_id: memberB.id, film_id: filmId });
    expect(unpublishedFavorite).not.toBeNull();
    await moderator.client.rpc("set_film_publication", { p_film_id: filmId, p_publish: true, p_poster_public_path: `${filmId}/poster.png`, p_media_public: {} });

    const { error: removeFavorite } = await memberA.client.from("user_favorites").delete().eq("user_id", memberA.id).eq("film_id", filmId);
    expect(removeFavorite).toBeNull();
  });

  it("self-service filmmaker activation promotes members but never grants staff roles", async () => {
    // Cannot create a filmmaker profile for somebody else.
    const { error: spoof } = await activator.client.from("filmmaker_profiles").insert({
      user_id: memberB.id,
      professional_name: "Not mine",
      biography: "Trying to create a filmmaker profile for another account should be blocked.",
    });
    expect(spoof).not.toBeNull();

    const { error: activate } = await activator.client.from("filmmaker_profiles").insert({
      user_id: activator.id,
      professional_name: "Activator Studio",
      biography: "Independent short films made on a tiny budget and a lot of patience.",
    });
    expect(activate).toBeNull();
    const { data: promoted } = await admin.from("profiles").select("role").eq("id", activator.id).single();
    expect(promoted?.role).toBe("filmmaker");

    // Others cannot edit this filmmaker profile.
    const { data: otherEdit } = await memberB.client.from("filmmaker_profiles").update({ professional_name: "Hijacked" }).eq("user_id", activator.id).select("user_id");
    expect(otherEdit ?? []).toHaveLength(0);

    // The public directory only exposes active filmmakers.
    const { data: directory } = await anon.from("filmmaker_directory").select("username").eq("user_id", activator.id);
    expect(directory).toHaveLength(1);

    // Deactivating demotes back to member and hides the profile from the directory.
    const { error: deactivate } = await activator.client.from("filmmaker_profiles").delete().eq("user_id", activator.id);
    expect(deactivate).toBeNull();
    const { data: demoted } = await admin.from("profiles").select("role").eq("id", activator.id).single();
    expect(demoted?.role).toBe("member");
    const { data: hiddenDirectory } = await anon.from("filmmaker_directory").select("username").eq("user_id", activator.id);
    expect(hiddenDirectory ?? []).toHaveLength(0);
  });

  it("storage: owners are isolated to their own folders and unapproved media stays private", async () => {
    const ownerPath = `${filmmaker.id}/${filmId}/poster.png`;
    const file = () => new File([new Uint8Array(TINY_PNG)], "poster.png", { type: "image/png" });

    const { error: ownerUpload } = await filmmaker.client.storage.from("submission-media").upload(ownerPath, file(), { contentType: "image/png", upsert: true });
    expect(ownerUpload).toBeNull();

    // Another user cannot upload into the owner's folder.
    const { error: intruderUpload } = await memberB.client.storage
      .from("submission-media")
      .upload(`${filmmaker.id}/${filmId}/intruder.png`, file(), { contentType: "image/png" });
    expect(intruderUpload).not.toBeNull();

    // Another user cannot read or sign the owner's private object.
    const { data: intruderDownload, error: downloadError } = await memberB.client.storage.from("submission-media").download(ownerPath);
    expect(downloadError).not.toBeNull();
    expect(intruderDownload).toBeNull();
    const { data: intruderSigned, error: signError } = await memberB.client.storage.from("submission-media").createSignedUrl(ownerPath, 60);
    expect(signError).not.toBeNull();
    expect(intruderSigned?.signedUrl ?? null).toBeNull();

    // Anonymous visitors cannot read private submission media.
    const { data: anonDownload, error: anonError } = await anon.storage.from("submission-media").download(ownerPath);
    expect(anonError).not.toBeNull();
    expect(anonDownload).toBeNull();

    // Moderators can sign private objects for review.
    const { data: staffSigned, error: staffError } = await moderator.client.storage.from("submission-media").createSignedUrl(ownerPath, 60);
    expect(staffError).toBeNull();
    expect(staffSigned?.signedUrl).toContain("/storage/v1/object/sign/submission-media/");

    // Only staff can write approved public copies.
    const { error: memberPublicUpload } = await memberA.client.storage
      .from("film-posters")
      .upload(`${filmId}/intruder.png`, file(), { contentType: "image/png" });
    expect(memberPublicUpload).not.toBeNull();

    const { error: staffPublicUpload } = await moderator.client.storage
      .from("film-posters")
      .upload(`${filmId}/poster.png`, file(), { contentType: "image/png", upsert: true });
    expect(staffPublicUpload).toBeNull();
    const { data: publicFile } = await anon.storage.from("film-posters").download(`${filmId}/poster.png`);
    expect(publicFile).not.toBeNull();

    // Avatars: owner-only writes inside the user's own folder.
    const avatarPath = `${memberA.id}/avatar.png`;
    const { error: avatarUpload } = await memberA.client.storage.from("avatars").upload(avatarPath, file(), { contentType: "image/png" });
    expect(avatarUpload).toBeNull();
    const { error: avatarIntruder } = await memberB.client.storage
      .from("avatars")
      .upload(`${memberA.id}/avatar-intruder.png`, file(), { contentType: "image/png" });
    expect(avatarIntruder).not.toBeNull();

    // SVG uploads are rejected by the bucket MIME allow-list.
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], "evil.svg", { type: "image/svg+xml" });
    const { error: svgUpload } = await memberA.client.storage.from("avatars").upload(`${memberA.id}/evil.svg`, svg, { contentType: "image/svg+xml" });
    expect(svgUpload).not.toBeNull();
  });
});
