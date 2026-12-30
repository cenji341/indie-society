import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdminClient, createAnonClient, createTestUser, cleanupTestUsers, type TestUser } from "../helpers/supabase";

describe("public media switch RPC (isolated database only)", () => {
  const admin = createAdminClient();
  const anon = createAnonClient();
  const accounts: TestUser[] = [];
  const sha256 = "b".repeat(64);
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;
  const filmId = crypto.randomUUID();
  const seriesId = crypto.randomUUID();
  const changes = (id: string) => ({ table: "profiles", column: "avatar_path", id, bucket: "avatars", oldPath: `${id}/test.png`, newPath: `${id}/r2-${sha256}.webp`, sha256 });
  const filmChange = { table: "films", column: "poster_public_path", id: filmId, bucket: "film-posters", oldPath: `${filmId}/test.jpg`, newPath: `${filmId}/r2-${sha256}.webp`, sha256 };
  const seriesChange = { table: "series", column: "poster_public_path", id: seriesId, bucket: "series-media", oldPath: `${seriesId}/test.jpg`, newPath: `${seriesId}/r2-${sha256}.webp`, sha256 };
  beforeAll(async () => {
    for (let i = 0; i < 2; i++) {
      const account = await createTestUser(admin, `media_switch_${i}`);
      accounts.push(account);
      expect((await account.client.from("profiles").update({ avatar_path: changes(account.id).oldPath }).eq("id", account.id)).error).toBeNull();
    }
    const filmmaker = await createTestUser(admin, "media_switch_filmmaker", "filmmaker");
    accounts.push(filmmaker);
    const filmInsert = await admin.from("films").insert({
      id: filmId,
      owner_id: filmmaker.id,
      title: "Media switch test film",
      slug: `media-switch-film-${stamp}`,
      moderation_status: "approved",
      publication_status: "published",
      poster_public_path: filmChange.oldPath,
      ai_visual_use: "none",
      ai_policy_version: "2026-12-23.2",
      ai_confirmed_at: new Date().toISOString(),
    });
    expect(filmInsert.error).toBeNull();
    const seriesInsert = await admin.from("series").insert({
      id: seriesId,
      owner_id: filmmaker.id,
      title: "Media switch test series",
      slug: `media-switch-series-${stamp}`,
      moderation_status: "approved",
      publication_status: "published",
      poster_public_path: seriesChange.oldPath,
    });
    expect(seriesInsert.error).toBeNull();
  });
  afterAll(async () => cleanupTestUsers(admin, accounts.map((account) => account.id)));

  it("rejects anonymous and authenticated callers; rolls back a stale batch; permits audited profile, film and series switch and rollback", async () => {
    const [a, b] = accounts;
    const first = changes(a.id);
    const second = changes(b.id);
    const request = { p_batch_id: crypto.randomUUID(), p_changes: [first], p_rollback: false };
    expect((await anon.rpc("switch_public_media_references", request)).error).not.toBeNull();
    expect((await a.client.rpc("switch_public_media_references", request)).error).not.toBeNull();
    const stale = await admin.rpc("switch_public_media_references", { ...request, p_batch_id: crypto.randomUUID(), p_changes: [first, { ...second, oldPath: `${b.id}/stale.png` }] });
    expect(stale.error).not.toBeNull();
    expect((await admin.from("profiles").select("avatar_path").eq("id", a.id).single()).data?.avatar_path).toBe(first.oldPath);
    const fullBatch = { ...request, p_batch_id: crypto.randomUUID(), p_changes: [first, second, filmChange, seriesChange] };
    const applied = await admin.rpc("switch_public_media_references", fullBatch);
    expect(applied.error).toBeNull();
    expect(applied.data).toBe(4);
    expect((await admin.from("profiles").select("avatar_path").eq("id", a.id).single()).data?.avatar_path).toBe(first.newPath);
    expect((await admin.from("films").select("poster_public_path").eq("id", filmId).single()).data?.poster_public_path).toBe(filmChange.newPath);
    expect((await admin.from("series").select("poster_public_path").eq("id", seriesId).single()).data?.poster_public_path).toBe(seriesChange.newPath);
    const audits = await admin.from("media_reference_migration_audit").select("action").eq("batch_id", fullBatch.p_batch_id);
    expect(audits.error).toBeNull();
    expect(audits.data).toHaveLength(4);
    expect(audits.data?.every((row) => row.action === "switch")).toBe(true);
    const rollback = await admin.rpc("switch_public_media_references", { ...fullBatch, p_batch_id: crypto.randomUUID(), p_rollback: true });
    expect(rollback.error).toBeNull();
    expect(rollback.data).toBe(4);
    expect((await admin.from("profiles").select("avatar_path").eq("id", a.id).single()).data?.avatar_path).toBe(first.oldPath);
    expect((await admin.from("films").select("poster_public_path").eq("id", filmId).single()).data?.poster_public_path).toBe(filmChange.oldPath);
    expect((await admin.from("series").select("poster_public_path").eq("id", seriesId).single()).data?.poster_public_path).toBe(seriesChange.oldPath);
  });
});
