import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupOrphanTestUsers,
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  loadEnv,
  type TestUser,
} from "../tests/helpers/supabase";
import {
  AI_VISUAL_USE_QUESTION,
  AI_VISUAL_USE_REQUIRED_ERROR,
  HUMAN_CREATED_FILM_POLICY_STATEMENT,
} from "../lib/policy/ai-visuals";

/**
 * End-to-end Phase 1 verification against the running production build and
 * the linked Supabase project. Covers Workflows A–F plus responsive checks.
 * Every account/film created here is prefixed with e2e_ and removed in afterAll.
 */
test.describe.configure({ mode: "serial" });

const BASE = "http://localhost:3000";
const FIXTURES = path.resolve(process.cwd(), "e2e", "fixtures");
const SHOTS = path.resolve(process.cwd(), ".local", "screenshots");
const STAMP = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

const FILMMAKER_EMAIL = `e2e_filmmaker_${STAMP}@indiesociety.test`;
const FILMMAKER_PASSWORD = "E2e-passw0rd!";
const FILM_TITLE = `Solstice Test ${STAMP}`;
const FILM_SYNOPSIS =
  "A lone projectionist keeps a small seaside cinema open through its final winter, discovering that the films she screens still have an audience.";
const UPDATED_SYNOPSIS = `${FILM_SYNOPSIS} Resubmitted with a clearer description of the final act.`;
const PRIVATE_NOTE = "Internal note: do not expose to filmmaker XYZ";
const VIEWING_URL = "https://vimeo.com/76979871";
const TRAILER_URL = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
const CREATIVE_NOTES =
  "Shot on location with practical lighting. Sets were hand-built; edited with non-generative tools.";
const POLICY_FILM_TITLE = `AI Policy E2E Film ${STAMP}`;
const POLICY_FILM_FEEDBACK =
  "Rejected under the Human-Created Film Policy: the disclosed background imagery forms a substantial part of the visual work. You may contact the moderation team with evidence of your process.";

let admin: SupabaseClient;
let memberE: TestUser;
let moderatorUser: TestUser;
let adminUser: TestUser;
let filmmakerUserId = "";
let filmId = "";
let filmSlug = "";
let filmmakerUsername = "";
let dramaGenreId = "";
let createdUserIds: string[] = [];

const contextsToClose: BrowserContext[] = [];

async function signInThroughUi(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard");
}

async function newSignedInContext(
  browser: import("@playwright/test").Browser,
  email: string,
  password: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(context);
  const page = await context.newPage();
  await signInThroughUi(page, email, password);
  return { context, page };
}

test.beforeAll(async () => {
  admin = createAdminClient();
  // Start from a clean slate if an earlier interrupted run left test accounts.
  await cleanupOrphanTestUsers(admin);
  await admin.from("feedback_submissions").delete().like("subject", "E2E feedback %");
  memberE = await createTestUser(admin, "membere", "member");
  moderatorUser = await createTestUser(admin, "e2emod", "moderator");
  adminUser = await createTestUser(admin, "e2eadmin", "admin");
  createdUserIds = [memberE.id, moderatorUser.id, adminUser.id];
  const { data: drama, error: dramaError } = await admin.from("genres").select("id").eq("slug", "drama").single();
  if (dramaError || !drama) throw new Error("Drama genre not found");
  dramaGenreId = drama.id as string;
});

test.afterAll(async () => {
  for (const context of contextsToClose) {
    await context.close().catch(() => undefined);
  }
  if (admin) {
    await admin.from("site_settings").update({ value: {} }).eq("key", "featured_filmmaker");
    await admin.from("feedback_submissions").delete().like("subject", `E2E feedback ${STAMP}%`);
    if (filmSlug) await admin.from("platform_events").delete().like("path", `/films/${filmSlug}%`);
    if (createdUserIds.length > 0) await cleanupTestUsers(admin, [...new Set(createdUserIds)]).catch(() => undefined);
    await cleanupOrphanTestUsers(admin).catch(() => undefined);
  }
});

test("Public catalogue — film-first homepage, published curated films and honest filter empty state", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Elephants Dream|Spring|Big Buck Bunny|Tears of Steel|Sintel|Travelling Light|The Day I Helped Save the World|Breakfast at the Bodega/,
    }),
  ).toBeVisible();
  await expect(page.getByText("Curated Open-Licensed Film").first()).toBeVisible();
  await expect(page.getByText("Human-Created Film").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Watch film/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /More info/i }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recently Added", exact: true })).toBeVisible();
  // With a small all-short catalogue, duplicate "Short Films" and dominant
  // "Animation films" rows are intentionally omitted; distinct genre rows stay.
  await expect(page.getByRole("heading", { name: "Short Films" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Animation films" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Drama films" })).toBeVisible();
  // Removed out-of-place sidebar widget; no invented rankings or ratings.
  await expect(page.getByText("New on Indie Society")).toHaveCount(0);
  await expect(page.getByText(/Trending|Top 10/)).toHaveCount(0);
  await expect(page.getByText(/\bratings?\b/i)).toHaveCount(0);

  // Verified Discord invite is an icon in the left rail above the account icon.
  const rail = page.locator('aside[aria-label="Desktop navigation"]');
  await expect(rail.getByRole("link", { name: "Join Indie Society on Discord (opens in a new tab)" })).toBeVisible();

  await page.goto("/films");
  await expect(page.getByRole("heading", { level: 1, name: "Discover independent film" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Elephants Dream/ }).first()).toBeVisible();
  await page.goto("/films?q=zzzz-no-such-film");
  await expect(page.getByText("No published films found")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No films match those filters" })).toBeVisible();

  // Public sitemap lists real published films only, no private areas or structured ratings.
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/films/sintel");
  expect(sitemap).not.toContain("/dashboard");
  expect(sitemap).not.toContain("/admin");
  const filmHtml = await (await page.request.get("/films/sintel")).text();
  expect(filmHtml).toContain('"@type":"Movie"');
  expect(filmHtml).not.toContain('"ratingValue"');
  const homeHtml = await (await page.request.get("/")).text();
  expect(homeHtml).not.toContain('"ratingValue"');
  const robots = await (await page.request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap:");
  expect(robots).toContain("Disallow: /api/");
});

test("Workflow A — registration, email verification, login, profile edit, sign out", async ({ page }) => {
  // 1) Signup form — client-side validation and account creation.
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Display name").fill("E2E Director");
  await page.getByLabel("Email").fill(FILMMAKER_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(FILMMAKER_PASSWORD);
  await page.getByLabel("Confirm password").fill(FILMMAKER_PASSWORD);

  // Terms must be accepted before the account can be created.
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("You must accept the Terms of Use and Privacy Policy")).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);

  // Inputs keep their values after validation feedback (React Hook Form).
  await expect(page.getByLabel("Display name")).toHaveValue("E2E Director");
  await page.getByRole("checkbox").check();

  // Never call the real signUp endpoint with a `.test` address against the
  // shared production Supabase project: that would spend production Resend
  // quota on an undeliverable verification email. Provision the same
  // unconfirmed account through the Admin API instead and run the real
  // email-verification callback/token flow in the browser below.
  const { data: userList } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  let created = userList.users.find((user) => user.email === FILMMAKER_EMAIL);
  if (!created) {
    const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
      email: FILMMAKER_EMAIL,
      password: FILMMAKER_PASSWORD,
      email_confirm: false,
      user_metadata: { display_name: "E2E Director" },
    });
    expect(createError).toBeNull();
    created = createdUser.user!;
  }
  filmmakerUserId = created.id;
  createdUserIds.push(filmmakerUserId);
  // Keep test accounts opted out of transactional email in addition to the
  // database-level reserved-domain guard.
  await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", filmmakerUserId);

  // Verify-email screen shown after signup while confirmation is pending.
  await page.goto(`/verify-email?email=${encodeURIComponent(FILMMAKER_EMAIL)}`);
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(page.getByText(FILMMAKER_EMAIL)).toBeVisible();

  // Complete email verification with a real Supabase-generated token through
  // our /auth/callback route (verifies the OTP, sets cookies, redirects).
  const link = await admin.auth.admin.generateLink({
    type: "signup",
    email: FILMMAKER_EMAIL,
    password: FILMMAKER_PASSWORD,
    options: { redirectTo: `${BASE}/auth/callback?next=/dashboard` },
  });
  expect(link.error).toBeNull();
  const hashedToken = link.data.properties?.hashed_token;
  expect(hashedToken).toBeTruthy();
  await page.goto(`${BASE}/auth/callback?token_hash=${encodeURIComponent(hashedToken!)}&type=signup&next=/dashboard`);
  await page.waitForURL((url) => url.pathname === "/dashboard");

  await expect(page.getByRole("heading", { name: /Welcome back, E2E\./ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Activate filmmaker profile" }).first()).toBeVisible();

  // The account is verified and the database trigger created a member profile.
  const { data: confirmed } = await admin.auth.admin.getUserById(filmmakerUserId);
  expect(confirmed.user?.email_confirmed_at).toBeTruthy();
  const { data: profileBefore } = await admin.from("profiles").select("username, role").eq("id", filmmakerUserId).single();
  expect(profileBefore?.role).toBe("member");
  filmmakerUsername = profileBefore!.username as string;

  // Sign out via the account menu.
  await page.getByRole("button", { name: "Account menu for E2E Director" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();

  // 3) Sign in with email + password.
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);
  await expect(page.getByRole("heading", { name: /Welcome back, E2E\./ })).toBeVisible();

  // 4) Edit profile.
  await page.goto("/dashboard/settings");
  await page.locator("#displayName").fill("E2E Director");
  await page.locator("#bio").fill("Independent filmmaker testing the Indie Society platform end to end.");
  await page.locator("#location").fill("Glasgow, United Kingdom");
  await page.locator("#websiteUrl").fill("https://example.com/e2e-director");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile updated.")).toBeVisible();

  const { data: profileAfter } = await admin
    .from("profiles")
    .select("display_name, bio, location, website_url")
    .eq("id", filmmakerUserId)
    .single();
  expect(profileAfter).toMatchObject({
    display_name: "E2E Director",
    bio: "Independent filmmaker testing the Indie Society platform end to end.",
    location: "Glasgow, United Kingdom",
    website_url: "https://example.com/e2e-director",
  });

  // 5) Sign out and confirm the session is gone, then sign in again.
  await page.getByRole("button", { name: "Account menu for E2E Director" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);
  await expect(page.getByRole("heading", { name: /Welcome back, E2E\./ })).toBeVisible();
});

test("Workflow B — filmmaker onboarding", async ({ page }) => {
  // Continue in the browser as the filmmaker registered in Workflow A.
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);

  await page.goto("/dashboard/filmmaker");
  await expect(page.getByRole("heading", { name: "Become a filmmaker on Indie Society" })).toBeVisible();
  await page.locator("#professionalName").fill("E2E Director Studio");
  await page.locator("#biography").fill(
    "Glasgow-based short film director working with practical light, long silences and non-professional casts.",
  );
  await page.locator("#publicLocation").fill("Glasgow, UK");
  await page.locator("#websiteUrl").fill("https://example.com/e2e-director");
  await page.getByRole("button", { name: "Activate filmmaker profile" }).click();
  await expect(page.getByText("Filmmaker profile saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your filmmaker profile" })).toBeVisible();

  const { data: profile } = await admin.from("profiles").select("role").eq("id", filmmakerUserId).single();
  expect(profile?.role).toBe("filmmaker");
  const { data: filmmakerProfile } = await admin
    .from("filmmaker_profiles")
    .select("professional_name, biography")
    .eq("user_id", filmmakerUserId)
    .single();
  expect(filmmakerProfile?.professional_name).toBe("E2E Director Studio");

  // Public filmmaker page exists.
  await page.goto(`/filmmakers/${filmmakerUsername}`);
  await expect(page.getByRole("heading", { name: "E2E Director Studio" })).toBeVisible();
  await expect(page.getByText("Glasgow-based short film director")).toBeVisible();
  await expect(page.getByText("No published films yet")).toBeVisible();

  // Dashboard now shows filmmaker actions.
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: "Submit a project" }).first()).toBeVisible();
});

