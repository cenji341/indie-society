import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupOrphanTestUsers,
  cleanupTestUsers,
  createAdminClient,
  createTestUser,
  type TestUser,
} from "../tests/helpers/supabase";

test.describe.configure({ mode: "serial" });

const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const STAMP = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

let admin: SupabaseClient;
let filmmaker: TestUser;
let moderator: TestUser;
let member: TestUser;
const createdUserIds: string[] = [];
const contexts: BrowserContext[] = [];

async function newContext(
  browser: Browser,
  email: string | null,
  password: string | null,
  viewport: { width: number; height: number } = { width: 1440, height: 900 },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  const page = await context.newPage();
  if (email && password) {
    await page.goto(`${BASE}/login`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => url.pathname === "/dashboard");
  }
  return { context, page };
}

test.beforeAll(async () => {
  admin = createAdminClient();
  await cleanupOrphanTestUsers(admin);
  filmmaker = await createTestUser(admin, "navfilm", "filmmaker");
  moderator = await createTestUser(admin, "navmod", "moderator");
  member = await createTestUser(admin, "navmember", "member");
  createdUserIds.push(filmmaker.id, moderator.id, member.id);
  const { error } = await admin.from("filmmaker_profiles").insert({
    user_id: filmmaker.id,
    professional_name: `Navigation Filmmaker ${STAMP}`,
    biography: "A test filmmaker profile used to verify that global navigation persists across public portfolio pages.",
    public_location: "Glasgow, UK",
    website_url: "https://navigation.example",
  });
  if (error) throw new Error(`filmmaker profile setup failed: ${error.message}`);
});

test.afterAll(async () => {
  for (const context of contexts) await context.close().catch(() => undefined);
  if (admin && createdUserIds.length > 0) {
    await cleanupTestUsers(admin, [...new Set(createdUserIds)]).catch(() => undefined);
    await cleanupOrphanTestUsers(admin).catch(() => undefined);
  }
});

