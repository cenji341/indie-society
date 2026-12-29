import { test, expect, type BrowserContext } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupOrphanTestUsers,
  cleanupTestUsers,
  createAdminClient,
  createTestUser,
  type TestUser,
} from "../tests/helpers/supabase";
import { createPublishedFilmForTest } from "../tests/helpers/published-works";
import { HUMAN_CREATED_FILM_POLICY_VERSION } from "../lib/policy/ai-visuals";

const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const STAMP = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const FILM_TITLE = `Revision E2E Film ${STAMP}`;

let admin: SupabaseClient;
let filmmaker: TestUser;
let moderator: TestUser;
let genreId = "";
let filmId = "";
let filmSlug = "";
const createdUserIds: string[] = [];
const contexts: BrowserContext[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  admin = createAdminClient();
  await cleanupOrphanTestUsers(admin);
  filmmaker = await createTestUser(admin, "reve2efilm", "filmmaker");
  moderator = await createTestUser(admin, "reve2emod", "moderator");
  createdUserIds.push(filmmaker.id, moderator.id);
  const { data: genre, error } = await admin.from("genres").select("id").eq("slug", "drama").single();
  if (error || !genre) throw new Error(`genre lookup failed: ${error?.message}`);
  genreId = genre.id as string;
});

test.afterAll(async () => {
  for (const context of contexts) await context.close().catch(() => undefined);
  if (admin) {
    if (createdUserIds.length > 0) await cleanupTestUsers(admin, [...new Set(createdUserIds)]).catch(() => undefined);
    await cleanupOrphanTestUsers(admin).catch(() => undefined);
  }
});

test("moderator approves an eligible production-like revision through the admin UI and the public page updates", async ({
  browser,
}) => {
  const published = await createPublishedFilmForTest({
    admin,
    filmmaker,
    moderator,
    genreId,
    title: FILM_TITLE,
  });
  filmId = published.id;
  filmSlug = published.slug;

  const { data: film } = await admin
    .from("films")
    .select(
      "title, tagline, synopsis, release_year, runtime_minutes, primary_genre_id, country, language, production_company, release_info, creative_process_notes, trailer_url, viewing_url, official_website_url, poster_path, is_original_work, has_artwork_permission, is_publicly_available, has_mature_content, has_graphic_violence, has_sensitive_subject",
    )
    .eq("id", filmId)
    .single();
  if (!film) throw new Error("published fixture film not found");
  const { data: credits } = await admin
    .from("credits")
    .select("person_name, credit_type, display_order")
    .eq("film_id", filmId)
    .order("display_order", { ascending: true });
  const revisedTitle = `${FILM_TITLE} Revised`;
  const proposedData = {
    title: revisedTitle,
    tagline: "A revised tagline approved through the admin revision workflow.",
    synopsis: "A complete updated synopsis approved through the admin revision workflow, longer than twenty characters.",
    release_year: film.release_year,
    runtime_minutes: film.runtime_minutes,
    primary_genre_id: film.primary_genre_id,
    genre_ids: [genreId],
    country: film.country,
    language: film.language,
    production_company: film.production_company ?? "",
    release_info: film.release_info ?? "",
    filmmaker_note: "This film is a story about finding home.",
    creative_process_notes: film.creative_process_notes ?? "",
    trailer_url: film.trailer_url ?? "",
    viewing_url: film.viewing_url ?? "",
    official_website_url: film.official_website_url ?? "",
    poster_path: film.poster_path,
    credits: credits ?? [],
    media: [],
    is_original_work: true,
    has_artwork_permission: true,
    is_publicly_available: true,
    has_mature_content: false,
    has_graphic_violence: false,
    has_sensitive_subject: false,
    ai_visual_use: "none",
    ai_visual_use_explanation: null,
    ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
    ai_confirmed_at: new Date().toISOString(),
  };
  const { data: revision, error: revisionError } = await filmmaker.client
    .from("film_revisions")
    .insert({ film_id: filmId, proposed_data: proposedData, submitted_by: filmmaker.id })
    .select("id, ai_disclosure_source")
    .single();
  expect(revisionError).toBeNull();
  expect(revision?.ai_disclosure_source).toBe("inherited");

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(moderator.email);
  await page.getByLabel("Password").fill(moderator.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard");

  await page.goto(`${BASE}/admin/submissions/${filmId}`);
  await expect(page.getByRole("heading", { name: "Proposed revision" })).toBeVisible();
  await expect(page.getByText(proposedData.filmmaker_note)).toBeVisible();
  await expect(page.getByText(/cannot be approved/i)).toHaveCount(0);
  const approveRadio = page.getByRole("radio", { name: "Approve & apply changes" });
  await expect(approveRadio).toBeEnabled();
  await approveRadio.check();
  await page.locator(`#rev-feedback-${revision!.id}`).fill("Ordinary metadata revision approved in E2E.");
  await page.getByRole("button", { name: "Record revision decision" }).click();
  await expect(page.getByText("Proposed changes approved and applied to the film.")).toBeVisible({
    timeout: 30_000,
  });

  const { data: appliedFilm } = await admin
    .from("films")
    .select("title, tagline, publication_status")
    .eq("id", filmId)
    .single();
  expect(appliedFilm).toMatchObject({
    title: revisedTitle,
    tagline: proposedData.tagline,
    publication_status: "published",
  });
  const { data: appliedRevision } = await admin
    .from("film_revisions")
    .select("status, ai_disclosure_source")
    .eq("id", revision!.id)
    .single();
  expect(appliedRevision).toMatchObject({ status: "approved" });

  const publicResponse = await fetch(`${BASE}/films/${filmSlug}`);
  expect(publicResponse.status).toBe(200);
  const html = await publicResponse.text();
  expect(html).toContain(revisedTitle);
  expect(html).toContain(proposedData.filmmaker_note);
});
