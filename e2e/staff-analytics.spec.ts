import { test, expect, type Browser, type Page } from "@playwright/test";
import { createAdminClient, createTestUser, getTestConfig, type TestUser } from "../tests/helpers/supabase";

async function login(browser: Browser, user: TestUser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard");
  return { context, page };
}

async function expectViews(page: Page, count: string) {
  const card = page.getByText("Page views · selected period", { exact: true }).locator("..");
  await expect(card.getByText(count, { exact: true })).toBeVisible();
}

test("traffic analytics: isolated staff access, graphs, ranges, privacy and mobile", async ({ browser, request }) => {
  test.skip(process.env.ANALYTICS_DISPOSABLE_TEST_DB !== "1", "Requires an explicitly designated disposable database");
  test.setTimeout(180000);
  // Fixture data is permitted only in a disposable local Supabase instance.
  expect(["localhost", "127.0.0.1"]).toContain(new URL(getTestConfig().url).hostname);
  const db = createAdminClient();
  const member = await createTestUser(db, "trafficmember", "member");
  const moderator = await createTestUser(db, "trafficmoderator", "moderator");
  const admin = await createTestUser(db, "trafficadmin", "admin");
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto("/admin/analytics");
  await expect(guestPage).toHaveURL(/\/login/);
  await guest.close();
  const mod = await login(browser, moderator);
  const owner = await login(browser, admin);
  const viewer = await login(browser, member);
  try {
    await viewer.page.goto("/admin/analytics");
    await expect(viewer.page).toHaveURL(/\/dashboard/);
    await mod.page.goto("/admin/analytics?range=24h");
    await expect(mod.page.getByRole("heading", { name: "Traffic analytics" })).toBeVisible();
    await expect(mod.page.getByText("Live visitor data unavailable")).toBeVisible();
    await expect(mod.page.getByText("No analytics events in this period")).toBeVisible();
    const now = Date.now();
    const dates = [2, 72, 240].map((hours) => new Date(now - hours * 3600000).toISOString());
    const { error } = await db.from("platform_events").insert(dates.map((created_at) => ({
      event_type: "page_view", path: "/films/detail", created_at, metadata: {},
    })));
    expect(error).toBeNull();
    const response = await request.post("/api/events", {
      headers: { "User-Agent": "Mozilla/5.0" },
      data: { events: [
        { type: "page_view", path: "/films/private-slug?token=private-qa-token", metadata: { provider: "private-qa-host", reason: "private-qa-secret" } },
        { type: "page_view", path: "/admin/private-path" },
      ] },
    });
    expect(response.status()).toBe(204);
    const { data: events, error: eventError } = await db.from("platform_events").select("event_type,path,metadata");
    expect(eventError).toBeNull();
    expect(events).toHaveLength(4);
    expect(JSON.stringify(events)).not.toContain("private-qa");
    expect(JSON.stringify(events)).not.toContain("private-path");
    await mod.page.reload();
    await expectViews(mod.page, "2");
    const chart = mod.page.getByLabel("Page view chart", { exact: true });
    await expect(chart.getByRole("button")).toHaveCount(24);
    await chart.getByRole("button").last().click();
    await expect(chart.getByRole("button").last()).toHaveAttribute("aria-pressed", "true");
    await expect(mod.page.getByText("Film details", { exact: true })).toBeVisible();
    await mod.page.getByRole("link", { name: "Last 7 days" }).click();
    await expectViews(mod.page, "3");
    await expect(chart.getByRole("button")).toHaveCount(7);
    await mod.page.getByRole("link", { name: "Last 30 days" }).click();
    await expectViews(mod.page, "4");
    await expect(chart.getByRole("button")).toHaveCount(30);
    await mod.page.setViewportSize({ width: 390, height: 844 });
    await expect(chart).toBeVisible();
    expect(await chart.evaluate((element) => element.getBoundingClientRect().right <= window.innerWidth)).toBeTruthy();
    await mod.page.getByRole("button", { name: "Refresh data" }).click();
    await expectViews(mod.page, "4");
    await owner.page.goto("/admin/analytics?range=7d");
    await expectViews(owner.page, "3");
    // The overview reuses exact first-party counts, without loading the entire report.
    await owner.page.goto("/admin");
    const overviewNav = owner.page.getByRole("navigation", { name: "Staff workspaces" });
    await expect(overviewNav.getByRole("link")).toHaveCount(6);
    await expect(owner.page.getByText("Page views · last 7 days", { exact: true }).locator("..").getByText("3", { exact: true })).toBeVisible();
    await expect(overviewNav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await overviewNav.getByRole("link", { name: "Catalogue" }).click();
    const catalogue = owner.page.getByRole("navigation", { name: "Catalogue tools" });
    await expect(catalogue.getByRole("link")).toHaveCount(4);
    await catalogue.getByRole("link", { name: "YouTube" }).click();
    await expect(catalogue.getByRole("link", { name: "YouTube" })).toHaveAttribute("aria-current", "page");
    await overviewNav.getByRole("link", { name: "Audience" }).click();
    await expect(owner.page.getByRole("navigation", { name: "Audience tools" }).getByRole("link", { name: "Members & roles" })).toBeVisible();
    await mod.page.goto("/admin");
    const modNav = mod.page.getByRole("navigation", { name: "Staff workspaces" });
    await expect(modNav.getByRole("link")).toHaveCount(5);
    await expect(modNav.getByRole("link", { name: "Audience" })).toHaveCount(0);
    await expect.poll(() => mod.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await modNav.getByRole("link", { name: "Catalogue" }).click();
    await expect(mod.page.getByRole("navigation", { name: "Catalogue tools" }).getByRole("link", { name: "Curated films" })).toHaveCount(0);
    await mod.page.goto("/admin/viewers");
    await expect(mod.page).toHaveURL(/\/admin\?error=forbidden/);
  } finally {
    await Promise.all([mod.context.close(), owner.context.close(), viewer.context.close()]);
  }
});