test("Workflow C — film submission with uploads, draft persistence, resume and submit", async ({ page }) => {
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);

  await page.goto("/submit");
  await expect(page.getByRole("heading", { name: "What type of project are you submitting?" })).toBeVisible();
  await page.getByRole("link", { name: "Submit a film", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Submit a film" })).toBeVisible();
  await expect(page.getByText("YouTube distribution permission is required to submit").first()).toBeVisible();

  // The Human-Created Film Policy is displayed before the filmmaker begins.
  await expect(page.getByRole("heading", { name: "Human-Created Film Policy" }).first()).toBeVisible();
  await expect(page.getByText(HUMAN_CREATED_FILM_POLICY_STATEMENT).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Read the full policy and examples/ })).toBeVisible();

  // Step 1 — basic information.
  await page.getByLabel("Film title").fill(FILM_TITLE);
  await page.getByLabel("Short tagline").fill("One last winter. One last screening.");
  await page.getByLabel("Synopsis").fill(FILM_SYNOPSIS);
  await page.getByLabel("Release year").fill("2027");
  await page.getByLabel("Runtime (minutes)").fill("14");
  await page.getByLabel("Primary genre").selectOption({ label: "Drama" });
  await page.locator("label").filter({ hasText: /^Comedy$/ }).click();
  await page.getByLabel("Country of production").fill("United Kingdom");
  await page.getByLabel("Primary language").fill("English");

  // Validation prevents skipping incomplete steps.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Credits" })).toBeVisible();

  // A filmmaker may jump to artwork before entering a director. The upload
  // must create a draft and retain its URL instead of requiring a prior save.
  await page.getByRole("button", { name: "3 Media & links" }).click();
  await page.locator("#posterFile").setInputFiles(path.join(FIXTURES, "poster.png"));
  await expect(page.getByText(/Poster uploaded/)).toBeVisible({ timeout: 30_000 });
  await page.waitForURL(/\/submit\/[0-9a-f-]{36}$/);
  const artworkDraftUrl = page.url();
  await page.getByRole("button", { name: "2 Credits" }).click();

  // Step 2 — credits.
  await page.getByRole("textbox", { name: "Director 1" }).fill("E2E Director");
  await page.getByRole("button", { name: /Add writer/i }).click();
  await page.getByRole("textbox", { name: "Writer 1" }).fill("Writer One");
  await page.getByRole("button", { name: /Add cast/i }).click();
  await page.getByRole("textbox", { name: "Cast 1" }).fill("Lead Performer");
  await page.locator("#productionCompany").fill("E2E Pictures");
  await page.locator("#releaseInfo").fill("Premiered at a regional short film night, 2025");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3 — media & links.
  await expect(page.getByRole("heading", { name: "Media & links" })).toBeVisible();
  await expect(page.getByText(/Poster uploaded/)).toBeVisible();
  await expect(page).toHaveURL(artworkDraftUrl);

  await page.locator("#stillFile").setInputFiles(path.join(FIXTURES, "still-1.png"));
  await expect(page.getByText("1/8 added")).toBeVisible({ timeout: 30_000 });
  await page.locator("#stillFile").setInputFiles(path.join(FIXTURES, "still-2.png"));
  await expect(page.getByText("2/8 added")).toBeVisible({ timeout: 30_000 });

  await page.getByLabel("Alt text (describe the image)").first().fill("A figure on an empty platform at dusk");
  await page.locator("#viewingUrl").fill(VIEWING_URL);
  await page.locator("#trailerUrl").fill(TRAILER_URL);
  await page.locator("#officialWebsiteUrl").fill("https://example.com/e2e-film");

  // Save draft — persists artwork and credits on the same record.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved at/)).toBeVisible();
  await page.waitForURL(/\/submit\/[0-9a-f-]{36}$/);
  filmId = page.url().match(/\/submit\/([0-9a-f-]{36})$/)?.[1] ?? "";
  expect(filmId).toBeTruthy();

  const { data: savedDraft } = await admin
    .from("films")
    .select("id, moderation_status, publication_status, poster_path, title")
    .eq("id", filmId)
    .single();
  expect(savedDraft).toMatchObject({ moderation_status: "draft", publication_status: "unpublished", title: FILM_TITLE });
  expect(savedDraft?.poster_path).toContain(`${filmmakerUserId}/${filmId}/`);

  // Uploaded artwork is private: the public storage URL must not resolve.
  const env = loadEnv();
  const publicAttempt = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/submission-media/${savedDraft!.poster_path}`);
  expect(publicAttempt.status).toBeGreaterThanOrEqual(400);

  // Reload the app and confirm the draft is restored from the database.
  await page.reload();
  await expect(page.getByLabel("Film title")).toHaveValue(FILM_TITLE);
  await page.getByRole("button", { name: /Media & links/ }).click();
  await expect(page.getByText(/Poster uploaded/)).toBeVisible();
  await expect(page.getByText("2/8 added")).toBeVisible();
  await expect(page.getByLabel("Alt text (describe the image)").first()).toHaveValue(
    "A figure on an empty platform at dusk",
  );

  // Resume from the dashboard list.
  await page.goto("/dashboard/films");
  await expect(page.getByRole("link", { name: FILM_TITLE, exact: true })).toBeVisible();
  await expect(page.getByText("Continue editing")).toBeVisible();
  await page.getByRole("link", { name: "Continue editing" }).click();
  await page.waitForURL(new RegExp(`/submit/${filmId}$`));

  // Step 4 — declarations.
  await page.getByRole("button", { name: /Declarations/ }).click();
  await expect(page.getByRole("heading", { name: "Rights & content declarations" })).toBeVisible();
  await page.getByRole("checkbox", { name: /This film is my original work/ }).check();
  await page.getByRole("checkbox", { name: /I have permission to use the poster/ }).check();
  await page.getByRole("checkbox", { name: /Contains sensitive subject matter/ }).check();

  await expect(page.getByText(AI_VISUAL_USE_QUESTION).first()).toBeVisible();
  const minorOption = page.getByRole("radio", { name: /Yes, for minor supporting elements/ });
  const noOption = page.getByRole("radio", { name: /^No\./ });
  // The AI-use disclosure is never preselected and must be answered.
  await expect(noOption).not.toBeChecked();
  await expect(minorOption).not.toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(AI_VISUAL_USE_REQUIRED_ERROR).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rights & content declarations" })).toBeVisible();

  // Selecting minor supporting AI is allowed, prompts for an optional explanation,
  // and does not automatically block submission or approval.
  await minorOption.check();
  await expect(page.locator("#aiVisualUseExplanation")).toBeVisible();
  await page
    .locator("#aiVisualUseExplanation")
    .fill("AI-assisted cleanup on two background plates; all principal animation is hand-made.");
  await page.locator("#creativeProcessNotes").fill(CREATIVE_NOTES);
  await page.getByRole("checkbox", { name: "Music and soundtrack rights are owned or licensed." }).check();
  await page.getByRole("checkbox", { name: "All footage and visual material is original or cleared for this use." }).check();
  await page.getByRole("checkbox", { name: "Poster, backdrop and thumbnail artwork is owned or licensed." }).check();
  await page.getByRole("checkbox", { name: "Performer and cast permissions are in place." }).check();
  await page.getByRole("checkbox", { name: "Other third-party material (if any) is cleared or disclosed." }).check();
  await page.getByRole("checkbox", { name: /I have read and agree to the Indie Society YouTube Distribution Agreement/ }).check();
  await page.getByRole("checkbox", { name: /I confirm that I own or control the rights necessary to grant this permission/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 5 — review and submit.
  await expect(page.getByRole("heading", { name: "Review & submit" })).toBeVisible();
  await expect(page.getByText(FILM_TITLE).first()).toBeVisible();
  await expect(page.getByText("E2E Director").first()).toBeVisible();
  await expect(page.getByText("Generative AI used for visual elements").first()).toBeVisible();
  await expect(page.getByText("Yes, for minor supporting elements.").first()).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("Confirm that you have read and agree to the submission guidelines.")).toBeVisible();

  await page.getByRole("checkbox", { name: /I have read and agree to the/ }).check();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForURL(new RegExp(`/dashboard/films/${filmId}\\?submitted=1$`));
  await expect(page.getByText("Submitted for review.")).toBeVisible();
  await expect(page.getByText("Pending review").first()).toBeVisible();

  const { data: submitted } = await admin
    .from("films")
    .select("moderation_status, publication_status, slug, submitted_at, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, creative_process_notes")
    .eq("id", filmId)
    .single();
  expect(submitted).toMatchObject({
    moderation_status: "pending_review",
    publication_status: "unpublished",
    ai_visual_use: "minor_supporting",
    ai_visual_use_explanation: "AI-assisted cleanup on two background plates; all principal animation is hand-made.",
    creative_process_notes: CREATIVE_NOTES,
  });
  expect(submitted?.ai_policy_version).toBeTruthy();
  expect(submitted?.ai_confirmed_at).toBeTruthy();
  expect(submitted?.slug).toBeTruthy();
  filmSlug = submitted!.slug as string;
});

test("Workflow D — moderation: request changes, feedback visibility, resubmit, approve, publish", async ({ page, browser }) => {
  const mod = await newSignedInContext(browser, moderatorUser.email, moderatorUser.password);
  const modPage = mod.page;

  // Moderator dashboard shows real counts.
  await modPage.goto("/admin");
  await expect(modPage.getByRole("heading", { name: "Staff workspace", exact: true })).toBeVisible();
  await expect(modPage.getByText("Pending submissions").first()).toBeVisible();

  // Pending queue contains the new submission.
  await modPage.goto("/admin/submissions");
  await expect(modPage.getByRole("link", { name: FILM_TITLE }).first()).toBeVisible();
  await modPage.getByRole("link", { name: FILM_TITLE }).first().click();
  await modPage.waitForURL(new RegExp(`/admin/submissions/${filmId}$`));
  await expect(modPage.getByRole("heading", { name: FILM_TITLE })).toBeVisible();

  // Private media is shown via authorised signed URLs and actually loads.
  const signedImages = modPage.locator('img[src*="/storage/v1/object/sign/submission-media/"]');
  await expect(signedImages.first()).toBeVisible();
  expect(await signedImages.count()).toBeGreaterThanOrEqual(3);
  await expect
    .poll(async () => signedImages.first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 20_000 })
    .toBe(true);

  // The review page shows the Human-Created Film Policy disclosure, policy version and notes.
  await expect(modPage.getByText("Human-Created Film Policy disclosure").first()).toBeVisible();
  await expect(modPage.getByText("Yes, for minor supporting elements.").first()).toBeVisible();
  await expect(modPage.getByText("AI-assisted cleanup on two background plates").first()).toBeVisible();
  await expect(modPage.getByText(CREATIVE_NOTES).first()).toBeVisible();
  await expect(modPage.getByText("Policy version").first()).toBeVisible();

  // The moderation decision form offers the updated AI violation category.
  await modPage.getByRole("radio", { name: /Reject/ }).check();
  const categorySelect = modPage.locator("#violationCategory");
  await expect(categorySelect).toBeVisible();
  await expect(categorySelect.locator('option[value="ai_generated_visuals"]')).toHaveText(
    "Primarily or substantially AI-generated visuals",
  );
  await categorySelect.selectOption("ai_generated_visuals");
  await expect(modPage.getByText(/not eligible for publication under the Human-Created Film/)).toBeVisible();

  // Request changes (with private note).
  await modPage.getByRole("radio", { name: /Request changes/ }).check();
  await modPage.locator("#filmmakerFeedback").fill("Please expand the synopsis slightly and confirm the viewing link is public.");
  await modPage.locator("#privateNotes").fill(PRIVATE_NOTE);
  await modPage.locator("#reason").fill("Needs a clearer synopsis");
  await modPage.getByRole("button", { name: "Record decision" }).click();
  await expect(modPage.getByRole("heading", { name: "Current state" })).toBeVisible();

  const { data: changesRow } = await admin.from("films").select("moderation_status").eq("id", filmId).single();
  expect(changesRow?.moderation_status).toBe("changes_requested");

  // Re-open the review page to verify the disclosure panel and the updated AI violation category option.
  await modPage.goto(`/admin/submissions/${filmId}`);
  await expect(modPage.getByText("Human-Created Film Policy disclosure").first()).toBeVisible();
  await expect(modPage.getByText("Yes, for minor supporting elements.").first()).toBeVisible();
  await expect(modPage.getByText(CREATIVE_NOTES).first()).toBeVisible();
  // The decision form is not shown once the film is no longer pending; verify the history
  // and continue the workflow on the pending state after the filmmaker resubmits.

  // Filmmaker sees notification + feedback, but never the private note.
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);
  await page.goto("/dashboard/notifications");
  await expect(page.getByText("Changes requested").first()).toBeVisible();
  await expect(page.getByText(/Please expand the synopsis slightly/).first()).toBeVisible();

  await page.goto(`/dashboard/films/${filmId}`);
  await expect(page.getByText("Please expand the synopsis slightly and confirm the viewing link is public.").first()).toBeVisible();
  expect(await page.content()).not.toContain(PRIVATE_NOTE);
  await expect(page.getByText("Changes requested").first()).toBeVisible();

  // Edit and resubmit.
  await page.getByRole("link", { name: "Edit submission" }).click();
  await page.waitForURL(new RegExp(`/submit/${filmId}$`));
  await page.getByLabel("Synopsis").fill(UPDATED_SYNOPSIS);
  await page.getByRole("button", { name: /Review & submit/ }).click();
  await page.getByRole("checkbox", { name: /I have read and agree to the/ }).check();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForURL(new RegExp(`/dashboard/films/${filmId}\\?submitted=1$`));
  const { data: resubmitted } = await admin.from("films").select("moderation_status").eq("id", filmId).single();
  expect(resubmitted?.moderation_status).toBe("pending_review");

  // Moderator approves, then publishes.
  await modPage.goto(`/admin/submissions/${filmId}`);
  await modPage.getByRole("radio", { name: /^Approve/ }).check();
  await modPage.locator("#filmmakerFeedback").fill("Approved after changes. Lovely atmosphere.");
  await modPage.locator("#privateNotes").fill("Second pass: approved.");
  await modPage.getByRole("button", { name: "Record decision" }).click();
  await expect(modPage.getByRole("heading", { name: "Current state" })).toBeVisible();
  const { data: approvedRow } = await admin.from("films").select("moderation_status, publication_status").eq("id", filmId).single();
  expect(approvedRow).toMatchObject({ moderation_status: "approved", publication_status: "unpublished" });

  // Still not public after approval alone.
  const anon = createAnonClient();
  const { data: beforePublish } = await anon.from("published_films").select("id").eq("id", filmId);
  expect(beforePublish ?? []).toHaveLength(0);

  await modPage.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(modPage.getByText(/is now live in the public catalogue/)).toBeVisible();
  const { data: publishedRow } = await admin
    .from("films")
    .select("publication_status, poster_public_path, is_featured")
    .eq("id", filmId)
    .single();
  expect(publishedRow?.publication_status).toBe("published");
  expect(publishedRow?.poster_public_path).toBeTruthy();

  // Public poster copy is served from the public bucket.
  const env = loadEnv();
  const publicPoster = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/film-posters/${publishedRow!.poster_public_path}`);
  expect(publicPoster.status).toBe(200);
  expect(publicPoster.headers.get("content-type")).toContain("image");

  // The film now appears in anonymous catalogue queries.
  const { data: afterPublish } = await anon.from("published_films").select("id, title").eq("id", filmId);
  expect(afterPublish).toHaveLength(1);
});

