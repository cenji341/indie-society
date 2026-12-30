import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdminClient, createAnonClient, createTestUser, cleanupTestUsers, type TestUser } from "../helpers/supabase";

describe("public media switch RPC (isolated database only)", () => {
  const admin = createAdminClient();
  const anon = createAnonClient();
  const accounts: TestUser[] = [];
  const sha256 = "b".repeat(64);
  const changes = (id: string) => ({ table: "profiles", column: "avatar_path", id, bucket: "avatars", oldPath: `${id}/test.png`, newPath: `${id}/r2-${sha256}.webp`, sha256 });
  beforeAll(async () => {
    for (let i = 0; i < 2; i++) {
      const account = await createTestUser(admin, `media_switch_${i}`);
      accounts.push(account);
      expect((await account.client.from("profiles").update({ avatar_path: changes(account.id).oldPath }).eq("id", account.id)).error).toBeNull();
    }
  });
  afterAll(async () => cleanupTestUsers(admin, accounts.map((account) => account.id)));

  it("rejects anonymous and authenticated callers; rolls back a stale two-reference batch; permits an audited switch and rollback", async () => {
    const [a, b] = accounts;
    const first = changes(a.id);
    const second = changes(b.id);
    const request = { p_batch_id: crypto.randomUUID(), p_changes: [first], p_rollback: false };
    expect((await anon.rpc("switch_public_media_references", request)).error).not.toBeNull();
    expect((await a.client.rpc("switch_public_media_references", request)).error).not.toBeNull();
    const stale = await admin.rpc("switch_public_media_references", { ...request, p_batch_id: crypto.randomUUID(), p_changes: [first, { ...second, oldPath: `${b.id}/stale.png` }] });
    expect(stale.error).not.toBeNull();
    expect((await admin.from("profiles").select("avatar_path").eq("id", a.id).single()).data?.avatar_path).toBe(first.oldPath);
    const applied = await admin.rpc("switch_public_media_references", request);
    expect(applied.error).toBeNull();
    expect(applied.data).toBe(1);
    expect((await admin.from("profiles").select("avatar_path").eq("id", a.id).single()).data?.avatar_path).toBe(first.newPath);
    expect((await admin.from("media_reference_migration_audit").select("action").eq("batch_id", request.p_batch_id).single()).data?.action).toBe("switch");
    const rollback = await admin.rpc("switch_public_media_references", { ...request, p_batch_id: crypto.randomUUID(), p_rollback: true });
    expect(rollback.error).toBeNull();
    expect((await admin.from("profiles").select("avatar_path").eq("id", a.id).single()).data?.avatar_path).toBe(first.oldPath);
  });
});
