import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupOrphanTestUsers,
  cleanupTestUsers,
  createAdminClient,
  createTestUser,
  type TestUser,
} from "../tests/helpers/supabase";
import {
  createPublishedFilmForTest,
  createPublishedSeriesForTest,
} from "../tests/helpers/published-works";

test.describe.configure({ mode: "serial" });

const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const STAMP = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const FILM_TITLE = `Ratings E2E Film ${STAMP}`;
const SERIES_TITLE = `Ratings E2E Series ${STAMP}`;
const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";

let admin: SupabaseClient;
let filmmaker: TestUser;
let moderator: TestUser;
let member: TestUser;
let filmId = "";
let filmSlug = "";
let seriesId = "";
let seriesSlug = "";
let ownerEmailBefore: boolean | null = null;
const createdUserIds: string[] = [];
const contexts: BrowserContext[] = [];

async function newSignedInContext(
  browser: Browser,
  email: string,
  password: string,
  viewport: { width: number; height: number } = { width: 1440, height: 900 },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard");
  return { context, page };
}

function filmRatingSection(page: Page) {
  return page.locator('section[aria-labelledby="film-rating-heading"]');
}

function seriesRatingSection(page: Page) {
  return page.locator('section[aria-labelledby="series-rating-heading"]');
}

test.beforeAll(async () => {
  admin = createAdminClient();
  await cleanupOrphanTestUsers(admin);
  const { data: owner } = await admin
    .from("profiles")
    .select("email_notifications_enabled")
    .eq("id", OWNER_PROFILE_ID)
    .maybeSingle();
  if (owner) {
    ownerEmailBefore = owner.email_notifications_enabled;
    await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", OWNER_PROFILE_ID);
  }
  filmmaker = await createTestUser(admin, "rate_e2e_filmmaker", "filmmaker");
  moderator = await createTestUser(admin, "rate_e2e_moderator", "moderator");
  member = await createTestUser(admin, "rate_e2e_member", "member");
  createdUserIds.push(filmmaker.id, moderator.id, member.id);

  const { data: genre, error: genreError } = await admin.from("genres").select("id").eq("slug", "drama").single();
  if (genreError || !genre) throw new Error(`genre lookup failed: ${genreError?.message}`);

  const film = await createPublishedFilmForTest({
    admin,
    filmmaker,
    moderator,
    genreId: genre.id as string,
    title: FILM_TITLE,
  });
  filmId = film.id;
  filmSlug = film.slug;

  const series = await createPublishedSeriesForTest({
    admin,
    filmmaker,
    moderator,
    genreId: genre.id as string,
    title: SERIES_TITLE,
  });
  seriesId = series.id;
  seriesSlug = series.slug;
});

test.afterAll(async () => {
  for (const context of contexts) await context.close().catch(() => undefined);
  if (admin) {
    await admin.from("platform_events").delete().like("path", `/films/${filmSlug}%`);
    await admin.from("platform_events").delete().like("path", `/series/${seriesSlug}%`);
    if (createdUserIds.length > 0) {
      await cleanupTestUsers(admin, [...new Set(createdUserIds)]).catch(() => undefined);
      await cleanupOrphanTestUsers(admin).catch(() => undefined);
    }
    if (ownerEmailBefore !== null) {
      await admin.from("profiles").update({ email_notifications_enabled: ownerEmailBefore }).eq("id", OWNER_PROFILE_ID);
    }
  }
});