test("Policy — moderator rejects substantial AI-generated visuals with a recorded category", async ({ page, browser }) => {
  // Provision a pending submission in the queue for the E2E filmmaker.
  const slug = `ai-policy-e2e-${STAMP}`;
  const nowIso = new Date().toISOString();
  const { data: film, error: filmError } = await admin
    .from("films")
    .insert({
      owner_id: filmmakerUserId,
      title: POLICY_FILM_TITLE,
      synopsis: "A test submission used to verify the Human-Created Film Policy violation category.",
      release_year: 2026,
      runtime_minutes: 6,
      country: "United Kingdom",
      language: "English",
      primary_genre_id: dramaGenreId,
      poster_path: `${filmmakerUserId}/ai-policy-e2e/poster.png`,
      is_original_work: true,
      has_artwork_permission: true,
      ai_visual_use: "substantial",
      ai_visual_use_explanation: "AI-generated backgrounds make up most of the film's visual identity.",
      creative_process_notes: "Human editing pass over generated background imagery.",
      moderation_status: "pending_review",
      publication_status: "unpublished",
      slug,
      submitted_at: nowIso,
      guidelines_accepted_at: nowIso,
    })
    .select("id, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at")
    .single();
  expect(filmError).toBeNull();
  expect(film?.ai_visual_use).toBe("substantial");
  expect(film?.ai_visual_use_explanation).toContain("AI-generated backgrounds");
  expect(film?.ai_policy_version).toBeTruthy();
  expect(film?.ai_confirmed_at).toBeTruthy();
  const policyFilmId = film!.id as string;
  const { error: genreError } = await admin.from("film_genres").insert({ film_id: policyFilmId, genre_id: dramaGenreId });
  expect(genreError).toBeNull();
  const { error: creditError } = await admin
    .from("credits")
    .insert({ film_id: policyFilmId, person_name: "E2E Director", credit_type: "director", display_order: 0 });
  expect(creditError).toBeNull();

  // The reviewer sees the substantial AI disclosure and notes, then rejects with the policy category.
  const mod = await newSignedInContext(browser, moderatorUser.email, moderatorUser.password);
  await mod.page.goto(`/admin/submissions/${policyFilmId}`);
  await expect(mod.page.getByRole("heading", { name: POLICY_FILM_TITLE })).toBeVisible();
  await expect(mod.page.getByText("Yes, for substantial visual content.").first()).toBeVisible();
  await expect(mod.page.getByText("AI-generated backgrounds make up most of the film's visual identity.").first()).toBeVisible();
  await expect(mod.page.getByText("Human editing pass over generated background imagery.").first()).toBeVisible();
  await mod.page.getByRole("radio", { name: /^Reject/ }).check();
  await mod.page.locator("#violationCategory").selectOption("ai_generated_visuals");
  await mod.page.locator("#filmmakerFeedback").fill(POLICY_FILM_FEEDBACK);
  await mod.page
    .locator("#privateNotes")
    .fill("Internal: automated detector score was not used; human review of supplied stills.");
  await mod.page.locator("#reason").fill("Human-Created Film Policy violation");
  await mod.page.getByRole("button", { name: "Record decision" }).click();
  // Hosted Supabase RPC + RSC refresh can occasionally exceed the default expect timeout.
  await expect(mod.page.getByRole("heading", { name: "Current state" })).toBeVisible({ timeout: 30_000 });
  await expect(mod.page.getByText("Primarily or substantially AI-generated visuals").first()).toBeVisible();

  const { data: rejected } = await admin
    .from("films")
    .select("moderation_status, publication_status, approved_at")
    .eq("id", policyFilmId)
    .single();
  expect(rejected).toMatchObject({ moderation_status: "rejected", publication_status: "unpublished", approved_at: null });
  const { data: review } = await admin
    .from("moderation_reviews")
    .select("decision, violation_category, private_notes")
    .eq("film_id", policyFilmId)
    .single();
  expect(review?.decision).toBe("rejected");
  expect(review?.violation_category).toBe("ai_generated_visuals");
  const { data: audit } = await admin
    .from("moderation_audit_logs")
    .select("action, metadata")
    .eq("film_id", policyFilmId)
    .eq("action", "rejected")
    .single();
  expect(audit?.metadata).toMatchObject({
    violation_category: "ai_generated_visuals",
    ai_visual_use: "substantial",
  });

  // The filmmaker sees the decision, category label and feedback — never the private note.
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);
  await page.goto("/dashboard/notifications");
  await expect(page.getByText("Submission rejected").first()).toBeVisible();
  await expect(page.getByText(/Human-Created Film Policy/).first()).toBeVisible();
  await page.goto(`/dashboard/films/${policyFilmId}`);
  await expect(page.getByText("Primarily or substantially AI-generated visuals").first()).toBeVisible();
  await expect(page.getByText(POLICY_FILM_FEEDBACK).first()).toBeVisible();
  expect(await page.content()).not.toContain("automated detector score was not used");

  // Rejected and unpublished films are not publicly reachable.
  const publicResponse = await fetch(`${BASE}/films/${slug}`);
  expect(publicResponse.status).toBe(404);
});

