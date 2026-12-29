import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupOrphanTestUsers,
  cleanupTestUsers,
  createAdminClient,
  createTestUser,
  type TestUser,
} from "../tests/helpers/supabase";
import { YOUTUBE_AGREEMENT_VERSION } from "../lib/policy/youtube-distribution";

test.describe.configure({ mode: "serial" });

const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const FIXTURES = path.resolve(process.cwd(), "e2e", "fixtures");
const STAMP = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const SERIES_TITLE = `Harbour Test Series ${STAMP}`;
const EPISODE_ONE = "Pilot Episode";
const EPISODE_TWO = "Second Episode";
const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";

let admin: SupabaseClient;
let filmmaker: TestUser;
let moderator: TestUser;
let member: TestUser;
let seriesId = "";
let seriesSlug = "";
let episodeOneId = "";
let episodeTwoId = "";
let ownerEmailBefore: boolean | null = null;
const createdUserIds: string[] = [];
const contexts: BrowserContext[] = [];

async function newSignedInContext(
  browser: Browser,
  email: string,
  password: string,
  options: { clipboard?: boolean } = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: options.clipboard ? ["clipboard-read", "clipboard-write"] : [],
  });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard");
  return { context, page };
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
  filmmaker = await createTestUser(admin, "p2film", "filmmaker");
  moderator = await createTestUser(admin, "p2mod", "moderator");
  member = await createTestUser(admin, "p2member", "member");
  createdUserIds.push(filmmaker.id, moderator.id, member.id);
});

test.afterAll(async () => {
  for (const context of contexts) await context.close().catch(() => undefined);
  if (admin && seriesId) {
    await admin.from("platform_events").delete().like("path", `/series/${seriesSlug}%`);
  }
  if (admin && createdUserIds.length > 0) {
    await cleanupTestUsers(admin, [...new Set(createdUserIds)]).catch(() => undefined);
    await cleanupOrphanTestUsers(admin).catch(() => undefined);
  }
  if (admin && ownerEmailBefore !== null) {
    await admin.from("profiles").update({ email_notifications_enabled: ownerEmailBefore }).eq("id", OWNER_PROFILE_ID);
  }
});

