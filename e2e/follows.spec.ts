import { test, expect } from "@playwright/test";
import { createAdminClient, createTestUser, cleanupTestUsers } from "../tests/helpers/supabase";

test("follow across profile routes, account lists and refreshes", async ({ page }) => {
  const admin = createAdminClient();
  const ids: string[] = [];
  try {
    const viewer = await createTestUser(admin, "fviewer");
    ids.push(viewer.id);
    const maker = await createTestUser(admin, "fmaker");
    ids.push(maker.id);
    const staff = await createTestUser(admin, "fstaff", "admin");
    ids.push(staff.id);
    const { error } = await maker.client.from("filmmaker_profiles").insert({
      user_id: maker.id,
      professional_name: "Night Studio",
      biography: "Independent films made on a tiny budget and a lot of patience.",
    });
    expect(error).toBeNull();
    const member = "/members/" + maker.username;
    const creator = "/filmmakers/" + maker.username;
    await page.goto("/films?q=" + maker.username);
    await expect(page.getByRole("link", {name: new RegExp("@" + maker.username)}).first()).toHaveAttribute("href", member);
    await page.goto(creator);
    const login = page.getByRole("link", {name: /Follow @/});
    await expect(login).toHaveAttribute("href", "/login?next=" + encodeURIComponent(creator));
    await login.click();
    await page.getByLabel("Email").fill(viewer.email);
    await page.getByLabel("Password").fill(viewer.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(creator);
    const follow = page.getByRole("button", { name: "Follow @" + maker.username });
    await page.route("**" + creator, async route => {
      if (route.request().method() === "POST") await route.abort();
      else await route.continue();
    });
    await follow.click();
    await expect(page.getByRole("alert").filter({hasText: /confirm/})).toBeVisible();
    await expect(follow).toBeVisible();
    await page.unroute("**" + creator);
    await follow.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "1 follower", exact: true })).toBeVisible();
    await expect(page.getByRole("button", {name: /Following @/})).toHaveAttribute("aria-busy","false");
    await page.reload();
    await expect(page.getByRole("button", {name: /Following @/})).toBeVisible();
    await page.goto(member);
    await page.getByRole("link", { name: "1 follower", exact: true }).click();
    await expect(page.getByRole("link", {name: new RegExp("@" + viewer.username)}).first()).toBeVisible();
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/members/" + staff.username);
    await page.getByRole("button", {name: "Follow @" + staff.username}).click();
    await expect(page.getByRole("button", {name: /Following @/})).toHaveAttribute("aria-busy","false");
    await page.goto("/members/" + viewer.username + "/following");
    await expect(page.locator("main li")).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", {name: "Following @" + maker.username + ", unfollow"}).click();
    await expect(page.locator("main li")).toHaveCount(1);
    await page.goto(member + "/followers");
    await expect(page.getByText("No followers yet.")).toBeVisible();
  } finally {
    await cleanupTestUsers(admin, ids);
  }
});