test("Workflow E — discovery, filmmaker profile, watchlist and reporting", async ({ page, browser }) => {
  const env = loadEnv();

  // Official policy statements are published on the About and Submission Guidelines pages.
  await page.goto("/about");
  await expect(page.getByText(HUMAN_CREATED_FILM_POLICY_STATEMENT).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /submission guidelines/i }).first()).toBeVisible();
  await page.goto("/submission-guidelines");
  await expect(page.getByRole("heading", { name: "Human-Created Film Policy", level: 2 })).toBeVisible();
  await expect(page.getByText(HUMAN_CREATED_FILM_POLICY_STATEMENT).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Allowed", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not accepted", exact: true })).toBeVisible();
  await expect(page.getByText("AI-assisted editing, restoration, or cleanup")).toBeVisible();
  await expect(page.getByText(AI_VISUAL_USE_QUESTION).first()).toBeVisible();
  await expect(page.getByText("Minor AI assistance does not automatically prevent approval.").first()).toBeVisible();
  await expect(page.getByText("Submission disclosure").first()).toBeVisible();

  // Filmmaker page: public film page, trailer embed, stills and related metadata.
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);
  await page.goto(`/films/${filmSlug}`);
  await expect(page.getByRole("heading", { name: FILM_TITLE, level: 1 })).toBeVisible();
  await expect(page.getByText(UPDATED_SYNOPSIS)).toBeVisible();
  await expect(page.getByText("Writer One").first()).toBeVisible();
  await expect(page.getByText("Lead Performer").first()).toBeVisible();
  // Viewing video is embedded on the film page (no redirect needed to watch).
  const watchLink = page.getByRole("link", { name: `Watch ${FILM_TITLE} on this page` }).first();
  await expect(watchLink).toHaveAttribute("href", "#watch-film");
  await expect(page.locator("#watch-film")).toBeVisible();
  await expect(page.locator("#watch-film")).toContainText("Plays right here on Indie Society");
  const playFilmButton = page.getByRole("button", { name: `Play ${FILM_TITLE} on this page` });
  await expect(playFilmButton).toBeVisible();
  // Nothing is requested from the video provider until the viewer presses play.
  expect(await page.locator('iframe[title*="watch film"]').count()).toBe(0);
  await playFilmButton.click();
  const filmFrame = page.locator(`iframe[title="${FILM_TITLE} — watch film"]`);
  await expect(filmFrame).toBeVisible();
  expect(await filmFrame.getAttribute("src")).toBe("https://player.vimeo.com/video/76979871?autoplay=1&dnt=1");
  await expect(page.getByRole("link", { name: /Official website/ }).first()).toHaveAttribute("href", "https://example.com/e2e-film");

  // Poster and stills load as real images.
  const posterImg = page.locator(`img[alt="${FILM_TITLE} poster"]`).first();
  await expect(posterImg).toBeVisible();
  await expect.poll(async () => posterImg.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 20_000 }).toBe(true);
  const stillImgs = page.locator('figure img[alt="A figure on an empty platform at dusk"]');
  await expect(stillImgs).toHaveCount(1);
  await expect.poll(async () => stillImgs.first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 20_000 }).toBe(true);

  // Safe trailer embed dialog — embedded in-page, closes with Escape.
  await page.getByRole("button", { name: /Watch trailer/ }).click();
  const iframe = page.locator('iframe[title*="trailer"]');
  await expect(iframe).toBeVisible();
  expect(await iframe.getAttribute("src")).toContain("youtube-nocookie.com/embed/");
  await page.keyboard.press("Escape");
  await expect(iframe).toBeHidden();

  // Metadata + canonical + JSON-LD.
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/films/${filmSlug}$`));
  const jsonLd = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(jsonLd).toContain('"@type":"Movie"');
  expect(jsonLd).toContain('"@type":"VideoObject"');
  expect(jsonLd).toContain("player.vimeo.com/video/76979871");

  // Filmmaker profile navigation.
  await page.getByRole("link", { name: "View filmmaker profile" }).click();
  await page.waitForURL(new RegExp(`/filmmakers/${filmmakerUsername}$`));
  await expect(page.getByRole("heading", { name: "E2E Director Studio", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: FILM_TITLE }).first()).toBeVisible();
  await expect(page.getByText("Published films (1)")).toBeVisible();

  // Admin features the film and sets the homepage spotlight.
  const adminCtx = await newSignedInContext(browser, adminUser.email, adminUser.password);
  const adminPage = adminCtx.page;
  await adminPage.goto("/admin/films");
  const filmCard = adminPage.locator("li", { hasText: FILM_TITLE }).first();
  await expect(filmCard).toBeVisible();
  await filmCard.getByRole("checkbox").check();
  await filmCard.getByPlaceholder("Order").fill("1");
  await filmCard.getByRole("button", { name: "Save placement" }).click();
  await expect(filmCard.getByText("Featured placement updated.")).toBeVisible();
  const { data: featuredRow } = await admin.from("films").select("is_featured, featured_order").eq("id", filmId).single();
  expect(featuredRow).toMatchObject({ is_featured: true, featured_order: 1 });

  await adminPage.goto("/admin/users");
  await adminPage.locator("#spotlight-user").selectOption(filmmakerUserId);
  await adminPage.getByRole("button", { name: "Save spotlight" }).click();
  await expect(adminPage.getByText("Homepage filmmaker spotlight updated.")).toBeVisible();

  // Anonymous discovery journey in a fresh context.
  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(publicCtx);
  const publicPage = await publicCtx.newPage();

  await publicPage.goto("/");
  await expect(publicPage.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: "Featured Films" })).toBeVisible();
  await expect(publicPage.getByRole("link", { name: new RegExp(FILM_TITLE) }).first()).toBeVisible();
  await expect(publicPage.getByText("Official Selection").first()).toBeVisible();
  await expect(publicPage.getByText("E2E Director Studio").first()).toBeVisible();
  await expect(publicPage.getByRole("link", { name: "View filmmaker profile" })).toBeVisible();

  // Search + genre filter on /films.
  await publicPage.goto("/films");
  await publicPage
    .getByLabel("Search films by title, director, cast, synopsis, country or language")
    .fill(FILM_TITLE);
  await publicPage.getByRole("button", { name: "Apply filters" }).click();
  await publicPage.waitForURL(/\/films\?q=/);
  await expect(publicPage.getByRole("link", { name: new RegExp(FILM_TITLE) }).first()).toBeVisible();
  await expect(publicPage.getByText("Showing 1 of 1 film")).toBeVisible();

  await publicPage.goto("/films");
  await publicPage.getByRole("link", { name: "Drama", exact: true }).first().click();
  await publicPage.waitForURL(/\/films\?genre=drama/);
  await expect(publicPage.getByRole("link", { name: new RegExp(FILM_TITLE) }).first()).toBeVisible();

  // Search by filmmaker name.
  await publicPage.goto("/films?q=E2E+Director");
  await expect(publicPage.getByRole("link", { name: new RegExp(FILM_TITLE) }).first()).toBeVisible();

  // Open film from catalogue card.
  await publicPage.getByRole("link", { name: new RegExp(FILM_TITLE) }).first().click();
  await publicPage.waitForURL(new RegExp(`/films/${filmSlug}$`));

  // Anonymous "Save" guides to login.
  const anonSave = publicPage.getByRole("link", { name: /Sign in to save this film/ });
  await expect(anonSave).toBeVisible();
  await anonSave.click();
  await publicPage.waitForURL((url) => url.pathname === "/login");
  expect(publicPage.url()).toContain(`next=%2Ffilms%2F${filmSlug}`);

  // Direct MP4 viewing links also play in-page with the native <video> element.
  await admin.from("films").update({ viewing_url: "https://cdn.example.com/films/solstice.mp4" }).eq("id", filmId);
  const directPage = await publicCtx.newPage();
  await directPage.goto(`/films/${filmSlug}`);
  await expect(directPage.locator("video")).toBeVisible();
  await expect(directPage.locator("video source")).toHaveAttribute(
    "src",
    "https://cdn.example.com/films/solstice.mp4",
  );
  await expect(directPage.locator("#watch-film")).toContainText("streamed directly from the filmmaker's MP4 file on cdn.example.com");
  await expect(directPage.getByRole("link", { name: `Watch ${FILM_TITLE} on this page` }).first()).toHaveAttribute("href", "#watch-film");
  await directPage.close();
  await admin.from("films").update({ viewing_url: VIEWING_URL }).eq("id", filmId);

  // Member saves to watchlist, then removes it.
  const memberCtx = await newSignedInContext(browser, memberE.email, memberE.password);
  const memberPage = memberCtx.page;
  await memberPage.goto(`/films/${filmSlug}`);
  await memberPage.getByRole("button", { name: "Save to watchlist" }).click();
  await expect(memberPage.getByRole("button", { name: "Remove from watchlist" })).toBeVisible();
  await memberPage.goto("/dashboard/watchlist");
  await expect(memberPage.getByRole("link", { name: FILM_TITLE }).first()).toBeVisible();
  await memberPage.getByRole("button", { name: "Remove from watchlist" }).click();
  await expect(memberPage.getByText("Your watchlist is empty")).toBeVisible();

  // Member reports the film; moderator triages it.
  await memberPage.goto(`/films/${filmSlug}`);
  await memberPage.getByRole("button", { name: "Report", exact: true }).click();
  await expect(memberPage.getByRole("heading", { name: "Report this film" })).toBeVisible();
  await expect(memberPage.locator('#report-reason option[value="ai_generated_visuals"]')).toHaveText(
    "Suspected primarily/substantially AI-generated visuals",
  );
  await memberPage.locator("#report-reason").selectOption("ai_generated_visuals");
  await memberPage
    .locator("#report-details")
    .fill("End-to-end test report: the poster looks possibly generated; please ask for process notes.");
  await memberPage.getByRole("button", { name: "Send report" }).click();
  await expect(memberPage.getByText("Thank you. Your report has been sent privately")).toBeVisible();
  await memberPage.getByRole("button", { name: "Close", exact: true }).click();

  const { data: reportRow } = await admin
    .from("reports")
    .select("id, status, target_id")
    .eq("reporter_id", memberE.id)
    .eq("target_id", filmId)
    .single();
  expect(reportRow?.status).toBe("open");

  const mod = await newSignedInContext(browser, moderatorUser.email, moderatorUser.password);
  await mod.page.goto("/admin/reports");
  const reportCard = mod.page.locator("li", { hasText: "End-to-end test report" }).first();
  await expect(reportCard).toBeVisible();
  await expect(reportCard.getByText("Suspected primarily/substantially AI-generated visuals").first()).toBeVisible();
  await reportCard.locator('select[name="status"]').selectOption("under_review");
  await reportCard
    .locator('textarea[name="resolutionNotes"]')
    .fill("Human review: asking the filmmaker for clarification and creative process evidence.");
  await reportCard.getByRole("button", { name: "Update report" }).click();
  await expect(reportCard.getByText("Report updated and the reporter has been notified.")).toBeVisible();
  const { data: updatedReport } = await admin.from("reports").select("status, handled_by").eq("id", reportRow!.id).single();
  expect(updatedReport).toMatchObject({ status: "under_review", handled_by: moderatorUser.id });

  // Film stays published (no automatic removal) and reporter receives a notification.
  const pub = await fetch(`${BASE}/films/${filmSlug}`);
  expect(pub.status).toBe(200);
  await memberPage.goto("/dashboard/notifications");
  await expect(memberPage.getByText("Update on your report").first()).toBeVisible();

  // Sitemap includes the published film and excludes private areas.
  const sitemap = await fetch(`${BASE}/sitemap.xml`);
  expect(sitemap.status).toBe(200);
  const sitemapText = await sitemap.text();
  expect(sitemapText).toContain(`/films/${filmSlug}`);
  expect(sitemapText).not.toContain("/dashboard");
  expect(sitemapText).not.toContain("/admin");
  const robots = await (await fetch(`${BASE}/robots.txt`)).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("Disallow: /dashboard");

  // Private routes are noindex.
  await memberPage.goto("/dashboard");
  await expect(memberPage.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // 404 for unpublished/unknown films.
  const missing = await fetch(`${BASE}/films/does-not-exist-${STAMP}`);
  expect(missing.status).toBe(404);
  void env;
});

test("Phase 1.5 — public discovery UI, badges, notification preference and admin email outbox", async ({ browser }) => {
  // Public homepage now uses a real published film with real artwork and actions.
  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(publicCtx);
  const publicPage = await publicCtx.newPage();
  const cspViolations: string[] = [];
  publicPage.on("console", (message) => {
    if (/content security policy/i.test(message.text())) cspViolations.push(message.text());
  });

  await publicPage.goto("/");
  await expect(publicPage.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  await expect(publicPage.getByText("Independent cinema, considered").first()).toBeVisible();
  await expect(publicPage.getByText("Human-Created Film").first()).toBeVisible();
  await expect(publicPage.getByText("Official Selection").first()).toBeVisible();
  await expect(publicPage.getByRole("link", { name: /Watch film/ }).first()).toBeVisible();
  await expect(publicPage.getByRole("link", { name: /More info/ }).first()).toBeVisible();
  await expect(
    publicPage.getByRole("link", { name: "Sign in to save this film to your watchlist" }).first(),
  ).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: "Featured Films" })).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: "Recently Added", exact: true })).toBeVisible();
  // All published films are short in the small test catalogue, so the duplicate Short Films row is omitted.
  await expect(publicPage.getByRole("heading", { name: "Short Films" })).toHaveCount(0);
  await expect(publicPage.getByRole("heading", { name: "Drama films" })).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: "Staff Picks" })).toBeVisible();
  // Removed out-of-place "New on Indie Society" widget; new films live in the Recently Added row.
  await expect(publicPage.getByText("New on Indie Society")).toHaveCount(0);
  await expect(publicPage.getByRole("complementary", { name: "Community invitation" })).toHaveCount(0);
  // Verified Discord invite lives as a rail icon above the profile/account icon.
  const railDiscord = publicPage
    .locator('aside[aria-label="Desktop navigation"]')
    .getByRole("link", { name: "Join Indie Society on Discord (opens in a new tab)" });
  await expect(railDiscord).toHaveAttribute("href", "https://discord.gg/qPZKWvzjXE");
  await expect(railDiscord).toHaveAttribute("target", "_blank");
  await expect(railDiscord).toHaveAttribute("rel", "noopener noreferrer");
  await expect(railDiscord.locator("svg").first()).toBeVisible();
  await expect(railDiscord).toHaveAttribute("href", "https://discord.gg/qPZKWvzjXE");
  await railDiscord.hover();
  await expect(railDiscord.getByRole("tooltip")).toHaveText("Join our Discord");
  await expect(
    publicPage.getByRole("link", { name: "Join Indie Society on Discord (opens in a new tab)" }).last(),
  ).toBeVisible();
  const featuredRow = publicPage.getByRole("region", { name: "Featured Films films" });
  await expect(featuredRow).toBeVisible();
  await expect(publicPage.getByRole("button", { name: "Scroll Featured Films backward" })).toBeVisible();
  await expect(publicPage.getByRole("button", { name: "Scroll Featured Films forward" })).toBeVisible();
  // Before the second selection exists, one poster does not overflow: arrows disabled.
  await expect(publicPage.getByRole("button", { name: "Scroll Featured Films backward" })).toBeDisabled();
  await expect(publicPage.getByRole("button", { name: "Scroll Featured Films forward" })).toBeDisabled();

  // Desktop sidebar rail: accessible labelled navigation, verified links, tooltip on hover and gold active state.
  const rail = publicPage.locator('aside[aria-label="Desktop navigation"]');
  await expect(rail).toBeVisible();
  await expect(rail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Discover", exact: true })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Films A to Z", exact: true })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Filmmakers", exact: true })).toBeVisible();
  const libraryNav = publicPage.getByRole("navigation", { name: "Library navigation" });
  await expect(libraryNav.getByRole("link", { name: "Watchlist", exact: true })).toBeVisible();
  await expect(libraryNav.getByRole("link", { name: "Submit Project", exact: true })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Log in", exact: true })).toBeVisible();
  await rail.getByRole("link", { name: "Filmmakers", exact: true }).hover();
  await expect(rail.getByRole("link", { name: "Filmmakers", exact: true }).getByRole("tooltip")).toHaveText("Filmmakers");

  // Global upper search affordance routes into the existing catalogue query.
  const globalSearch = publicPage.getByRole("searchbox", { name: "Search films and filmmakers" });
  await expect(globalSearch).toBeVisible();
  await globalSearch.fill(FILM_TITLE);
  await globalSearch.press("Enter");
  await publicPage.waitForURL(/\/films\?q=/);
  await expect(publicPage.getByRole("link", { name: new RegExp(FILM_TITLE) }).first()).toBeVisible();
  await publicPage.goto("/");
  await rail.getByRole("link", { name: "Filmmakers", exact: true }).click();
  await publicPage.waitForURL(/\/filmmakers$/);
  await expect(publicPage.getByRole("heading", { level: 1, name: "Filmmakers" })).toBeVisible();
  await publicPage.goto("/films?sort=title_asc");
  await expect(rail.getByRole("link", { name: "Films A to Z", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Discover", exact: true })).not.toHaveAttribute("aria-current", "page");
  await expect(publicPage.getByRole("combobox", { name: "Sort results" })).toHaveValue("title_asc");
  await publicPage.goto("/");

  // A second real featured film enables selectable hero thumbnails and dots (no fake slides).
  const secondTitle = `Second Selection ${STAMP}`;
  const { data: secondFilm, error: secondFilmError } = await admin
    .from("films")
    .insert({
      owner_id: filmmakerUserId,
      title: secondTitle,
      synopsis: "A second real published test film used to exercise multi-slide hero selection.",
      release_year: 2024,
      runtime_minutes: 22,
      country: "United Kingdom",
      language: "English",
      primary_genre_id: dramaGenreId,
      is_original_work: true,
      has_artwork_permission: true,
      ai_visual_use: "none",
      creative_process_notes: "Practical 16mm photography, hand-cut titles, no generative tools.",
      moderation_status: "approved",
      publication_status: "published",
      approved_at: new Date().toISOString(),
      published_at: new Date().toISOString(),
      submitted_at: new Date().toISOString(),
      guidelines_accepted_at: new Date().toISOString(),
      slug: `e2e-second-selection-${STAMP}`,
      is_featured: true,
      featured_order: 2,
    })
    .select("id")
    .single();
  expect(secondFilmError).toBeNull();
  const { error: secondGenreError } = await admin
    .from("film_genres")
    .insert({ film_id: secondFilm!.id, genre_id: dramaGenreId });
  expect(secondGenreError).toBeNull();

  await publicPage.goto("/");
  await expect(publicPage.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  await expect(publicPage.getByRole("button", { name: `Show featured film thumbnail ${secondTitle}` })).toBeVisible();
  await expect(publicPage.getByRole("button", { name: `Show featured film ${secondTitle}` })).toBeVisible();
  await publicPage.getByRole("button", { name: `Show featured film thumbnail ${secondTitle}` }).click();
  await expect(publicPage.getByRole("heading", { level: 1, name: secondTitle })).toBeVisible();
  await expect(publicPage.getByRole("button", { name: `Show featured film thumbnail ${secondTitle}` })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    publicPage.getByRole("link", { name: "Sign in to save this film to your watchlist" }).first(),
  ).toBeVisible();
  await publicPage.getByRole("button", { name: `Show featured film ${FILM_TITLE}` }).click();
  await expect(publicPage.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  await admin.from("films").delete().eq("id", secondFilm!.id);
  await publicPage.reload();
  await expect(publicPage.getByRole("button", { name: `Show featured film thumbnail ${secondTitle}` })).toHaveCount(0);
  await expect(publicPage.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  expect(cspViolations).toEqual([]);

  await publicPage.goto(`/films/${filmSlug}`);
  await expect(publicPage.getByRole("heading", { level: 1, name: FILM_TITLE })).toBeVisible();
  await expect(publicPage.getByText("Official Selection").first()).toBeVisible();
  await expect(publicPage.getByText("Human-Created Film").first()).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: `Watch ${FILM_TITLE}` })).toBeVisible();
  const filmHtml = await (await publicPage.request.get(`/films/${filmSlug}`)).text();
  expect(filmHtml).toContain('"@type":"Movie"');
  expect(filmHtml).toContain(`"name":"${FILM_TITLE}"`);
  expect(filmHtml).not.toContain("ratingValue");
  expect(filmHtml).not.toContain("aggregateRating");
  expect(cspViolations).toEqual([]);

  // Filmmaker changes their email notification preference through the settings UI.
  // New accounts default to enabled, but the signup safety step earlier in this
  // test opted the synthetic account out; re-enable it before checking the UI.
  await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", filmmakerUserId);
  const filmmakerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(filmmakerCtx);
  const filmmakerPage = await filmmakerCtx.newPage();
  await signInThroughUi(filmmakerPage, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);
  await filmmakerPage.goto("/dashboard/settings");
  const emailPref = filmmakerPage.getByRole("checkbox", { name: /Email me about activity on Indie Society/ });
  await expect(emailPref).toBeChecked();
  await emailPref.uncheck();
  await filmmakerPage.getByRole("button", { name: "Save profile" }).click();
  await expect(filmmakerPage.getByText("Profile updated.")).toBeVisible();
  const { data: optedOutProfile } = await admin
    .from("profiles")
    .select("email_notifications_enabled")
    .eq("id", filmmakerUserId)
    .single();
  expect(optedOutProfile?.email_notifications_enabled).toBe(false);

  await filmmakerPage.reload();
  await expect(filmmakerPage.getByRole("checkbox", { name: /Email me about activity on Indie Society/ })).not.toBeChecked();
  await filmmakerPage.getByRole("checkbox", { name: /Email me about activity on Indie Society/ }).check();
  await filmmakerPage.getByRole("button", { name: "Save profile" }).click();
  await expect(filmmakerPage.getByText("Profile updated.")).toBeVisible();
  const { data: optedInProfile } = await admin
    .from("profiles")
    .select("email_notifications_enabled")
    .eq("id", filmmakerUserId)
    .single();
  expect(optedInProfile?.email_notifications_enabled).toBe(true);

  // A dedicated synthetic account on a non-reserved domain exercises the
  // transactional outbox trigger; the main E2E account stays on the reserved
  // `.test` domain so it can never queue provider-bound email.
  const outboxUser = await createTestUser(admin, "e2eoutbox", "member", {
    emailDomain: "indiesociety-mail.org",
  });
  createdUserIds.push(outboxUser.id);

  // While opted out, a new in-app notification does not enqueue an email.
  const optedOutTitle = `Email preference opted-out ${STAMP}`;
  const { data: optedOutNotification } = await admin
    .from("notifications")
    .insert({
      user_id: outboxUser.id,
      type: "submission_received",
      title: optedOutTitle,
      body: "Should not be emailed while the preference is off.",
      link_path: "/dashboard/notifications",
    })
    .select("id")
    .single();
  expect(optedOutNotification?.id).toBeTruthy();
  const { data: optedOutEmails } = await admin
    .from("email_outbox")
    .select("id")
    .eq("notification_id", optedOutNotification!.id);
  expect(optedOutEmails ?? []).toHaveLength(0);

  await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", outboxUser.id);

  // With email notifications enabled, the notification trigger snapshots one outbox row.
  const emailTitle = `Email preference test ${STAMP}`;
  const { data: emailNotification } = await admin
    .from("notifications")
    .insert({
      user_id: outboxUser.id,
      type: "submission_received",
      title: emailTitle,
      body: "This notification should produce one queued email snapshot.",
      link_path: "/dashboard/notifications",
    })
    .select("id")
    .single();
  const { data: queuedOutbox, error: queuedError } = await admin
    .from("email_outbox")
    .select("*")
    .eq("notification_id", emailNotification!.id)
    .single();
  expect(queuedError).toBeNull();
  expect(queuedOutbox).toMatchObject({
    user_id: outboxUser.id,
    recipient_email: outboxUser.email,
    status: "queued",
    title: emailTitle,
  });

  // Admin email delivery view masks recipients and can requeue a failed delivery.
  await admin.from("email_outbox").update({
    status: "failed",
    attempts: 4,
    last_error: "provider_500: simulated test delivery failure",
    locked_at: null,
  }).eq("id", queuedOutbox!.id);

  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(adminCtx);
  const adminPage = await adminCtx.newPage();
  await signInThroughUi(adminPage, adminUser.email, adminUser.password);
  await adminPage.goto("/admin/emails");
  await expect(adminPage.getByRole("heading", { name: "Email delivery" })).toBeVisible();
  const emailEnv = loadEnv();
  const providerConfigured = Boolean(emailEnv.RESEND_API_KEY && emailEnv.EMAIL_FROM);
  if (providerConfigured) {
    await expect(adminPage.getByText("Provider: Resend (configured)")).toBeVisible();
  } else {
    await expect(adminPage.getByText("Email provider not configured.")).toBeVisible();
  }
  await expect(adminPage.getByText("Worker authentication not configured.")).toHaveCount(0);
  const emailRow = adminPage.locator("tbody tr", { hasText: emailTitle }).first();
  await expect(emailRow).toBeVisible();
  await expect(emailRow).toContainText("simulated test delivery failure");
  await expect(emailRow).toContainText("failed");
  // Staff never see the full recipient address.
  await expect(adminPage.getByText(outboxUser.email)).toHaveCount(0);
  const adminEmailsHtml = await adminPage.content();
  expect(adminEmailsHtml).not.toContain(outboxUser.email);
  expect(adminEmailsHtml).not.toContain(FILMMAKER_EMAIL);
  expect(adminEmailsHtml).toContain("t******@indiesociety-mail.org");

  await emailRow.getByRole("button", { name: "Requeue" }).click();
  await expect(emailRow.getByRole("button", { name: "Requeued" })).toBeVisible();
  const { data: requeuedOutbox } = await admin
    .from("email_outbox")
    .select("status, attempts, last_error, sent_at")
    .eq("id", queuedOutbox!.id)
    .single();
  expect(requeuedOutbox).toMatchObject({ status: "queued", attempts: 0, last_error: null, sent_at: null });
  // Keep the requeued fixture away from any live scheduler until cleanup.
  await admin
    .from("email_outbox")
    .update({ next_attempt_at: new Date(Date.now() + 3_600_000).toISOString() })
    .eq("id", queuedOutbox!.id);
});

test("Workflow F — security boundaries in the browser and through the API", async ({ page, browser }) => {
  const memberCtx = await newSignedInContext(browser, memberE.email, memberE.password);
  const memberPage = memberCtx.page;

  // Another user's draft edit page is not accessible.
  await memberPage.goto(`/submit/${filmId}`);
  await expect(memberPage.getByRole("heading", { name: "This reel isn't in the archive." })).toBeVisible();

  // Members cannot open moderation tools.
  await memberPage.goto("/admin");
  await memberPage.waitForURL(/\/dashboard\?error=forbidden/);
  await expect(memberPage.getByText("You don't have access to that area.")).toBeVisible();

  // Members are guided to filmmaker onboarding instead of the submission form.
  await memberPage.goto("/submit");
  await expect(memberPage.getByText("Filmmakers only")).toBeVisible();
  await expect(memberPage.getByRole("link", { name: "Set up filmmaker profile" })).toBeVisible();

  // Anonymous visitors are redirected from protected areas.
  const anonCtx = await browser.newContext();
  contextsToClose.push(anonCtx);
  const anonPage = await anonCtx.newPage();
  await anonPage.goto("/dashboard");
  await anonPage.waitForURL(/\/login\?next=%2Fdashboard/);
  await expect(anonPage.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await anonPage.goto("/admin/submissions");
  await anonPage.waitForURL(/\/login\?next=/);

  // Non-staff cannot post reports anonymously.
  const anonClient = createAnonClient();
  const { error: anonReportError } = await anonClient.from("reports").insert({
    target_type: "film",
    target_id: filmId,
    reason: "other",
    details: "Anonymous report should fail",
  });
  expect(anonReportError).not.toBeNull();

  // Direct API attacks with a real member JWT.
  const attacker = createAnonClient();
  const { error: signInError } = await attacker.auth.signInWithPassword({ email: memberE.email, password: memberE.password });
  expect(signInError).toBeNull();

  const { data: filmBefore } = await admin.from("films").select("poster_path, slug, owner_id").eq("id", filmId).single();
  expect(filmBefore?.owner_id).toBe(filmmakerUserId);

  // 1) Unauthorized status change.
  const { data: statusAttack, error: statusAttackError } = await attacker
    .from("films")
    .update({ moderation_status: "rejected", publication_status: "unpublished" })
    .eq("id", filmId)
    .select("id");
  expect(statusAttackError !== null || (statusAttack ?? []).length === 0).toBe(true);

  // 2) Unauthorized role update on own profile.
  const { error: roleAttackError } = await attacker.from("profiles").update({ role: "admin" }).eq("id", memberE.id);
  expect(roleAttackError).not.toBeNull();
  const { data: roleAfter } = await admin.from("profiles").select("role").eq("id", memberE.id).single();
  expect(roleAfter?.role).toBe("member");

  // 3) Reading another filmmaker's private (unpublished) submission.
  const { data: privateDraft, error: privateDraftError } = await admin
    .from("films")
    .insert({
      owner_id: filmmakerUserId,
      title: `Private Draft ${STAMP}`,
      synopsis: "A private draft that other members and anonymous visitors must never be able to read.",
      moderation_status: "draft",
    })
    .select("id")
    .single();
  expect(privateDraftError).toBeNull();
  const { data: stolenDraft } = await attacker.from("films").select("id, title").eq("id", privateDraft!.id);
  expect(stolenDraft ?? []).toHaveLength(0);
  const { data: anonDraft } = await anonClient.from("films").select("id").eq("id", privateDraft!.id);
  expect(anonDraft ?? []).toHaveLength(0);
  const { data: ownerDraft } = await createAnonClient()
    .from("films")
    .select("id")
    .eq("id", privateDraft!.id);
  // (Fresh anonymous client is still anonymous — no access to the draft.)
  expect(ownerDraft ?? []).toHaveLength(0);
  const { data: stolenRevisions } = await attacker.from("film_revisions").select("id").eq("film_id", filmId);
  expect(stolenRevisions ?? []).toHaveLength(0);

  // 4) Inserting credits on another filmmaker's film.
  const { error: creditAttack } = await attacker
    .from("credits")
    .insert({ film_id: filmId, person_name: "Injected credit", credit_type: "director", display_order: 99 });
  expect(creditAttack).not.toBeNull();

  // 5) Calling privileged RPCs.
  const { error: moderateAttack } = await attacker.rpc("moderate_film", {
    p_film_id: filmId,
    p_decision: "rejected",
    p_private_notes: "hacked",
    p_filmmaker_feedback: "hacked",
    p_reason: "hacked",
  });
  expect(moderateAttack).not.toBeNull();
  const { error: publicationAttack } = await attacker.rpc("set_film_publication", {
    p_film_id: filmId,
    p_publish: false,
    p_poster_public_path: null,
    p_media_public: {},
  });
  expect(publicationAttack).not.toBeNull();
  const { error: adminAttack } = await attacker.rpc("admin_set_user_role", { p_user_id: memberE.id, p_role: "admin" });
  expect(adminAttack).not.toBeNull();

  // 6) Private storage object access.
  const { data: stolenMedia, error: mediaError } = await attacker.storage.from("submission-media").download(filmBefore!.poster_path as string);
  expect(mediaError).not.toBeNull();
  expect(stolenMedia).toBeNull();
  const env = loadEnv();
  const publicUrlAttempt = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/submission-media/${filmBefore!.poster_path}`);
  expect(publicUrlAttempt.status).toBeGreaterThanOrEqual(400);

  // 7) Private moderation notes.
  const { data: leakedReviews } = await attacker.from("moderation_reviews").select("*").eq("film_id", filmId);
  expect(leakedReviews ?? []).toHaveLength(0);
  const { data: leakedAudit } = await attacker.from("moderation_audit_logs").select("*").limit(5);
  expect(leakedAudit ?? []).toHaveLength(0);

  // 8) Film remains published and unchanged after all attempts.
  const { data: filmAfter } = await admin.from("films").select("moderation_status, publication_status, is_featured").eq("id", filmId).single();
  expect(filmAfter).toMatchObject({ moderation_status: "approved", publication_status: "published", is_featured: true });
  void page;
});