test("Public series, browse and agreement pages render accurately", async ({ page }) => {
  await page.goto("/series");
  await expect(page.getByRole("heading", { name: "Independent series", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Search series and episodes")).toBeVisible();

  await page.goto("/browse");
  await expect(page.getByRole("heading", { name: "Discover films & series", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Catalogue type" }).getByRole("link", { name: "Series" })).toBeVisible();

  await page.goto("/youtube-distribution-agreement");
  await expect(page.getByRole("heading", { name: "Indie Society YouTube Distribution Agreement", level: 1 })).toBeVisible();
  await expect(page.getByText(new RegExp(YOUTUBE_AGREEMENT_VERSION)).first()).toBeVisible();
  await expect(page.getByText(/Legal review required/i).first()).toBeVisible();
  await expect(page.getByText(/manual upload through YouTube Studio/i).first()).toBeVisible();
  await expect(page.getByText(/does not grant rights to sell the Work/i).first()).toBeVisible();
});

test("Creator submits a series with seasons/episodes and separate mandatory authorization per episode", async ({ browser }) => {
  const { page } = await newSignedInContext(browser, filmmaker.email, filmmaker.password);

  await page.goto("/dashboard/films");
  await expect(page.getByRole("heading", { name: "My projects", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "New project" }).click();
  await expect(page.getByRole("heading", { name: "What type of project are you submitting?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Submit a series", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Submit a series", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Submit a series", level: 1 })).toBeVisible();

  // Step 1: series details.
  await page.getByLabel("Series title").fill(SERIES_TITLE);
  await page.getByLabel("Short tagline").fill("Small harbour, long winter.");
  await page.getByLabel("Synopsis").fill("A multi-season series following a small harbour community through changing tides and long winters.");
  await page.getByLabel("Release year").fill("2025");
  await page.getByLabel("Primary genre").selectOption({ label: "Drama" });
  await page.getByLabel("Creator / director credit(s)").fill("E2E Series Director");
  await page.getByLabel("Country of production").fill("United Kingdom");
  await page.getByLabel("Primary language").fill("English");
  await page.getByLabel("Production company").fill("Harbour Test Pictures");
  await page.getByLabel("Official website").fill("https://harbour.example");
  await page.getByRole("button", { name: /Next/ }).click();

  // Step 2: series poster artwork.
  await expect(page.getByRole("heading", { name: "Series artwork" })).toBeVisible();
  await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, "poster.png"));
  await expect(page.getByText("Replace poster")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Next/ }).click();

  // Step 3: season.
  await expect(page.getByRole("heading", { name: "Seasons", level: 2 })).toBeVisible();
  await page.getByLabel("Season title").fill("Opening Season");
  await page.getByRole("button", { name: /Next/ }).click();

  // Step 4: episode 1.
  await expect(page.getByRole("heading", { name: "Episodes", level: 2 })).toBeVisible();
  await page.getByRole("button", { name: "Add episode" }).click();
  await page.getByLabel("Episode title").fill(EPISODE_ONE);
  await page.getByLabel("Runtime (minutes)").fill("24");
  await page.getByLabel("Episode synopsis").fill("The harbour community gathers for the first storm of the winter season.");
  await page.getByLabel("Video source URL").fill("https://video.example/e2e-series-episode-1.mp4");
  await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, "still-1.png"));
  await expect(page.getByText("Replace thumbnail")).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Director(s)").fill("E2E Series Director");
  await page.getByLabel("Writer(s)").fill("E2E Series Writer");
  // Real reported regression: save an episode, reopen the series draft, then submit.
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText(/Draft saved at/)).toBeVisible({ timeout: 30_000 });
  await page.waitForURL(/\/submit\/series\/[0-9a-f-]{36}$/);
  await page.reload();
  await page.getByRole("button", { name: "4. Episodes", exact: true }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue(EPISODE_ONE);
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText(/Draft saved at/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await page.getByRole("button", { name: /Next/ }).click();

  // Step 5: rights declarations + AI disclosure for episode 1.
  await expect(page.getByRole("heading", { name: "Rights declarations & AI disclosure" })).toBeVisible();
  for (const label of [
    "Music and soundtrack rights are owned or licensed.",
    "All footage and visual material is original or cleared for this use.",
    "Poster, backdrop and thumbnail artwork is owned or licensed.",
    "Performer and cast permissions are in place.",
    "Other third-party material (if any) is cleared or disclosed.",
  ]) {
    await page.getByRole("checkbox", { name: `${label} (${EPISODE_ONE})` }).check();
  }
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: /Next/ }).click();

  // Step 6: separate agreement acceptance for episode 1.
  await expect(page.getByRole("heading", { name: "YouTube distribution agreement" })).toBeVisible();
  await page.getByRole("checkbox", { name: `Accept YouTube agreement for ${EPISODE_ONE}` }).check();
  await page.getByRole("checkbox", { name: `Confirm distribution rights for ${EPISODE_ONE}` }).check();
  await page.getByRole("button", { name: /Next/ }).click();

  // Step 7: review + submit.
  await expect(page.getByRole("heading", { name: "Review & submit series" })).toBeVisible();
  await expect(page.getByText(/Authorized/).first()).toBeVisible();
  await page.getByRole("checkbox", { name: /I have read and agree to the/ }).check();
  await page.getByRole("button", { name: "Submit series for review" }).click();
  await page.waitForURL(/\/dashboard\/series\/[0-9a-f-]{36}\?submitted=1$/);
  await expect(page.getByText("Series submitted for review.")).toBeVisible();
  await expect(page.locator('aside[aria-label="Desktop navigation"]')).toBeVisible();
  seriesId = page.url().match(/\/dashboard\/series\/([0-9a-f-]{36})/)?.[1] ?? "";
  expect(seriesId).toBeTruthy();

  const { data: seriesRow } = await admin.from("series").select("moderation_status, slug, owner_id").eq("id", seriesId).single();
  expect(seriesRow?.moderation_status).toBe("pending_review");
  expect(seriesRow?.slug).toBeTruthy();
  seriesSlug = seriesRow!.slug as string;

  const { data: episodesAfterFirst } = await admin
    .from("series_episodes")
    .select("id, title, moderation_status")
    .eq("series_id", seriesId)
    .order("episode_number");
  expect(episodesAfterFirst).toHaveLength(1);
  episodeOneId = episodesAfterFirst![0].id as string;
  const { data: firstAuth } = await admin
    .from("distribution_authorizations")
    .select("id, work_type, episode_id, agreement_version, checkbox_1_accepted, checkbox_2_accepted, status")
    .eq("episode_id", episodeOneId)
    .eq("status", "active")
    .single();
  expect(firstAuth).toMatchObject({
    work_type: "episode",
    episode_id: episodeOneId,
    agreement_version: YOUTUBE_AGREEMENT_VERSION,
    checkbox_1_accepted: true,
    checkbox_2_accepted: true,
  });
  expect(firstAuth?.id).toBeTruthy();

  // Add a second episode from the dashboard manager: it must have its own separate acceptance.
  await expect(page.getByRole("heading", { name: "Add an episode" })).toBeVisible();
  await page.locator("#quick-ep-title").fill(EPISODE_TWO);
  await page.locator("#quick-ep-runtime").fill("21");
  await page.locator("#quick-ep-synopsis").fill("A second episode exploring the harbour after the storm has passed.");
  await page.locator("#quick-ep-url").fill("https://video.example/e2e-series-episode-2.mp4");
  await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, "still-2.png"));
  await expect(page.getByText("Replace thumbnail")).toBeVisible({ timeout: 30_000 });
  await page.locator("#quick-ep-directors").fill("E2E Series Director");
  const quickRights = page.locator("fieldset").filter({ hasText: "Rights declarations" });
  const rightBoxes = quickRights.getByRole("checkbox");
  for (let i = 0; i < (await rightBoxes.count()); i++) await rightBoxes.nth(i).check();
  await page.locator('input[name="quick-ep-ai"]').first().check();
  const quickAgreement = page.locator("fieldset").filter({ hasText: "YouTube distribution agreement" }).getByRole("checkbox");
  await quickAgreement.nth(0).check();
  await quickAgreement.nth(1).check();
  await page.getByRole("button", { name: "Save episode draft" }).click();
  await expect(page.getByText("Episode draft saved.", { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Authorize & submit episode" }).click();
  await expect(page.getByText("Episode authorized and submitted for review.")).toBeVisible({ timeout: 30_000 });

  const { data: episodesAfterSecond } = await admin
    .from("series_episodes")
    .select("id, title, moderation_status")
    .eq("series_id", seriesId)
    .order("episode_number");
  expect(episodesAfterSecond).toHaveLength(2);
  episodeTwoId = episodesAfterSecond!.find((episode) => episode.title === EPISODE_TWO)!.id as string;
  const { data: episodeAuths } = await admin
    .from("distribution_authorizations")
    .select("id, episode_id, status, agreement_version")
    .in("episode_id", [episodeOneId, episodeTwoId])
    .eq("status", "active");
  expect(episodeAuths).toHaveLength(2);
  expect(new Set(episodeAuths?.map((row) => row.episode_id))).toEqual(new Set([episodeOneId, episodeTwoId]));
});

test("Staff moderates, publishes, reviews evidence, and uses the manual-first YouTube dashboard", async ({ browser }) => {
  const { context, page } = await newSignedInContext(browser, moderator.email, moderator.password, { clipboard: true });
  await page.goto("/admin/series");
  await expect(page.getByRole("heading", { name: "Series & episodes", exact: true })).toBeVisible();
  await expect(page.locator('aside[aria-label="Desktop navigation"]')).toBeVisible();
  await page.getByRole("link", { name: SERIES_TITLE }).first().click();
  await expect(page.getByRole("heading", { name: SERIES_TITLE, level: 2 })).toBeVisible();

  // Approve series.
  await page.locator(`#series-feedback-${seriesId}`).fill("Series approved during E2E with public-facing feedback.");
  await page.locator(`#series-private-${seriesId}`).fill("PRIVATE E2E NOTE: never expose to creator.");
  await page.getByRole("button", { name: "Record series decision" }).click();
  await expect(page.getByText("Series approved. It can now be published once artwork and approved episodes are ready.")).toBeVisible();
  await expect(page.getByText("Current decision: approved")).toBeVisible();

  // Approve each pending episode.
  for (let remaining = 2; remaining > 0; remaining--) {
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Record episode decision" }) }).first();
    await form.locator('textarea[name="filmmakerFeedback"]').fill("Episode approved during E2E.");
    await form.locator('textarea[name="privateNotes"]').fill("PRIVATE E2E EPISODE NOTE: never expose to creator.");
    await form.getByRole("button", { name: "Record episode decision" }).click();
    await expect(page.getByRole("button", { name: "Record episode decision" })).toHaveCount(remaining - 1, { timeout: 30_000 });
  }

  // Publish series; approved episodes are published together from public poster/thumb copies.
  await page.getByRole("button", { name: "Publish series" }).click();
  await expect(page.getByRole("button", { name: "Unpublish series" })).toBeVisible({ timeout: 30_000 });

  const { data: seriesPublished } = await admin
    .from("series")
    .select("publication_status, moderation_status, slug")
    .eq("id", seriesId)
    .single();
  expect(seriesPublished).toMatchObject({ moderation_status: "approved", publication_status: "published" });
  seriesSlug = seriesPublished?.slug as string;
  const { data: publishedEpisodes } = await admin
    .from("published_episodes")
    .select("id, title")
    .eq("series_id", seriesId)
    .order("episode_number");
  expect(publishedEpisodes?.map((row) => row.title)).toEqual([EPISODE_ONE, EPISODE_TWO]);

  // Public series page and episode page.
  const publicPage = await context.newPage();
  await publicPage.goto(`/series/${seriesSlug}`);
  await expect(publicPage.getByRole("heading", { name: SERIES_TITLE, level: 1 })).toBeVisible();
  await expect(publicPage.getByText("Season 1").first()).toBeVisible();
  await expect(publicPage.locator('aside[aria-label="Desktop navigation"]')).toBeVisible();
  await publicPage.getByRole("link", { name: new RegExp(EPISODE_ONE) }).first().click();
  await expect(publicPage.getByRole("heading", { name: EPISODE_ONE, level: 1 })).toBeVisible();
  await expect(publicPage.getByText("E2E Series Director").first()).toBeVisible();
  await expect(publicPage.locator('aside[aria-label="Desktop navigation"]')).toBeVisible();
  await publicPage.close();

  // Evidence viewer and downloadable report.
  await page.goto("/admin/authorizations");
  await expect(page.getByRole("heading", { name: "Authorization evidence" })).toBeVisible();
  const evidenceRow = page.locator("tr", { hasText: EPISODE_ONE }).first();
  await expect(evidenceRow).toContainText(YOUTUBE_AGREEMENT_VERSION);
  await evidenceRow.getByRole("link", { name: "View & export" }).click();
  await expect(page.getByRole("heading", { name: EPISODE_ONE })).toBeVisible();
  await expect(page.getByText(new RegExp(YOUTUBE_AGREEMENT_VERSION)).first()).toBeVisible();
  await expect(page.getByText("Affirmative acceptance recorded")).toBeVisible();
  const exportLink = page.getByRole("link", { name: "Download evidence report" });
  const exportHref = await exportLink.getAttribute("href");
  expect(exportHref).toMatch(/^\/admin\/authorizations\/[0-9a-f-]{36}\/export$/);
  const reportResponse = await context.request.get(`${BASE}${exportHref}`);
  expect(reportResponse.status()).toBe(200);
  const reportText = await reportResponse.text();
  expect(reportText).toContain(`Agreement version: ${YOUTUBE_AGREEMENT_VERSION}`);
  expect(reportText).toContain("Checkbox 1 (affirmative agreement acceptance): YES");
  expect(reportText).toContain("Checkbox 2 (rights confirmation): YES");
  expect(reportText).toContain(filmmaker.email.toLowerCase());

  // Series moderation private notes are not visible to the creator.
  const filmmakerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contexts.push(filmmakerContext);
  const creatorPage = await filmmakerContext.newPage();
  await creatorPage.goto(`${BASE}/login`);
  await creatorPage.getByLabel("Email").fill(filmmaker.email);
  await creatorPage.getByLabel("Password").fill(filmmaker.password);
  await creatorPage.getByRole("button", { name: "Sign in" }).click();
  await creatorPage.waitForURL((url) => url.pathname === "/dashboard");
  await creatorPage.goto(`/dashboard/series/${seriesId}`);
  await expect(creatorPage.getByText("Series approved during E2E with public-facing feedback.")).toBeVisible();
  await expect(creatorPage.getByText(/PRIVATE E2E/)).toHaveCount(0);
  await creatorPage.close();

  // YouTube dashboard: manual workflow visible, automatic workflow hidden by flag.
  await page.goto("/admin/youtube");
  await expect(page.getByRole("heading", { name: "YouTube distribution", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Manual YouTube Studio upload (default)" })).toBeVisible();
  await expect(page.getByText("Automatic upload queue", { exact: false })).toHaveCount(0);
  await expect(page.getByText(/YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Start private upload" })).toHaveCount(0);

  const manualSelect = page.locator("#youtube-manual-queue-work");
  const pilotOption = manualSelect.locator("option", { hasText: EPISODE_ONE });
  expect(await pilotOption.count()).toBeGreaterThan(0);
  await manualSelect.selectOption(await pilotOption.first().getAttribute("value") as string);
  await page.getByRole("checkbox", { name: /I reviewed the mandatory YouTube distribution authorization evidence/ }).check();
  await page.getByRole("button", { name: "Queue manual upload with generated attribution" }).click();
  await expect(page.getByText("Manual upload record created.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Method: Manual YouTube Studio").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Copy Title" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy Description" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open authorized source" }).first()).toBeVisible();
  await expect(page.getByLabel("Official YouTube video URL").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify & link official upload" }).first()).toBeVisible();

  const descriptionBox = page.getByLabel("YouTube description (preview & edit)").first();
  const descriptionValue = await descriptionBox.inputValue();
  expect(descriptionValue).toContain(`Indie Society Profile: ${BASE}/filmmakers/${filmmaker.username}`);
  expect(descriptionValue).toContain(`Watch on Indie Society: ${BASE}/series/${seriesSlug}/season/1/episode/1`);
  expect(descriptionValue).toContain("E2E Series Director");

  await page.getByRole("button", { name: "Copy Title" }).first().click();
  await expect(page.getByRole("button", { name: "Copied" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Copy Description" }).first().click();
  await expect(page.getByRole("button", { name: "Copied" })).toHaveCount(2);

  const { data: uploadRow } = await admin
    .from("youtube_uploads")
    .select("upload_method, status, rights_approved_by, rights_approved_at, episode_id, source_url")
    .eq("episode_id", episodeOneId)
    .eq("upload_method", "manual")
    .single();
  expect(uploadRow).toMatchObject({
    upload_method: "manual",
    status: "queued",
    rights_approved_by: moderator.id,
    episode_id: episodeOneId,
    source_url: "https://video.example/e2e-series-episode-1.mp4",
  });
  expect(uploadRow?.rights_approved_at).toBeTruthy();

  // Creator removal/dispute request UI + staff resolution.
  const creatorContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contexts.push(creatorContext);
  const removalPage = await creatorContext.newPage();
  await removalPage.goto(`${BASE}/login`);
  await removalPage.getByLabel("Email").fill(filmmaker.email);
  await removalPage.getByLabel("Password").fill(filmmaker.password);
  await removalPage.getByRole("button", { name: "Sign in" }).click();
  await removalPage.waitForURL((url) => url.pathname === "/dashboard");
  await removalPage.goto(`/dashboard/series/${seriesId}`);
  const removalForm = removalPage.locator("form").filter({ has: removalPage.getByRole("button", { name: "Submit removal / dispute request" }) });
  await removalForm.getByLabel("Work").selectOption({ label: `Episode: ${EPISODE_ONE} (approved/published)` });
  await removalForm.getByLabel("Scope").selectOption("youtube_only");
  await removalForm.getByLabel("Reason").selectOption("withdrawal");
  await removalForm.getByLabel("Details").fill("E2E withdrawal request for manual YouTube upload testing.");
  await removalForm.getByRole("button", { name: "Submit removal / dispute request" }).click();
  await expect(removalPage.getByText("Request recorded.")).toBeVisible({ timeout: 30_000 });
  const { data: removalRow } = await admin
    .from("distribution_removal_requests")
    .select("id, scope, status")
    .eq("episode_id", episodeOneId)
    .eq("status", "open")
    .single();
  expect(removalRow).toMatchObject({ scope: "youtube_only", status: "open" });
  const { data: disputedAuth } = await admin
    .from("distribution_authorizations")
    .select("status")
    .eq("episode_id", episodeOneId)
    .eq("status", "disputed")
    .single();
  expect(disputedAuth?.status).toBe("disputed");
  await removalPage.close();

  await page.goto("/admin/youtube");
  const resolveForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Resolve request" }) }).first();
  await resolveForm.locator('select[name="status"]').selectOption("approved");
  await resolveForm.locator('textarea[name="notes"]').fill("Approved E2E withdrawal; remove official embed.");
  await resolveForm.getByRole("button", { name: "Resolve request" }).click();
  await expect(page.getByText("Request approved. Authorization status and affected publications updated.")).toBeVisible({ timeout: 30_000 });
  const { data: resolvedRequest } = await admin
    .from("distribution_removal_requests")
    .select("status")
    .eq("id", removalRow!.id)
    .single();
  expect(resolvedRequest?.status).toBe("approved");
  const { data: updatedUpload } = await admin
    .from("youtube_uploads")
    .select("status, upload_error")
    .eq("episode_id", episodeOneId)
    .eq("upload_method", "manual")
    .single();
  expect(updatedUpload?.status).toBe("removal_requested");
});