test("desktop global sidebar persists across public, dashboard and submission pages", async ({ browser }) => {
  const { page } = await newContext(browser, filmmaker.email, filmmaker.password);
  const rail = page.locator('aside[aria-label="Desktop navigation"]');

  await page.goto("/");
  await expect(rail).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(1);
  const logo = rail.getByRole("link", { name: "Indie Society home" });
  await expect(logo).toHaveAttribute("href", "/");
  await expect(rail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(rail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  // Staff-only destination must not be exposed to a regular filmmaker.
  await expect(rail.getByRole("link", { name: "Moderation", exact: true })).toHaveCount(0);

  const routeChecks: Array<{
    url: string;
    ready: (page: Page) => Promise<void>;
    active?: string;
  }> = [
    { url: "/dashboard", ready: async (p) => expect(p.getByRole("heading", { name: /Welcome back/ })).toBeVisible(), active: "Dashboard" },
    { url: "/dashboard/films", ready: async (p) => expect(p.getByRole("heading", { name: "My projects", level: 1 })).toBeVisible(), active: "Dashboard" },
    { url: "/dashboard/watchlist", ready: async (p) => expect(p.getByRole("heading", { name: "Watchlist", level: 1 })).toBeVisible(), active: "Watchlist" },
    { url: "/dashboard/settings", ready: async (p) => expect(p.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible(), active: "Dashboard" },
    { url: "/submit", ready: async (p) => expect(p.getByRole("heading", { name: "What type of project are you submitting?" })).toBeVisible(), active: "Submit Project" },
    { url: "/submit?type=film", ready: async (p) => expect(p.getByRole("heading", { name: "Submit a film", level: 1 })).toBeVisible(), active: "Submit Project" },
    { url: "/submit?type=series", ready: async (p) => expect(p.getByRole("heading", { name: "Submit a series", level: 1 })).toBeVisible(), active: "Submit Project" },
    { url: "/films", ready: async (p) => expect(p.getByRole("heading", { name: "Discover independent film", level: 1 })).toBeVisible(), active: "Discover" },
    { url: "/films?sort=title_asc", ready: async (p) => expect(p.getByRole("combobox", { name: "Sort results" })).toHaveValue("title_asc"), active: "Films A to Z" },
    { url: "/browse", ready: async (p) => expect(p.getByRole("heading", { name: "Discover films & series", level: 1 })).toBeVisible(), active: "Discover" },
    { url: "/films/sintel", ready: async (p) => expect(p.getByRole("heading", { name: /Sintel/, level: 1 }).first()).toBeVisible(), active: "Discover" },
    { url: "/series", ready: async (p) => expect(p.getByRole("heading", { name: "Independent series", level: 1 })).toBeVisible(), active: "Series" },
    { url: "/filmmakers", ready: async (p) => expect(p.getByRole("heading", { name: "Filmmakers", level: 1 }).first()).toBeVisible(), active: "Filmmakers" },
    { url: `/filmmakers/${filmmaker.username}`, ready: async (p) => expect(p.getByRole("heading", { name: `Navigation Filmmaker ${STAMP}`, level: 1 })).toBeVisible(), active: "Filmmakers" },
  ];

  for (const route of routeChecks) {
    await page.goto(route.url);
    await route.ready(page);
    await expect(rail, `sidebar should be visible on ${route.url}`).toBeVisible();
    await expect(page.getByRole("banner"), `single header on ${route.url}`).toHaveCount(1);
    await expect(logo, `logo stays accessible on ${route.url}`).toBeVisible();
    if (route.active) {
      const activeLink = rail.getByRole("link", { name: route.active, exact: true });
      await expect(activeLink, `active state for ${route.active} on ${route.url}`).toHaveAttribute("aria-current", "page");
    }
    // Content sits to the right of the fixed 64px rail rather than underneath it.
    const mainBox = await page.locator("main").boundingBox();
    expect(mainBox?.x ?? 0).toBeGreaterThanOrEqual(64);
  }

  // Submission forms remain comfortably wide with the sidebar present.
  await page.goto("/submit?type=film");
  const titleBox = await page.locator("#title").boundingBox();
  expect(titleBox?.width ?? 0).toBeGreaterThan(500);

  // Return home from dashboard, submission and via the logo.
  await page.goto("/dashboard");
  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
  await page.goto("/submit?type=series");
  await logo.click();
  await page.waitForURL(`${BASE}/`);
  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
});

test("staff-only navigation is visible only to authorised staff", async ({ browser }) => {
  const { page } = await newContext(browser, moderator.email, moderator.password);
  const rail = page.locator('aside[aria-label="Desktop navigation"]');
  await page.goto("/dashboard");
  await expect(rail.getByRole("link", { name: "Moderation", exact: true })).toBeVisible();
  await rail.getByRole("link", { name: "Moderation", exact: true }).click();
  await page.waitForURL(`${BASE}/admin`);
  await expect(page.getByRole("heading", { name: "Staff workspace", level: 1 })).toBeVisible();
  const workspaces = page.getByRole("navigation", { name: "Staff workspaces" });
  await expect(workspaces.getByRole("link")).toHaveCount(5);
  await expect(workspaces.getByRole("link", { name: "Audience", exact: true })).toHaveCount(0);
  await expect(rail).toBeVisible();
  await expect(rail.getByRole("link", { name: "Moderation", exact: true })).toHaveAttribute("aria-current", "page");

  await page.goto("/admin/youtube");
  await expect(rail).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(workspaces.getByRole("link", { name: "Catalogue" })).toHaveAttribute("aria-current", "location");
  const tools = page.getByRole("navigation", { name: "Catalogue tools" });
  await expect(tools.getByRole("link", { name: "YouTube" })).toHaveAttribute("aria-current", "page");
  await expect(tools.getByRole("link", { name: "Curated films" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(workspaces.getByRole("link", { name: "Operations" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Anonymous visitors get the global sidebar and home/logo but no staff links.
  const anon = await newContext(browser, null, null);
  await anon.page.goto("/films/sintel");
  const anonRail = anon.page.locator('aside[aria-label="Desktop navigation"]');
  await expect(anonRail).toBeVisible();
  await expect(anonRail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(anonRail.getByRole("link", { name: "Moderation", exact: true })).toHaveCount(0);
  await anonRail.getByRole("link", { name: "Home", exact: true }).click();
  await anon.page.waitForURL(`${BASE}/`);
});

test("mobile drawer exposes Home, Discover, Films, Series, Watchlist and Dashboard without blocking forms", async ({ browser }) => {
  const { page } = await newContext(browser, filmmaker.email, filmmaker.password, { width: 390, height: 844 });
  const rail = page.locator('aside[aria-label="Desktop navigation"]');

  await page.goto("/");
  await expect(rail).toBeHidden();
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  const mobileNav = page.getByRole("navigation", { name: "Mobile", exact: true });
  const mobileLibrary = mobileNav;
  await expect(mobileNav).toBeVisible();
  await expect(mobileNav.getByRole("link", { name: "Home", exact: true })).toBeVisible();
  await expect(mobileNav.getByRole("link", { name: "Discover films" })).toBeVisible();
  await expect(mobileNav.getByRole("link", { name: "Films A to Z" })).toBeVisible();
  await expect(mobileNav.getByRole("link", { name: "Series", exact: true })).toBeVisible();
  await expect(mobileLibrary.getByRole("link", { name: "Watchlist" })).toBeVisible();
  await expect(mobileLibrary.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(mobileNav).toBeHidden();

  // Dashboard keeps the global mobile menu and links back to Home.
  await page.goto("/dashboard");
  await expect(rail).toBeHidden();
  await expect(page.getByRole("banner")).toHaveCount(1);
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(mobileNav).toBeVisible();
  await mobileNav.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
  await expect(mobileNav).toBeHidden();

  // Dashboard link is accessible from the mobile library nav.
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await mobileLibrary.getByRole("link", { name: "Dashboard" }).click();
  await page.waitForURL(`${BASE}/dashboard`);
  await expect(mobileNav).toBeHidden();

  // Submission forms retain the mobile menu; opening/closing does not discard input.
  await page.goto("/submit?type=film");
  await expect(rail).toBeHidden();
  await page.locator("#title").fill("Mobile navigation draft");
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(mobileNav).toBeVisible();
  await page.getByRole("button", { name: "Close navigation menu" }).click();
  await expect(mobileNav).toBeHidden();
  await expect(page.locator("#title")).toHaveValue("Mobile navigation draft");

  await page.goto("/submit?type=series");
  await expect(rail).toBeHidden();
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await mobileLibrary.getByRole("link", { name: "Watchlist" }).click();
  await page.waitForURL(`${BASE}/dashboard/watchlist`);
  await expect(mobileNav).toBeHidden();

  await page.goto("/dashboard/settings");
  await expect(rail).toBeHidden();
  await expect(page.getByRole("button", { name: "Open navigation menu" })).toBeVisible();
});

test("unsaved film and series submissions ask before leaving and never warn after saving a draft", async ({ browser }) => {
  const { page } = await newContext(browser, filmmaker.email, filmmaker.password);
  const rail = page.locator('aside[aria-label="Desktop navigation"]');
  const dialogs: string[] = [];
  let acceptDialogs = false;
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    if (acceptDialogs) await dialog.accept();
    else await dialog.dismiss();
  });

  // Film submission: dirty form warns; cancel keeps data; save draft clears warning.
  const filmTitle = `Nav Unsaved Film ${STAMP}`;
  await page.goto("/submit?type=film");
  await page.locator("#title").fill(filmTitle);
  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toMatch(/unsaved changes/i);
  await expect(page).toHaveURL(/\/submit\?type=film$/);
  await expect(page.locator("#title")).toHaveValue(filmTitle);

  await page.getByRole("button", { name: "2 Credits" }).click();
  await page.getByRole("textbox", { name: "Director 1" }).fill("Nav Director");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved at/)).toBeVisible({ timeout: 30_000 });
  await page.waitForURL(/\/submit\/[0-9a-f-]{36}$/);
  const { data: savedFilm } = await admin
    .from("films")
    .select("id, title, owner_id")
    .eq("title", filmTitle)
    .eq("owner_id", filmmaker.id)
    .maybeSingle();
  expect(savedFilm?.title).toBe(filmTitle);

  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
  expect(dialogs).toHaveLength(1);

  // Series submission: dirty form warns; cancel keeps data; save draft clears warning.
  const seriesTitle = `Nav Unsaved Series ${STAMP}`;
  await page.goto("/submit?type=series");
  await page.locator("#seriesTitle").fill(seriesTitle);
  await page.locator('a[href="/films"][aria-label="Discover"]').first().click();
  await expect.poll(() => dialogs.length).toBe(2);
  expect(dialogs[1]).toMatch(/unsaved changes/i);
  await expect(page).toHaveURL(/\/submit\?type=series$/);
  await expect(page.locator("#seriesTitle")).toHaveValue(seriesTitle);

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved at", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  const { data: savedSeries } = await admin
    .from("series")
    .select("id, title, owner_id")
    .eq("title", seriesTitle)
    .eq("owner_id", filmmaker.id)
    .maybeSingle();
  expect(savedSeries?.title).toBe(seriesTitle);

  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
  expect(dialogs).toHaveLength(2);

  // Reload after an accepted navigation dialog should also be possible while dirty (sanity check).
  await page.goto("/submit?type=film");
  await page.locator("#title").fill("Discard confirmation test");
  acceptDialogs = true;
  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
  expect(dialogs.length).toBe(3);
});