test("Phase 1.5 — security headers, CSP, health probe and authenticated email cron endpoint", async ({ page }) => {
  const response = await page.request.get("/");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  const csp = headers["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("'nonce-");
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("form-action 'self'");
  expect(csp).toContain("https://www.youtube-nocookie.com");
  expect(csp).toContain("https://player.vimeo.com");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
  expect(headers["x-powered-by"]).toBeUndefined();

  // Nonces must be unique per response.
  const second = await page.request.get("/");
  expect(second.headers()["content-security-policy"]).not.toBe(csp);

  // Public health probe exposes only coarse status, never secrets or credentials.
  const healthRes = await page.request.get("/api/health");
  expect(healthRes.status()).toBe(200);
  const healthText = await healthRes.text();
  const health = JSON.parse(healthText);
  const healthEnv = loadEnv();
  const emailProviderConfigured = Boolean(healthEnv.RESEND_API_KEY && healthEnv.EMAIL_FROM);
  expect(health).toMatchObject({
    status: "ok",
    service: "indie-society",
    checks: { app: "ok", database: "ok", email_worker_auth: "configured" },
  });
  expect(health.checks.email_provider).toBe(emailProviderConfigured ? "configured" : "not_configured");
  expect(healthText).not.toMatch(/sb_secret_|sb_publishable_|eyJ[a-zA-Z0-9_-]{10,}|service_role|RESEND_API_KEY|SUPABASE/i);

  // Cron worker endpoint: unauthenticated and wrongly authenticated requests are rejected.
  const noAuth = await page.request.get("/api/cron/email");
  expect(noAuth.status()).toBe(401);
  expect(await noAuth.text()).not.toContain("sent");
  const badAuth = await page.request.post("/api/cron/email", {
    headers: { Authorization: "Bearer definitely-wrong-secret" },
    data: {},
  });
  expect(badAuth.status()).toBe(401);

  // With the local CRON_SECRET, the worker is reachable but honestly reports the
  // unconfigured email provider (503) rather than pretending a send succeeded.
  const env = loadEnv();
  if (env.CRON_SECRET) {
    const configuredAuth = await page.request.post("/api/cron/email", {
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
      data: {},
    });
    expect([200, 503]).toContain(configuredAuth.status());
    const body = await configuredAuth.json();
    if (configuredAuth.status() === 503) {
      expect(body).toMatchObject({ ok: false, error: "email_provider_not_configured" });
      const claimed = body.claimed ?? 0;
      expect(claimed).toBe(0);
    }
  }
});

test("Curated open-licensed films — published licensing pages, verified metadata and admin-only editor", async ({ browser }) => {
  // The five prepared curated films are published with verified licensing records.
  const curatedFilms = [
    { slug: "sintel", title: "Sintel", creator: "Colin Levy", license: "Creative Commons Attribution 3.0 Unported (CC BY 3.0)" },
    { slug: "tears-of-steel", title: "Tears of Steel", creator: "Ian Hubert", license: "Creative Commons Attribution 3.0 Unported (CC BY 3.0)" },
    { slug: "big-buck-bunny", title: "Big Buck Bunny", creator: "Sacha Goedegebure", license: "Creative Commons Attribution 3.0 Unported (CC BY 3.0)" },
    { slug: "spring", title: "Spring", creator: "Andy Goralczyk", license: "Creative Commons Attribution 4.0 International (CC BY 4.0)" },
    { slug: "elephants-dream", title: "Elephants Dream", creator: "Bassam Kurdali", license: "Creative Commons Attribution 2.5 (CC BY 2.5)" },
    { slug: "travelling-light", title: "Travelling Light", creator: "Alok Utsav", license: "Creative Commons Attribution 3.0 Unported (CC BY 3.0)" },
    { slug: "the-day-i-helped-save-the-world", title: "The Day I Helped Save the World", creator: "Gary Mirabelle", license: "Creative Commons Attribution 3.0 Unported (CC BY 3.0)" },
    { slug: "breakfast-at-the-bodega", title: "Breakfast at the Bodega", creator: "Marina Elise", license: "Creative Commons Attribution 3.0 Unported (CC BY 3.0)" },
  ];
  for (const film of curatedFilms) {
    const response = await fetch(`${BASE}/films/${film.slug}`);
    expect(response.status).toBe(200);
  }
  // Hands remains a private draft pending missing soundtrack/credits/visual-origin evidence.
  for (const slug of ["hands"]) {
    const response = await fetch(`${BASE}/films/${slug}`);
    expect(response.status).toBe(404);
  }

  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(publicCtx);
  const publicPage = await publicCtx.newPage();
  await publicPage.goto("/films/sintel");
  await expect(publicPage.getByRole("heading", { level: 1, name: "Sintel" })).toBeVisible();
  await expect(publicPage.getByText("Curated Open-Licensed Film").first()).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: "Film credits & licensing" })).toBeVisible();
  await expect(publicPage.getByText("Creative Commons Attribution 3.0 Unported (CC BY 3.0)").first()).toBeVisible();
  await expect(publicPage.getByText("Colin Levy").first()).toBeVisible();
  await expect(publicPage.getByRole("link", { name: /Original source/ })).toBeVisible();
  await expect(publicPage.getByRole("link", { name: /License details/ })).toBeVisible();
  // Curated films are not filmmaker submissions: no fabricated filmmaker profile link.
  await expect(publicPage.getByRole("link", { name: /View filmmaker profile/i })).toHaveCount(0);
  await expect(publicPage.getByRole("button", { name: "Play Sintel on this page" })).toBeVisible();

  // Newly published Wikimedia Commons curated films expose the direct player and full licensing.
  for (const film of curatedFilms.slice(5)) {
    await publicPage.goto(`/films/${film.slug}`);
    await expect(publicPage.getByRole("heading", { level: 1, name: film.title })).toBeVisible();
    await expect(publicPage.getByText("Curated Open-Licensed Film").first()).toBeVisible();
    await expect(publicPage.getByRole("heading", { name: "Film credits & licensing" })).toBeVisible();
    await expect(publicPage.getByText(film.license).first()).toBeVisible();
    await expect(publicPage.getByText(film.creator).first()).toBeVisible();
    await expect(publicPage.getByRole("link", { name: /Open source file/ })).toBeVisible();
    await expect(publicPage.getByText(/Visual authorship & AI disclosure notes/)).toBeVisible();
    await expect(publicPage.locator("#watch-film video source")).toHaveAttribute("src", /upload\.wikimedia\.org\/.*\.webm$/);
  }

  const adminCtx = await newSignedInContext(browser, adminUser.email, adminUser.password);
  const adminPage = adminCtx.page;
  await adminPage.goto("/admin/curated");
  await expect(adminPage.getByRole("heading", { name: "Curated open-licensed films" })).toBeVisible();
  await expect(adminPage.getByRole("link", { name: "New curated import" }).first()).toBeVisible();

  for (const film of curatedFilms) {
    await expect(adminPage.getByRole("heading", { name: film.title, exact: true })).toBeVisible();
  }
  for (const title of ["Hands", "Breakfast at the Bodega"]) {
    await expect(adminPage.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  await expect(adminPage.getByRole("link", { name: "Edit curated record" })).toHaveCount(9);
  await expect(adminPage.getByRole("button", { name: "Submit for review" })).toHaveCount(1);

  for (const [slug, label] of [
    ["travelling-light", "Travelling Light"],
    ["the-day-i-helped-save-the-world", "The Day I Helped Save the World"],
    ["breakfast-at-the-bodega", "Breakfast at the Bodega"],
  ]) {
    const card = adminPage.locator("li", { hasText: label }).filter({ hasText: "Curated Open-Licensed Film" }).first();
    await expect(card).toContainText("Approved");
    await expect(card).toContainText("Published");
    await expect(card.getByRole("link", { name: "View public page" })).toHaveAttribute("href", `/films/${slug}`);
  }
  const handsCard = adminPage.locator("li", { hasText: "Hands" }).filter({ hasText: "Curated Open-Licensed Film" }).first();
  await expect(handsCard).toContainText("Draft");
  await expect(handsCard).toContainText("Unpublished");

  const sintelCard = adminPage.locator("li", { hasText: "Sintel" }).filter({ hasText: "Curated Open-Licensed Film" }).first();
  await expect(sintelCard).toContainText("Approved");
  await expect(sintelCard).toContainText("Published");
  await expect(sintelCard).toContainText("Colin Levy");
  await expect(sintelCard).toContainText("Creative Commons Attribution 3.0 Unported (CC BY 3.0)");
  await expect(sintelCard).toContainText("Verified Dec 23, 2026");
  await expect(sintelCard.getByRole("link", { name: "View public page" })).toHaveAttribute("href", "/films/sintel");

  await sintelCard.getByRole("link", { name: "Edit curated record" }).click();
  await adminPage.waitForURL(/\/admin\/curated\/[0-9a-f-]{36}$/);
  await expect(adminPage.getByRole("heading", { name: "Private playback & end-credits verification" })).toBeVisible();
  await expect(adminPage.getByRole("button", { name: "Play Sintel on this page" })).toBeVisible();
  await expect(adminPage.getByRole("heading", { name: "Current media" })).toBeVisible();
  await expect(adminPage.getByAltText("Sintel poster")).toBeVisible();
  // Approved/published curated records are locked from direct editing; changes go through staff review.
  await expect(adminPage.getByText(/can no longer be edited directly/)).toBeVisible();
  await expect(adminPage.getByLabel("Original creator *")).toHaveCount(0);
});

