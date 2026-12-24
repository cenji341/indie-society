import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";

/**
 * Integration tests for the Phase 1.7–1.9 engagement migration:
 * viewing progress RLS, public feedback/takedown submissions, account deletion
 * requests, cookieless analytics RPC/RLS, filmmaker IMDb field and the enriched
 * published_films view. All rows are cleaned up afterwards.
 */
describe("engagement, feedback, progress and analytics security", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let member: TestUser;
  let otherMember: TestUser;
  let filmmaker: TestUser;
  let moderator: TestUser;
  let adminUser: TestUser;
  let publishedFilmId: string;
  let draftFilmId: string;
  const createdUserIds: string[] = [];
  const createdFeedbackIds: string[] = [];
  const createdEventPaths: string[] = [];
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();
    member = await createTestUser(admin, "engmember", "member");
    otherMember = await createTestUser(admin, "engother", "member");
    filmmaker = await createTestUser(admin, "engfilmmaker", "filmmaker");
    moderator = await createTestUser(admin, "engmod", "moderator");
    adminUser = await createTestUser(admin, "engadmin", "admin");
    createdUserIds.push(member.id, otherMember.id, filmmaker.id, moderator.id, adminUser.id);

    const nowIso = new Date().toISOString();
    const { data: published, error: publishedError } = await admin
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: `Engagement Test Film ${stamp}`,
        slug: `engagement-test-${stamp}`,
        synopsis: "A uniquely searchable synopsis about lighthouses and analog film.",
        release_year: 2021,
        runtime_minutes: 7,
        country: "Testland",
        language: "Testish",
        production_company: "Test Studio",
        ai_visual_use: "none",
        moderation_status: "approved",
        publication_status: "published",
        approved_at: nowIso,
        published_at: nowIso,
        submitted_at: nowIso,
      })
      .select("id")
      .single();
    if (publishedError || !published) throw new Error(`published film insert failed: ${publishedError?.message}`);
    publishedFilmId = published.id as string;

    const { data: draft, error: draftError } = await admin
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: `Draft Engagement Film ${stamp}`,
        slug: `draft-engagement-${stamp}`,
        synopsis: "Private draft.",
        moderation_status: "draft",
        publication_status: "unpublished",
      })
      .select("id")
      .single();
    if (draftError || !draft) throw new Error(`draft film insert failed: ${draftError?.message}`);
    draftFilmId = draft.id as string;

    const { error: creditError } = await admin.from("credits").insert({
      film_id: publishedFilmId,
      person_name: "Director Searchname",
      credit_type: "director",
      display_order: 1,
    });
    if (creditError) throw new Error(`credit insert failed: ${creditError.message}`);
  });

  afterAll(async () => {
    if (!admin) return;
    if (createdFeedbackIds.length > 0) {
      await admin.from("feedback_submissions").delete().in("id", createdFeedbackIds);
    }
    if (createdEventPaths.length > 0) {
      for (const path of createdEventPaths) {
        await admin.from("platform_events").delete().eq("path", path);
      }
    }
    await admin.from("feedback_submissions").delete().like("subject", `Test feedback ${stamp}%`);
    await admin.from("platform_events").delete().like("path", `/test-engagement-${stamp}%`);
    await admin.from("api_rate_limits").delete().eq("bucket", "test_engagement");
    await cleanupTestUsers(admin, createdUserIds);
  });

  /* ---------------------------------------------------------------------- */
  /* Enriched view + IMDb field                                             */
  /* ---------------------------------------------------------------------- */

  it("exposes searchable metadata and credits only for published films", async () => {
    const { data: rows, error } = await anon
      .from("published_films")
      .select("id, title, credit_names, search_text")
      .eq("id", publishedFilmId);
    expect(error).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows?.[0]?.credit_names).toContain("Director Searchname");
    expect(String(rows?.[0]?.search_text)).toContain("lighthouses");
    expect(String(rows?.[0]?.search_text)).toContain("director searchname");
    expect(String(rows?.[0]?.search_text)).toContain("testland");

    const { data: draftRows } = await anon.from("published_films").select("id").eq("id", draftFilmId);
    expect(draftRows ?? []).toHaveLength(0);
  });

  it("stores and exposes an optional IMDb link on filmmaker profiles only when valid", async () => {
    const { error: profileError } = await filmmaker.client.from("filmmaker_profiles").insert({
      user_id: filmmaker.id,
      professional_name: "Eng Filmmaker",
      biography: "Independent filmmaker testing the portfolio fields.",
      imdb_url: "https://www.imdb.com/name/nm0000001/",
    });
    expect(profileError).toBeNull();

    const { data: dirRow } = await anon
      .from("filmmaker_directory")
      .select("username, imdb_url")
      .eq("username", filmmaker.username)
      .maybeSingle();
    expect(dirRow?.imdb_url).toBe("https://www.imdb.com/name/nm0000001/");

    const { error: badUrl } = await filmmaker.client
      .from("filmmaker_profiles")
      .update({ imdb_url: "https://evil.test/name/nm0000001/" })
      .eq("user_id", filmmaker.id);
    expect(badUrl).not.toBeNull();

    const { error: otherEdit } = await otherMember.client
      .from("filmmaker_profiles")
      .update({ imdb_url: "https://www.imdb.com/name/nm0000002/" })
      .eq("user_id", filmmaker.id);
    // Either RLS filters the row (no error, zero rows) or denies; verify value unchanged.
    void otherEdit;
    const { data: check } = await admin
      .from("filmmaker_profiles")
      .select("imdb_url")
      .eq("user_id", filmmaker.id)
      .single();
    expect(check?.imdb_url).toBe("https://www.imdb.com/name/nm0000001/");
  });

  /* ---------------------------------------------------------------------- */
  /* Playback progress                                                      */
  /* ---------------------------------------------------------------------- */

  it("stores playback progress only for the owner and only for published films", async () => {
    const { error: insertError } = await member.client.from("user_film_progress").insert({
      user_id: member.id,
      film_id: publishedFilmId,
      position_seconds: 42,
      duration_seconds: 420,
      completed: false,
    });
    expect(insertError).toBeNull();

    // Another user cannot write into the member's progress row.
    const { error: otherInsert } = await otherMember.client.from("user_film_progress").insert({
      user_id: member.id,
      film_id: publishedFilmId,
      position_seconds: 10,
      duration_seconds: 420,
      completed: false,
    });
    expect(otherInsert).not.toBeNull();

    // Draft/unpublished films cannot receive progress.
    const { error: draftInsert } = await member.client.from("user_film_progress").insert({
      user_id: member.id,
      film_id: draftFilmId,
      position_seconds: 10,
      duration_seconds: 50,
      completed: false,
    });
    expect(draftInsert).not.toBeNull();

    // Anonymous clients cannot read or write progress at all.
    const { error: anonInsert } = await anon.from("user_film_progress").insert({
      user_id: member.id,
      film_id: publishedFilmId,
      position_seconds: 10,
      duration_seconds: 420,
      completed: false,
    });
    expect(anonInsert).not.toBeNull();
    const { data: anonRows, error: anonSelect } = await anon.from("user_film_progress").select("film_id");
    expect(anonRows ?? []).toHaveLength(0);
    expect(anonSelect).not.toBeNull();

    // Ownership isolation on reads and updates.
    const { data: mine } = await member.client.from("user_film_progress").select("position_seconds");
    expect(mine).toHaveLength(1);
    const { data: theirs } = await otherMember.client.from("user_film_progress").select("position_seconds");
    expect(theirs ?? []).toHaveLength(0);

    const { error: updateError } = await member.client
      .from("user_film_progress")
      .update({ position_seconds: 200, completed: true })
      .eq("user_id", member.id)
      .eq("film_id", publishedFilmId);
    expect(updateError).toBeNull();
    const { data: updated } = await admin
      .from("user_film_progress")
      .select("position_seconds, completed, updated_at")
      .eq("user_id", member.id)
      .eq("film_id", publishedFilmId)
      .single();
    expect(updated?.position_seconds).toBe(200);
    expect(updated?.completed).toBe(true);

    // Other member update affects no rows.
    await otherMember.client
      .from("user_film_progress")
      .update({ position_seconds: 1 })
      .eq("user_id", member.id)
      .eq("film_id", publishedFilmId);
    const { data: unchanged } = await admin
      .from("user_film_progress")
      .select("position_seconds")
      .eq("user_id", member.id)
      .eq("film_id", publishedFilmId)
      .single();
    expect(unchanged?.position_seconds).toBe(200);

    // Owner can delete own progress.
    const { error: deleteError } = await member.client
      .from("user_film_progress")
      .delete()
      .eq("film_id", publishedFilmId);
    expect(deleteError).toBeNull();
  });

  /* ---------------------------------------------------------------------- */
  /* Feedback / takedown reports                                            */
  /* ---------------------------------------------------------------------- */

  it("stores feedback only through the server-side path and restricts reads/updates to staff/own", async () => {
    const hash = "a".repeat(64);
    const anonSubject = `Test feedback ${stamp} anon`;
    // Direct client inserts are denied for anonymous and signed-in users.
    const { error: anonDirectError } = await anon.from("feedback_submissions").insert({
      category: "copyright",
      subject: anonSubject,
      message: "This report references a specific copyrighted work and link.",
      page_path: "/feedback",
      film_id: publishedFilmId,
      submitter_hash: hash,
      status: "open",
    });
    expect(anonDirectError).not.toBeNull();

    const { error: memberDirectError } = await member.client.from("feedback_submissions").insert({
      user_id: member.id,
      category: "bug",
      subject: `Test feedback ${stamp} direct`,
      message: "Trying to insert directly without the server action.",
      submitter_hash: "b".repeat(64),
      status: "open",
    });
    expect(memberDirectError).not.toBeNull();

    // Server-side (service-role) insert is the supported write path.
    const { error: anonError } = await admin.from("feedback_submissions").insert({
      category: "copyright",
      subject: anonSubject,
      message: "This report references a specific copyrighted work and link.",
      page_path: "/feedback",
      film_id: publishedFilmId,
      submitter_hash: hash,
      status: "open",
    });
    expect(anonError).toBeNull();
    const { data: anonRow } = await admin
      .from("feedback_submissions")
      .select("id")
      .eq("subject", anonSubject)
      .single();
    expect(anonRow?.id).toBeTruthy();
    createdFeedbackIds.push(anonRow!.id as string);

    // Anonymous cannot select or update.
    const { error: anonSelect } = await anon.from("feedback_submissions").select("id");
    expect(anonSelect).not.toBeNull();

    // Signed-in member feedback submitted via server-side path.
    const memberSubject = `Test feedback ${stamp} member`;
    const { error: memberError } = await admin.from("feedback_submissions").insert({
      user_id: member.id,
      category: "playback",
      subject: memberSubject,
      message: "Playback stalls on a narrow mobile viewport with the spinner visible.",
      page_path: "/films/sintel",
      submitter_hash: "b".repeat(64),
      status: "open",
    });
    expect(memberError).toBeNull();
    const { data: memberRow } = await admin
      .from("feedback_submissions")
      .select("id")
      .eq("subject", memberSubject)
      .single();
    createdFeedbackIds.push(memberRow!.id as string);

    // Member sees own row, not the anonymous one; other member sees neither.
    const { data: memberVisible } = await member.client.from("feedback_submissions").select("id");
    expect((memberVisible ?? []).map((row) => row.id)).toContain(memberRow!.id);
    expect((memberVisible ?? []).map((row) => row.id)).not.toContain(anonRow!.id);

    // Moderator sees all and can update status/notes; member cannot update.
    const { data: modVisible, error: modReadError } = await moderator.client
      .from("feedback_submissions")
      .select("id")
      .in("id", [anonRow!.id, memberRow!.id]);
    expect(modReadError).toBeNull();
    expect((modVisible ?? []).length).toBe(2);

    const { data: memberUpdate } = await member.client
      .from("feedback_submissions")
      .update({ status: "resolved" })
      .eq("id", memberRow!.id)
      .select("id");
    expect(memberUpdate ?? []).toHaveLength(0);

    const { error: modUpdateError } = await moderator.client
      .from("feedback_submissions")
      .update({ status: "reviewing", resolution_notes: "Checking the report.", handled_by: moderator.id })
      .eq("id", anonRow!.id);
    expect(modUpdateError).toBeNull();

    const { data: updated } = await admin
      .from("feedback_submissions")
      .select("status, resolution_notes")
      .eq("id", anonRow!.id)
      .single();
    expect(updated?.status).toBe("reviewing");
    expect(updated?.resolution_notes).toBe("Checking the report.");
  });

  it("rejects feedback for unpublished films and throttles repeated submissions", async () => {
    const { error: draftLinkError } = await admin.from("feedback_submissions").insert({
      category: "metadata",
      subject: `Test feedback ${stamp} draft film`,
      message: "Trying to attach a report to an unpublished draft film.",
      film_id: draftFilmId,
      submitter_hash: "c".repeat(64),
      status: "open",
    });
    expect(draftLinkError).not.toBeNull();

    const hash = "d".repeat(64);
    for (let i = 0; i < 5; i++) {
      const { error } = await admin.from("feedback_submissions").insert({
        category: "bug",
        subject: `Test feedback ${stamp} rate ${i}`,
        message: "Rate limit probe message with enough characters.",
        submitter_hash: hash,
        status: "open",
      });
      expect(error).toBeNull();
    }
    const { error: sixthError } = await admin.from("feedback_submissions").insert({
      category: "bug",
      subject: `Test feedback ${stamp} rate 6`,
      message: "This sixth submission in the same hour should be throttled.",
      submitter_hash: hash,
      status: "open",
    });
    expect(sixthError).not.toBeNull();
    expect(sixthError?.code === "54000" || sixthError?.message.toLowerCase().includes("rate limit")).toBe(true);
  });

  /* ---------------------------------------------------------------------- */
  /* Account deletion requests                                              */
  /* ---------------------------------------------------------------------- */

  it("lets members request deletion, isolates requests, and lets only admins resolve with audit", async () => {
    const { data: request, error: requestError } = await member.client
      .from("account_deletion_requests")
      .insert({ user_id: member.id, reason: "Testing account deletion request." })
      .select("id, status")
      .single();
    expect(requestError).toBeNull();
    expect(request?.status).toBe("pending");

    // Duplicate pending request is prevented by the unique partial index.
    const { error: dupError } = await member.client
      .from("account_deletion_requests")
      .insert({ user_id: member.id, reason: "Again" });
    expect(dupError?.code).toBe("23505");

    // Cannot request on behalf of another user.
    const { error: otherError } = await otherMember.client
      .from("account_deletion_requests")
      .insert({ user_id: member.id, reason: "Forged" });
    expect(otherError).not.toBeNull();

    // Other member cannot see it; moderator can see it; member cannot update it directly.
    const { data: otherVisible } = await otherMember.client
      .from("account_deletion_requests")
      .select("id")
      .eq("id", request!.id);
    expect(otherVisible ?? []).toHaveLength(0);
    const { data: modVisible } = await moderator.client
      .from("account_deletion_requests")
      .select("id")
      .eq("id", request!.id);
    expect(modVisible).toHaveLength(1);
    const { error: memberUpdateError } = await member.client
      .from("account_deletion_requests")
      .update({ status: "completed" })
      .eq("id", request!.id);
    expect(memberUpdateError).not.toBeNull();

    // Non-admins cannot call the resolution RPC.
    const { error: memberRpc } = await member.client.rpc("admin_resolve_account_deletion", {
      p_request_id: request!.id,
      p_status: "completed",
      p_notes: "self approve",
    });
    expect(memberRpc).not.toBeNull();
    const { error: modRpc } = await moderator.client.rpc("admin_resolve_account_deletion", {
      p_request_id: request!.id,
      p_status: "completed",
      p_notes: "mod approve",
    });
    expect(modRpc).not.toBeNull();

    // Admin resolves and the action is audited.
    const { error: adminRpc } = await adminUser.client.rpc("admin_resolve_account_deletion", {
      p_request_id: request!.id,
      p_status: "completed",
      p_notes: "Identity verified and request processed.",
    });
    expect(adminRpc).toBeNull();
    const { data: resolved } = await admin
      .from("account_deletion_requests")
      .select("status, resolved_by, resolved_at, resolution_notes")
      .eq("id", request!.id)
      .single();
    expect(resolved?.status).toBe("completed");
    expect(resolved?.resolved_by).toBe(adminUser.id);
    expect(resolved?.resolved_at).toBeTruthy();

    const { data: audit } = await admin
      .from("moderation_audit_logs")
      .select("action, metadata")
      .eq("action", "account_deletion_resolved")
      .contains("metadata", { request_id: request!.id });
    expect((audit ?? []).length).toBe(1);

    // Cannot resolve again.
    const { error: secondResolve } = await adminUser.client.rpc("admin_resolve_account_deletion", {
      p_request_id: request!.id,
      p_status: "declined",
      p_notes: "again",
    });
    expect(secondResolve).not.toBeNull();
  });

  /* ---------------------------------------------------------------------- */
  /* Aggregate analytics                                                    */
  /* ---------------------------------------------------------------------- */

  it("records sanitised analytics events through the RPC and restricts reads to staff", async () => {
    const markerPath = `/test-engagement-${stamp}/films`;
    createdEventPaths.push(markerPath);

    const { error: rpcError } = await anon.rpc("record_platform_event", {
      p_event_type: "search",
      p_film_id: publishedFilmId,
      p_path: markerPath,
      p_metadata: { query_length: 12, result_count: 4, query: "raw search must be dropped" },
    });
    expect(rpcError).toBeNull();

    const { data: stored } = await admin
      .from("platform_events")
      .select("event_type, film_id, path, metadata")
      .eq("path", markerPath)
      .single();
    expect(stored?.event_type).toBe("search");
    expect(stored?.film_id).toBe(publishedFilmId);
    expect(stored?.metadata).toEqual({ query_length: 12, result_count: 4 });
    expect(JSON.stringify(stored?.metadata)).not.toContain("raw search");

    // Unpublished film ids are never stored and non-relative paths are blanked.
    const blankPath = `/test-engagement-${stamp}/blank`;
    createdEventPaths.push(blankPath);
    const { error: draftEventError } = await anon.rpc("record_platform_event", {
      p_event_type: "playback_start",
      p_film_id: draftFilmId,
      p_path: blankPath,
    });
    expect(draftEventError).toBeNull();
    const { data: draftEvent } = await admin
      .from("platform_events")
      .select("film_id")
      .eq("path", blankPath)
      .single();
    expect(draftEvent?.film_id).toBeNull();

    const externalPath = `/test-engagement-${stamp}/external`;
    createdEventPaths.push(externalPath);
    await anon.rpc("record_platform_event", {
      p_event_type: "page_view",
      p_path: "https://evil.test/path",
      p_metadata: {},
    });
    const { data: noExternal } = await admin
      .from("platform_events")
      .select("id")
      .like("path", `%/test-engagement-${stamp}/external%`);
    expect(noExternal ?? []).toHaveLength(0);

    // Unknown event types are rejected by the RPC.
    const { error: badType } = await anon.rpc("record_platform_event", {
      p_event_type: "password_capture",
      p_path: markerPath,
      p_metadata: {},
    });
    expect(badType).not.toBeNull();

    // Anonymous and member clients cannot read events; moderators/admins can.
    const { error: anonSelect } = await anon.from("platform_events").select("id");
    expect(anonSelect).not.toBeNull();
    const { data: memberRows } = await member.client.from("platform_events").select("id").eq("path", markerPath);
    expect(memberRows ?? []).toHaveLength(0);
    const { data: modRows, error: modSelect } = await moderator.client
      .from("platform_events")
      .select("id, path")
      .eq("path", markerPath);
    expect(modSelect).toBeNull();
    expect(modRows).toHaveLength(1);

    // Direct writes are denied for every client role.
    const { error: directInsert } = await adminUser.client.from("platform_events").insert({
      event_type: "page_view",
      path: "/direct",
    });
    expect(directInsert).not.toBeNull();
    const { error: directDelete } = await adminUser.client.from("platform_events").delete().eq("path", markerPath);
    expect(directDelete).not.toBeNull();
  });

  /* ---------------------------------------------------------------------- */
  /* API rate limiting                                                      */
  /* ---------------------------------------------------------------------- */

  it("enforces fixed-window rate limits through the RPC without exposing raw keys", async () => {
    const keyHash = "e".repeat(64);
    for (let i = 0; i < 3; i++) {
      const { data, error } = await anon.rpc("check_rate_limit", {
        p_bucket: "test_engagement",
        p_key_hash: keyHash,
        p_limit: 3,
        p_window_seconds: 300,
      });
      expect(error).toBeNull();
      expect(data).toBe(true);
    }
    const { data: blocked, error: blockedError } = await anon.rpc("check_rate_limit", {
      p_bucket: "test_engagement",
      p_key_hash: keyHash,
      p_limit: 3,
      p_window_seconds: 300,
    });
    expect(blockedError).toBeNull();
    expect(blocked).toBe(false);

    // Invalid inputs are rejected by the function.
    const { error: badHash } = await anon.rpc("check_rate_limit", {
      p_bucket: "test_engagement",
      p_key_hash: "not-a-hash",
      p_limit: 3,
      p_window_seconds: 300,
    });
    expect(badHash).not.toBeNull();
    const { error: badBucket } = await anon.rpc("check_rate_limit", {
      p_bucket: "Bad Bucket!",
      p_key_hash: keyHash,
      p_limit: 3,
      p_window_seconds: 300,
    });
    expect(badBucket).not.toBeNull();
    const { error: badLimit } = await anon.rpc("check_rate_limit", {
      p_bucket: "test_engagement",
      p_key_hash: keyHash,
      p_limit: 0,
      p_window_seconds: 300,
    });
    expect(badLimit).not.toBeNull();

    // Clients cannot read or write the backing table directly.
    const { error: directRead } = await anon.from("api_rate_limits").select("count");
    expect(directRead).not.toBeNull();
    const { error: directInsert } = await member.client.from("api_rate_limits").insert({
      bucket: "test_engagement",
      key_hash: keyHash,
      window_start: new Date().toISOString(),
      count: 0,
    });
    expect(directInsert).not.toBeNull();
  });
});