test("visitors see Not yet rated and a sign-in prompt with a return path", async ({ page }) => {
  await page.goto(`${BASE}/films/${filmSlug}`);
  await expect(page.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  const filmSection = filmRatingSection(page);
  await expect(filmSection.getByRole("img", { name: "Not yet rated" })).toBeVisible();
  await expect(filmSection.getByRole("img", { name: "Not yet rated" })).toContainText("Not yet rated");
  const filmSignIn = filmSection.getByRole("link", { name: "Sign in to rate" });
  await expect(filmSignIn).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent(`/films/${filmSlug}`)}`,
  );
  await expect(filmSection.getByRole("radiogroup")).toHaveCount(0);
  await expect(filmSection.getByRole("radio")).toHaveCount(0);

  await page.goto(`${BASE}/series/${seriesSlug}`);
  await expect(page.getByRole("heading", { level: 1, name: SERIES_TITLE })).toBeVisible();
  const seriesSection = seriesRatingSection(page);
  await expect(seriesSection.getByRole("img", { name: "Not yet rated" })).toBeVisible();
  const seriesSignIn = seriesSection.getByRole("link", { name: "Sign in to rate" });
  await expect(seriesSignIn).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent(`/series/${seriesSlug}`)}`,
  );

  // The prompt sends the visitor to sign-in and preserves the exact return path.
  await seriesSignIn.click();
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(`/series/${seriesSlug}`).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("member rates a film with hover preview, half stars, explicit zero, change and remove", async ({ browser }) => {
  const { page } = await newSignedInContext(browser, member.email, member.password);
  await page.goto(`${BASE}/films/${filmSlug}`);
  let section = filmRatingSection(page);
  const group = section.getByRole("radiogroup", { name: "Rate this film" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio")).toHaveCount(11);

  // Hover previews the fractional fill and 4.5 selection.
  const fourAndHalf = group.getByRole("radio", { name: "Rate 4.5 out of 5" });
  await fourAndHalf.hover();
  await expect(section.getByText("Preview 4.5 / 5")).toBeVisible();
  await fourAndHalf.click();
  await expect(fourAndHalf).toHaveAttribute("aria-checked", "true");
  await expect(section.getByText("Your rating 4.5 / 5")).toBeVisible();
  await section.getByRole("button", { name: "Submit rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating submitted.");
  const firstSummary = section.getByRole("img", { name: "Rated 4.5 out of 5 from 1 rating" });
  await expect(firstSummary).toBeVisible();
  await expect(firstSummary).toContainText(/4\.5\s*\/\s*5/);

  // Persists after reload.
  await page.reload();
  section = filmRatingSection(page);
  await expect(section.getByRole("radio", { name: "Rate 4.5 out of 5" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(section.getByRole("img", { name: "Rated 4.5 out of 5 from 1 rating" })).toBeVisible();

  // More members rate: (4.5 + 5 + 4.5) / 3 = 4.666... displays as 4.7 / 5.
  expect(
    (await moderator.client.from("ratings").insert({ film_id: filmId, user_id: moderator.id, score: 5 })).error,
  ).toBeNull();
  expect(
    (await filmmaker.client.from("ratings").insert({ film_id: filmId, user_id: filmmaker.id, score: 4.5 })).error,
  ).toBeNull();
  await page.reload();
  section = filmRatingSection(page);
  const aggregateSummary = section.getByRole("img", { name: "Rated 4.7 out of 5 from 3 ratings" });
  await expect(aggregateSummary).toBeVisible();
  await expect(aggregateSummary).toContainText(/4\.7\s*\/\s*5/);

  // Change to 2.5: (2.5 + 5 + 4.5) / 3 = 4.0.
  await section.getByRole("radio", { name: "Rate 2.5 out of 5" }).click();
  await expect(section.getByText("New rating 2.5 / 5 (currently 4.5 / 5)")).toBeVisible();
  await section.getByRole("button", { name: "Update rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating updated.");
  await expect(section.getByRole("img", { name: "Rated 4.0 out of 5 from 3 ratings" })).toBeVisible();

  // Explicit zero is a real submitted rating, not an empty state.
  const zero = section.getByRole("radio", { name: "Rate 0 out of 5 (zero stars)" });
  await zero.click();
  await expect(zero).toHaveAttribute("aria-checked", "true");
  await section.getByRole("button", { name: "Update rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating updated.");
  await expect(section.getByRole("img", { name: "Rated 3.2 out of 5 from 3 ratings" })).toBeVisible();
  await page.reload();
  section = filmRatingSection(page);
  await expect(section.getByRole("radio", { name: "Rate 0 out of 5 (zero stars)" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(section.getByText("Your rating 0.0 / 5")).toBeVisible();
  const storedZero = await admin
    .from("ratings")
    .select("score")
    .eq("film_id", filmId)
    .eq("user_id", member.id)
    .single();
  expect(Number(storedZero.data?.score)).toBe(0);

  // Remove: remaining 5 and 4.5 -> 4.75, displayed as 4.8 / 5.
  await section.getByRole("button", { name: "Remove rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating removed.");
  await expect(section.getByRole("img", { name: "Rated 4.8 out of 5 from 2 ratings" })).toBeVisible();
  await page.reload();
  section = filmRatingSection(page);
  await expect(section.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);
  await expect(section.getByText("No rating selected yet")).toBeVisible();
  const removed = await admin
    .from("ratings")
    .select("id")
    .eq("film_id", filmId)
    .eq("user_id", member.id);
  expect(removed.data ?? []).toHaveLength(0);

  // Save to watchlist so the rating shows on the watchlist too.
  await page.getByRole("button", { name: "Save to watchlist" }).click();
  await expect(page.getByRole("button", { name: "Remove from watchlist" })).toBeVisible();

  // Discovery/search cards display the compact aggregate rating.
  for (const path of [`/films?q=${encodeURIComponent(FILM_TITLE)}`, `/browse?q=${encodeURIComponent(FILM_TITLE)}`]) {
    await page.goto(`${BASE}${path}`);
    const card = page.locator("article").filter({ hasText: FILM_TITLE }).first();
    await expect(card).toBeVisible();
    await expect(card.getByRole("img", { name: "Rated 4.8 out of 5 from 2 ratings" })).toBeVisible();
    await expect(card.getByText("4.8", { exact: true })).toBeVisible();
  }

  // Homepage rows and the watchlist also show the same rating.
  await page.goto(`${BASE}/`);
  const homeCard = page.locator("article").filter({ hasText: FILM_TITLE }).first();
  await expect(homeCard).toBeVisible();
  await expect(homeCard.getByRole("img", { name: "Rated 4.8 out of 5 from 2 ratings" })).toBeVisible();

  await page.goto(`${BASE}/dashboard/watchlist`);
  const watchlistItem = page.locator("li").filter({ hasText: FILM_TITLE }).first();
  await expect(watchlistItem).toBeVisible();
  await expect(watchlistItem.getByRole("img", { name: "Rated 4.8 out of 5 from 2 ratings" })).toBeVisible();
});

test("series can be rated as a whole with keyboard controls, zero and mobile layout", async ({ browser }) => {
  const { page } = await newSignedInContext(browser, member.email, member.password);
  await page.goto(`${BASE}/series/${seriesSlug}`);
  let section = seriesRatingSection(page);
  const group = section.getByRole("radiogroup", { name: "Rate this series" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio")).toHaveCount(11);

  // Keyboard: focus the zero option and move in half-star steps.
  const zero = group.getByRole("radio", { name: "Rate 0 out of 5 (zero stars)" });
  await zero.focus();
  await page.keyboard.press("ArrowRight");
  const half = group.getByRole("radio", { name: "Rate 0.5 out of 5" });
  await expect(half).toHaveAttribute("aria-checked", "true");
  await expect(half).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Rate 1.0 out of 5" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(half).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Home");
  await expect(zero).toHaveAttribute("aria-checked", "true");
  await expect(zero).toBeFocused();

  // Submit explicit zero.
  await section.getByRole("button", { name: "Submit rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating submitted.");
  const seriesZeroSummary = section.getByRole("img", { name: "Rated 0.0 out of 5 from 1 rating" });
  await expect(seriesZeroSummary).toBeVisible();
  await expect(seriesZeroSummary).toContainText(/0\.0\s*\/\s*5/);
  const storedSeriesZero = await admin
    .from("ratings")
    .select("score")
    .eq("series_id", seriesId)
    .eq("user_id", member.id)
    .single();
  expect(Number(storedSeriesZero.data?.score)).toBe(0);
  await page.reload();
  section = seriesRatingSection(page);
  await expect(section.getByRole("radio", { name: "Rate 0 out of 5 (zero stars)" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(section.getByRole("img", { name: "Rated 0.0 out of 5 from 1 rating" })).toBeVisible();

  // The series card shows the zero rating as a real rating.
  await page.goto(`${BASE}/series?q=${encodeURIComponent(SERIES_TITLE)}`);
  const seriesCard = page.locator("article").filter({ hasText: SERIES_TITLE }).first();
  await expect(seriesCard).toBeVisible();
  await expect(seriesCard.getByRole("img", { name: "Rated 0.0 out of 5 from 1 rating" })).toBeVisible();
  await expect(seriesCard.getByText("0.0", { exact: true })).toBeVisible();

  // Change then remove the series rating.
  await page.goto(`${BASE}/series/${seriesSlug}`);
  section = seriesRatingSection(page);
  await section.getByRole("radio", { name: "Rate 4.5 out of 5" }).click();
  await section.getByRole("button", { name: "Update rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating updated.");
  await expect(section.getByRole("img", { name: "Rated 4.5 out of 5 from 1 rating" })).toBeVisible();
  await section.getByRole("button", { name: "Remove rating" }).click();
  await expect(section.getByRole("status")).toHaveText("Rating removed.");
  const emptySummary = section.getByRole("img", { name: "Not yet rated" });
  await expect(emptySummary).toBeVisible();
  await expect(emptySummary).toContainText("Not yet rated");

  // Mobile viewport: interactive half-star controls are visible, tappable and fit.
  const mobile = await newSignedInContext(browser, member.email, member.password, { width: 390, height: 844 });
  await mobile.page.goto(`${BASE}/films/${filmSlug}`);
  const mobileSection = filmRatingSection(mobile.page);
  const mobileGroup = mobileSection.getByRole("radiogroup", { name: "Rate this film" });
  await expect(mobileGroup).toBeVisible();
  const box = await mobileGroup.boundingBox();
  expect(box).not.toBeNull();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  const horizontalOverflow = await mobile.page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);

  await mobileSection.getByRole("radio", { name: "Rate 3.5 out of 5" }).click();
  await mobileSection.getByRole("button", { name: "Submit rating" }).click();
  await expect(mobileSection.getByRole("status")).toHaveText("Rating submitted.");
  await expect(mobileSection.getByRole("img", { name: "Rated 4.3 out of 5 from 3 ratings" })).toBeVisible();
  await mobileSection.getByRole("button", { name: "Remove rating" }).click();
  await expect(mobileSection.getByRole("status")).toHaveText("Rating removed.");
  await expect(mobileSection.getByRole("img", { name: "Rated 4.8 out of 5 from 2 ratings" })).toBeVisible();
});

test("visitors see the computed average and sign-in prompt after members rate", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(`${BASE}/films/${filmSlug}`);
  const section = filmRatingSection(page);
  const summary = section.getByRole("img", { name: "Rated 4.8 out of 5 from 2 ratings" });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(/4\.8\s*\/\s*5/);
  await expect(section.getByRole("link", { name: "Sign in to rate" })).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent(`/films/${filmSlug}`)}`,
  );
  await expect(section.getByRole("radiogroup")).toHaveCount(0);
});