test("Streaming layout — full-bleed film hero, dense poster rows/grid, rail Discord icon and film detail player", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  contextsToClose.push(ctx);
  const page = await ctx.newPage();

  // Capture all featured placements, then temporarily clear the featured flags
  // so the hero falls back to the newest published films (multiple real
  // slides/thumbnails) for this layout check regardless of curation state.
  const { data: placementsBefore, error: placementsError } = await admin
    .from("films")
    .select("id, is_featured, featured_order");
  expect(placementsError).toBeNull();
  const placements = (placementsBefore ?? []) as Array<{
    id: string;
    is_featured: boolean;
    featured_order: number | null;
  }>;
  const featuredIds = placements.filter((row) => row.is_featured).map((row) => row.id);
  if (featuredIds.length > 0) {
    const { error: clearFeaturedError } = await admin
      .from("films")
      .update({ is_featured: false, featured_order: null })
      .in("id", featuredIds);
    expect(clearFeaturedError).toBeNull();
  }
  const restorePlacements = async () => {
    for (const row of placements) {
      if (!row.is_featured && row.featured_order === null) continue;
      await admin
        .from("films")
        .update({ is_featured: row.is_featured, featured_order: row.featured_order })
        .eq("id", row.id);
    }
  };

  try {
    await page.goto("/");
    const metrics = await page.evaluate(() => {
      const hero = document.querySelector('section[aria-roledescription="carousel"]');
      const rail = document.querySelector('aside[aria-label="Desktop navigation"]');
      const discord = rail?.querySelector('a[aria-label*="Discord"]');
      const account = rail?.querySelector('a[aria-label="Log in"]');
      const heroRect = hero?.getBoundingClientRect();
      const railRect = rail?.getBoundingClientRect();
      const discordRect = discord?.getBoundingClientRect();
      const accountRect = account?.getBoundingClientRect();
      const backdrop = hero?.querySelector("img");
      const thumbs = document.querySelectorAll('button[aria-label^="Show featured film thumbnail"]').length;
      // Series rows (Featured Series / New Episodes) may precede film rows when
      // published series exist; measure whichever real row renders first.
      const rowTops = Array.from(document.querySelectorAll("main section[aria-labelledby]"))
        .filter((section) => !section.closest("aside") && !section.hasAttribute("aria-roledescription"))
        .map((section) => Math.round(section.getBoundingClientRect().top));
      return {
        heroHeight: Math.round(heroRect?.height ?? 0),
        heroWidth: Math.round(heroRect?.width ?? 0),
        heroBottom: Math.round(heroRect?.bottom ?? 0),
        firstRowTop: rowTops.length > 0 ? Math.min(...rowTops) : 9999,
        railWidth: Math.round(railRect?.width ?? 0),
        discordAboveAccount: Boolean(discordRect && accountRect && discordRect.bottom <= accountRect.top),
        heroImageLoaded: Boolean(backdrop && (backdrop as HTMLImageElement).complete && (backdrop as HTMLImageElement).naturalWidth > 0),
        thumbnails: thumbs,
        inlineSize: window.innerWidth,
      };
    });
    expect(metrics.railWidth).toBe(64);
    expect(metrics.heroHeight).toBeGreaterThanOrEqual(500);
    expect(metrics.heroHeight).toBeLessThanOrEqual(650);
    expect(metrics.heroWidth).toBeGreaterThanOrEqual(metrics.inlineSize - 64);
    expect(metrics.firstRowTop).toBeGreaterThanOrEqual(metrics.heroBottom - 2);
    expect(metrics.firstRowTop).toBeLessThan(760);
    expect(metrics.discordAboveAccount).toBe(true);
    expect(metrics.heroImageLoaded).toBe(true);
    expect(metrics.thumbnails).toBe(4);

    // Poster row points at real published films with real poster images.
    // Scroll the lazy-loaded row into view before asserting the image loaded.
    const recentRow = page.getByRole("region", { name: "Recently Added films" });
    await expect(recentRow.getByRole("link", { name: /Sintel/ }).first()).toBeVisible();
    const sintelPoster = recentRow.locator('img[alt="Sintel poster"]').first();
    await sintelPoster.scrollIntoViewIfNeeded();
    await expect
      .poll(
        () => sintelPoster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
        { timeout: 15_000 },
      )
      .toBe(true);
  } finally {
    await restorePlacements();
  }

  // Discover page: compact heading and poster grid visible in the first desktop viewport.
  await page.goto("/films");
  await expect(page.getByRole("heading", { level: 1, name: "Discover independent film" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Elephants Dream/ }).first()).toBeVisible();
  const discover = await page.evaluate(() => {
    const grid = document.querySelector("main .grid");
    return {
      headingSize: parseFloat(getComputedStyle(document.querySelector("main h1")!).fontSize),
      gridTop: Math.round(grid?.getBoundingClientRect().top ?? 9999),
      columns: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
    };
  });
  expect(discover.headingSize).toBeLessThan(34);
  expect(discover.gridTop).toBeLessThan(320);
  expect(discover.columns).toBeGreaterThanOrEqual(5);

  // Film detail: real backdrop + poster, player, original credits/licensing section.
  await page.goto("/films/sintel");
  await expect(page.getByRole("heading", { level: 1, name: "Sintel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Watch Sintel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Film credits & licensing" })).toBeVisible();
  await expect(page.locator("#watch-film iframe")).toHaveCount(0);
  await page.getByRole("button", { name: "Play Sintel on this page" }).click();
  await expect(page.locator("#watch-film iframe")).toBeVisible();
  const detailImages = await page.evaluate(() =>
    Array.from(document.querySelectorAll("header img, main figure img")).filter(
      (img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0,
    ).length,
  );
  expect(detailImages).toBeGreaterThanOrEqual(2);

  // Mobile: compact fallback for navigation + rail hidden, no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const mobile = await page.evaluate(() => ({
    railDisplay: getComputedStyle(document.querySelector('aside[aria-label="Desktop navigation"]')!).display,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(mobile.railDisplay).toBe("none");
  expect(mobile.scrollWidth).toBeLessThanOrEqual(mobile.clientWidth + 1);
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(page.getByRole("link", { name: "Join our Discord" })).toHaveAttribute("href", "https://discord.gg/qPZKWvzjXE");
});

