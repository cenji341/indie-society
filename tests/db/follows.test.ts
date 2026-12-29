import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestUsers, createAdminClient, createAnonClient, createTestUser, type TestUser } from "../helpers/supabase";

describe("public profile connections", () => {
  const admin = createAdminClient();
  const anon = createAnonClient();
  const accounts: TestUser[] = [];
  beforeAll(async () => {
    for (const role of ["member", "filmmaker", "admin"] as const) {
      accounts.push(await createTestUser(admin, "follow" + role, role));
    }
  });
  afterAll(async () => cleanupTestUsers(admin, accounts.map(user => user.id)));

  it("enforces ownership, uniqueness and visibility with real sessions", async () => {
    const [a, b, c] = accounts;
    const edges = "profile_follows";
    const fromA = a.client.from(edges);
    expect((await anon.from(edges).insert({ following_id: b.id })).error).toBeTruthy();
    expect((await fromA.insert({ following_id: a.id })).error?.code).toBe("23514");
    expect((await fromA.insert({ follower_id: c.id, following_id: b.id })).error).toBeTruthy();
    expect((await fromA.insert({ following_id: b.id })).error).toBeNull();
    expect((await fromA.insert({ following_id: b.id })).error?.code).toBe("23505");
    expect((await fromA.insert({ following_id: c.id })).error).toBeNull();
    expect((await c.client.from(edges).insert({ following_id: a.id })).error).toBeNull();
    expect((await b.client.from(edges).delete().eq("follower_id", a.id).select()).data).toEqual([]);
    expect((await b.client.from(edges).update({ following_id: c.id }).eq("follower_id", a.id)).error).toBeTruthy();

    const targets = [a.id, b.id, c.id];
    const summary = await a.client.rpc("follow_summary", { targets });
    expect(summary.data).toEqual([
      { member_id: a.id, followers: 1, following: 2, followed: false },
      { member_id: b.id, followers: 1, following: 0, followed: true },
      { member_id: c.id, followers: 1, following: 1, followed: true },
    ]);
    expect((await anon.rpc("follow_summary", { targets: [b.id] })).data[0].followed).toBe(false);
    const list = await anon.from(edges).select("member:profiles!following_id!inner(id,username,display_name)", {count:"exact"})
      .eq("follower_id", a.id).order("following_id").range(1, 1);
    expect(list.error).toBeNull();
    expect(list.count).toBe(2);
    expect(list.data).toHaveLength(1);
    expect(Object.keys(list.data![0].member).sort()).toEqual(["display_name", "id", "username"]);
    expect((await admin.auth.admin.updateUserById(c.id, { ban_duration: "1h" })).error).toBeNull();
    expect((await anon.rpc("follow_summary", { targets })).data).toEqual([
      { member_id: a.id, followers: 0, following: 1, followed: false },
      { member_id: b.id, followers: 1, following: 0, followed: false },
    ]);
    expect((await anon.from("profiles").select("username").eq("id", c.id)).data).toEqual([]);
    expect((await b.client.from(edges).insert({following_id: c.id})).error).toBeTruthy();
    expect((await fromA.delete().eq("following_id", b.id)).error).toBeNull();
    expect((await anon.from(edges).select().eq("following_id", b.id)).data).toEqual([]);
    expect((await admin.auth.admin.deleteUser(c.id)).error).toBeNull();
    accounts.pop();
    expect((await admin.from(edges).select().eq("follower_id", a.id)).data).toEqual([]);
  });
});