test("Phase 1.7–1.9 — feedback/takedown triage, viewing progress and account deletion request", async ({ browser }) => {
  test.setTimeout(150_000);

  // Anonymous copyright/takedown report linked to a published film.
  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(publicCtx);
  const publicPage = await publicCtx.newPage();
  await publicPage.goto("/feedback?category=copyright&film=sintel");
  await expect(publicPage.getByRole("heading", { name: "Tell us what needs attention" })).toBeVisible();
  await expect(publicPage.getByText(/About the film: Sintel/)).toBeVisible();
  const feedbackSubject = `E2E feedback ${STAMP} copyright`;
  await publicPage.locator("#feedback-subject").fill(feedbackSubject);
  await publicPage
    .locator("#feedback-message")
    .fill("E2E copyright report with enough detail and a reference to the material concerned.");
  await publicPage.locator("#feedback-email").fill("e2e_reporter@example.test");
  await publicPage.getByRole("button", { name: "Send message" }).click();
  await expect(publicPage.getByText("Message received")).toBeVisible();

  const { data: feedbackRow, error: feedbackError } = await admin
    .from("feedback_submissions")
    .select("id, category, status, reply_email, film_id")
    .eq("subject", feedbackSubject)
    .single();
  expect(feedbackError).toBeNull();
  expect(feedbackRow).toMatchObject({
    category: "copyright",
    status: "open",
    reply_email: "e2e_reporter@example.test",
  });
  expect(feedbackRow?.film_id).toBeTruthy();

  // Staff review and resolve it from /admin/feedback.
  const mod = await newSignedInContext(browser, moderatorUser.email, moderatorUser.password);
  await mod.page.goto("/admin/feedback");
  const feedbackCard = mod.page.locator("li", { hasText: feedbackSubject }).first();
  await expect(feedbackCard).toBeVisible();
  await feedbackCard.locator('select[name="status"]').selectOption("resolved");
  await feedbackCard.locator('textarea[name="resolutionNotes"]').fill("Reviewed and resolved in E2E.");
  await feedbackCard.getByRole("button", { name: "Update feedback" }).click();
  await expect(feedbackCard.getByText("Feedback updated.")).toBeVisible();
  const { data: updatedFeedback } = await admin
    .from("feedback_submissions")
    .select("status, resolution_notes")
    .eq("id", feedbackRow!.id)
    .single();
  expect(updatedFeedback).toMatchObject({ status: "resolved", resolution_notes: "Reviewed and resolved in E2E." });

  // Signed-in viewing progress saves through the beacon endpoint and shows Continue Watching.
  const { data: travellingLight } = await admin
    .from("published_films")
    .select("id")
    .eq("slug", "travelling-light")
    .single();
  expect(travellingLight?.id).toBeTruthy();
  const progressFilmId = travellingLight!.id as string;

  const member = await newSignedInContext(browser, memberE.email, memberE.password);
  const anonStatus = await publicPage.evaluate(
    async (filmId) => {
      const response = await fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filmId, positionSeconds: 12, durationSeconds: 388, completed: false }),
      });
      return response.status;
    },
    progressFilmId,
  );
  expect(anonStatus).toBe(204);

  const saveStatus = await member.page.evaluate(
    async (filmId) => {
      const response = await fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filmId, positionSeconds: 120, durationSeconds: 388, completed: false }),
      });
      return response.status;
    },
    progressFilmId,
  );
  expect(saveStatus).toBe(200);
  const { data: savedProgress } = await admin
    .from("user_film_progress")
    .select("position_seconds, completed, user_id")
    .eq("user_id", memberE.id)
    .eq("film_id", progressFilmId)
    .single();
  expect(savedProgress).toMatchObject({ position_seconds: 120, completed: false, user_id: memberE.id });

  await member.page.goto("/");
  await expect(member.page.getByRole("heading", { name: "Continue Watching" })).toBeVisible();
  await expect(member.page.getByRole("link", { name: /Travelling Light/ }).first()).toBeVisible();

  // Completing the film removes it from Continue Watching.
  await member.page.evaluate(
    async (filmId) => {
      await fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filmId, positionSeconds: 388, durationSeconds: 388, completed: true }),
      });
    },
    progressFilmId,
  );
  await member.page.goto("/dashboard");
  await expect(member.page.getByRole("heading", { name: "Continue Watching" })).toHaveCount(0);

  // Account deletion request recorded from settings and resolved by an administrator.
  await member.page.goto("/dashboard/settings");
  await member.page.locator("#deletion-reason").fill("E2E account deletion request.");
  await member.page.locator('input[name="confirm"]').check();
  await member.page.getByRole("button", { name: "Request account deletion" }).click();
  await expect(member.page.getByText(/deletion request has been recorded privately/i).first()).toBeVisible();
  const { data: deletionRequest } = await admin
    .from("account_deletion_requests")
    .select("id, status")
    .eq("user_id", memberE.id)
    .single();
  expect(deletionRequest?.status).toBe("pending");

  const adminCtx = await newSignedInContext(browser, adminUser.email, adminUser.password);
  await adminCtx.page.goto("/admin/users");
  const deletionCard = adminCtx.page.locator("li", { hasText: `@${memberE.username}` }).first();
  await expect(deletionCard).toBeVisible();
  await deletionCard.locator('select[name="status"]').selectOption("completed");
  await deletionCard.locator('textarea[name="notes"]').fill("Verified and recorded in E2E.");
  await deletionCard.getByRole("button", { name: "Record resolution" }).click();
  await expect(deletionCard.getByText("Deletion request updated.")).toBeVisible();
  const { data: resolvedRequest } = await admin
    .from("account_deletion_requests")
    .select("status, resolution_notes")
    .eq("id", deletionRequest!.id)
    .single();
  expect(resolvedRequest).toMatchObject({ status: "completed", resolution_notes: "Verified and recorded in E2E." });
});

test("Responsive layout checks across 320–1920px viewports", async ({ page, browser }) => {
  // The sweep now renders every public/private page (including carousel and
  // rating UI) at eight viewports with overflow diagnostics and screenshots.
  test.setTimeout(480_000);
  fs.mkdirSync(SHOTS, { recursive: true });

  const mod = await newSignedInContext(browser, moderatorUser.email, moderatorUser.password);
  const adminCtx = await newSignedInContext(browser, adminUser.email, adminUser.password);
  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contextsToClose.push(publicCtx);
  const publicPage = await publicCtx.newPage();

  // Filmmaker dashboard/submission pages use the signed-in filmmaker page.
  await signInThroughUi(page, FILMMAKER_EMAIL, FILMMAKER_PASSWORD);

  const viewports = [
    { width: 320, height: 640 },
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ];

  const publicPages: Array<{ name: string; url: string; readyText?: string }> = [
    { name: "home", url: "/", readyText: "Independent cinema" },
    { name: "films", url: "/films", readyText: "Discover independent film" },
    { name: "film-detail", url: `/films/${filmSlug}`, readyText: FILM_TITLE },
    { name: "filmmakers", url: "/filmmakers", readyText: "The people behind the frames" },
    { name: "filmmaker-profile", url: `/filmmakers/${filmmakerUsername}`, readyText: "E2E Director Studio" },
    { name: "submission-guidelines", url: "/submission-guidelines", readyText: "Human-Created Film Policy" },
    { name: "guidelines", url: "/guidelines", readyText: "Community guidelines" },
    { name: "about", url: "/about", readyText: "A screening room for independent film" },
    { name: "feedback", url: "/feedback", readyText: "Tell us what needs attention" },
    { name: "contact", url: "/contact", readyText: "Get in touch" },
    { name: "privacy", url: "/privacy", readyText: "Privacy policy" },
    { name: "terms", url: "/terms", readyText: "Terms of use" },
    { name: "login", url: "/login", readyText: "Sign in" },
    { name: "signup", url: "/signup", readyText: "Create your account" },
  ];
  const privatePages: Array<{ name: string; page: Page; url: string; readyText: string }> = [
    { name: "dashboard", page, url: "/dashboard", readyText: "Welcome back" },
    { name: "submission-wizard", page, url: `/submit/${filmId}?revision=1`, readyText: "Propose changes" },
    { name: "my-projects", page, url: "/dashboard/films", readyText: "My projects" },
    { name: "admin-dashboard", page: mod.page, url: "/admin", readyText: "Pending submissions" },
    { name: "admin-review", page: mod.page, url: `/admin/submissions/${filmId}`, readyText: FILM_TITLE },
    { name: "admin-feedback", page: mod.page, url: "/admin/feedback", readyText: "Feedback & reports" },
    { name: "admin-analytics", page: adminCtx.page, url: "/admin/analytics", readyText: "Traffic analytics" },
    { name: "admin-emails", page: adminCtx.page, url: "/admin/emails", readyText: "Email delivery" },
  ];

  const checkOverflow = async (target: Page, label: string) => {
    // Wait for self-hosted web fonts so measurements use final glyph widths.
    await target.evaluate(() => document.fonts.ready.then(() => true));
    const metrics = await target.evaluate(() => {
      const vw = window.innerWidth;
      const isClipped = (el: Element) => {
        let parent = el.parentElement;
        // body/html carry the global overflow-x: clip guard; ignore them here so
        // the diagnostic reports the element that actually forces the page wide.
        while (parent && parent !== document.body && parent !== document.documentElement) {
          const style = getComputedStyle(parent);
          if (["hidden", "clip", "auto", "scroll"].includes(style.overflowX)) return true;
          parent = parent.parentElement;
        }
        return false;
      };
      const offenders: Array<{ text: string; right: number }> = [];
      for (const el of Array.from(document.querySelectorAll("body *"))) {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) continue;
        if (isClipped(el)) continue;
        const html = el as HTMLElement;
        const overflow = style.overflowX === "visible" && html.clientWidth > 0 && html.scrollWidth > html.clientWidth + 1;
        if (rect.right > vw + 1 || overflow) {
          offenders.push({
            right: Math.round(rect.right),
            text: `${el.tagName.toLowerCase()}.${String(html.className).slice(0, 34)} L${Math.round(rect.left)} R${Math.round(rect.right)} sw${html.scrollWidth}/cw${html.clientWidth} pos=${style.position} ovx=${style.overflowX} "${(el.textContent || "").trim().slice(0, 34)}"`,
          });
        }
      }
      offenders.sort((a, b) => b.right - a.right);
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        overflowing: offenders.slice(0, 12).map((item) => item.text),
      };
    });
    expect(metrics.scrollWidth, `${label}: horizontal overflow (${metrics.overflowing.join(" | ")})`).toBeLessThanOrEqual(metrics.clientWidth + 1);
  };

  for (const viewport of viewports) {
    await publicPage.setViewportSize(viewport);
    for (const item of publicPages) {
      await publicPage.goto(item.url, { waitUntil: "domcontentloaded" });
      if (item.readyText) await expect(publicPage.getByText(item.readyText).first()).toBeVisible();
      await publicPage.waitForTimeout(350);
      if (item.name === "home") {
        const rail = publicPage.locator('aside[aria-label="Desktop navigation"]');
        if (viewport.width >= 1024) {
          await expect(rail).toBeVisible();
        } else {
          await expect(rail).toBeHidden();
        }
        const headerSearch = publicPage.getByRole("searchbox", { name: "Search films and filmmakers" });
        if (viewport.width >= 768) {
          await expect(headerSearch).toBeVisible();
        } else {
          await expect(headerSearch).toBeHidden();
        }
      }
      await checkOverflow(publicPage, `${item.name}@${viewport.width}`);
      await publicPage.screenshot({ path: path.join(SHOTS, `${item.name}-${viewport.width}.png`) });
    }

    for (const item of privatePages) {
      await item.page.setViewportSize(viewport);
      await item.page.goto(item.url, { waitUntil: "domcontentloaded" });
      await expect(item.page.getByText(item.readyText).first()).toBeVisible();
      await item.page.waitForTimeout(350);
      await checkOverflow(item.page, `${item.name}@${viewport.width}`);
      await item.page.screenshot({ path: path.join(SHOTS, `${item.name}-${viewport.width}.png`) });
    }

    // Mobile navigation drawer at phone width.
    if (viewport.width === 390) {
      await publicPage.goto("/");
      await publicPage.getByRole("button", { name: "Open navigation menu" }).click();
      await expect(publicPage.getByRole("navigation", { name: "Mobile" })).toBeVisible();
      await expect(publicPage.getByRole("link", { name: "Discover films" })).toBeVisible();
      await publicPage.screenshot({ path: path.join(SHOTS, `mobile-nav-open-${viewport.width}.png`) });
      await publicPage.keyboard.press("Escape");
      await expect(publicPage.getByRole("navigation", { name: "Mobile" })).toBeHidden();
      await checkOverflow(publicPage, `home-mobile-menu@${viewport.width}`);
    }
  }
});

test("staff analytics is available to moderators and admins but not members or guests", async ({ browser }) => {
  const moderator = await newSignedInContext(browser, moderatorUser.email, moderatorUser.password);
  await moderator.page.goto("/admin/analytics?range=24h");
  await expect(moderator.page.getByRole("heading", { name: "Traffic analytics" })).toBeVisible();
  await expect(moderator.page.getByText("Live visitor data unavailable")).toBeVisible();
  await moderator.page.getByRole("link", { name: "Last 30 days" }).click();
  await expect(moderator.page).toHaveURL(/range=30d/);
  await expect(moderator.page.getByRole("link", { name: "Last 30 days" })).toHaveAttribute("aria-current", "page");
  await moderator.page.setViewportSize({ width: 390, height: 844 });
  await expect(moderator.page.getByRole("heading", { name: "Traffic analytics" })).toBeVisible();
  const administrator = await newSignedInContext(browser, adminUser.email, adminUser.password);
  await administrator.page.goto("/admin/analytics");
  await expect(administrator.page.getByRole("heading", { name: "Traffic analytics" })).toBeVisible();
  const member = await newSignedInContext(browser, memberE.email, memberE.password);
  await member.page.goto("/admin/analytics");
  await expect(member.page).toHaveURL(/\/dashboard/);
  const guest = await browser.newContext();
  contextsToClose.push(guest);
  const guestPage = await guest.newPage();
  await guestPage.goto("/admin/analytics");
  await expect(guestPage).toHaveURL(/\/login/);
});
