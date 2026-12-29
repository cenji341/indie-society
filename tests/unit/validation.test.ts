import { describe, expect, it } from "vitest";
import {
  isHttpsUrl,
  optionalHttpsUrlSchema,
  optionalTrailerUrlSchema,
  parseSocialLinks,
  parseVideoEmbed,
  parseViewingVideo,
} from "@/lib/validation/urls";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from "@/lib/validation/auth";
import {
  filmmakerProfileSchema,
  profileSettingsSchema,
  usernameSchema,
} from "@/lib/validation/profile";
import {
  EMPTY_DECLARATIONS,
  basicInfoSchema,
  buildCreditRows,
  createEmptySubmission,
  creditsFromRows,
  creditsSchema,
  declarationsSchema,
  draftSaveSchema,
  draftPayloadSchema,
  mediaSchema,
  revisionProposedDataSchema,
  submissionReviewSchema,
} from "@/lib/validation/film";
import {
  buildFilmsHref,
  parseAdminQueueParams,
  parseFilmSearchParams,
  parseFilmmakerSearchParams,
} from "@/lib/validation/queries";
import {
  REPORT_REASON_LABELS,
  reportSchema,
  reportUpdateSchema,
} from "@/lib/validation/community";
import {
  featuredActionSchema,
  moderationDecisionSchema,
  revisionDecisionSchema,
  roleChangeSchema,
} from "@/lib/validation/moderation";
import {
  AI_VISUAL_USE_LABELS,
  AI_VISUAL_USE_OPTIONS,
  AI_VISUAL_USE_QUESTION,
  AI_VISUAL_USE_REQUIRED_ERROR,
  AI_VISUAL_USE_SUBSTANTIAL_WARNING,
  AI_VISUALS_VIOLATION_CATEGORY,
  HUMAN_CREATED_FILM_ALLOWED_EXAMPLES,
  HUMAN_CREATED_FILM_POLICY_STATEMENT,
  HUMAN_CREATED_FILM_POLICY_VERSION,
  HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES,
  MODERATION_VIOLATION_CATEGORIES,
  isModerationViolationCategory,
  violationCategoryLabel,
} from "@/lib/policy/ai-visuals";

const genreA = "11111111-1111-4111-8111-111111111111";
const genreB = "22222222-2222-4222-8222-222222222222";
const filmId = "33333333-3333-4333-8333-333333333333";

describe("URL validation", () => {
  it("accepts only public https URLs", () => {
    expect(isHttpsUrl("https://vimeo.com/123456")).toBe(true);
    expect(isHttpsUrl("http://vimeo.com/123456")).toBe(false);
    expect(isHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpsUrl("https://localhost/watch")).toBe(false);
    expect(isHttpsUrl("https://127.0.0.1/watch")).toBe(false);
    expect(isHttpsUrl("https://192.168.1.5/watch")).toBe(false);
    expect(isHttpsUrl("https://user:pass@example.com")).toBe(false);
    expect(isHttpsUrl("not a url")).toBe(false);
    expect(isHttpsUrl("https://intranet")).toBe(false);
  });

  it("treats empty optional URLs as not provided", () => {
    expect(optionalHttpsUrlSchema().safeParse("").success).toBe(true);
    expect(optionalHttpsUrlSchema().safeParse("https://example.com/film").success).toBe(true);
    expect(optionalHttpsUrlSchema().safeParse("ftp://example.com").success).toBe(false);
  });

  it("parses allowlisted trailer embeds (YouTube + Vimeo)", () => {
    expect(parseVideoEmbed("https://www.youtube.com/watch?v=aqz-KE-bpKQ")).toEqual({
      provider: "youtube",
      id: "aqz-KE-bpKQ",
      embedUrl: "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ",
      label: "YouTube",
    });
    expect(parseVideoEmbed("https://youtu.be/aqz-KE-bpKQ")?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ",
    );
    expect(parseVideoEmbed("https://www.youtube.com/shorts/aqz-KE-bpKQ")?.provider).toBe("youtube");
    expect(parseVideoEmbed("https://vimeo.com/76979871")).toEqual({
      provider: "vimeo",
      id: "76979871",
      embedUrl: "https://player.vimeo.com/video/76979871",
      label: "Vimeo",
    });
    expect(parseVideoEmbed("https://player.vimeo.com/video/76979871")?.provider).toBe("vimeo");
  });

  it("rejects non-allowlisted or malformed trailer URLs", () => {
    expect(parseVideoEmbed("https://example.com/watch?v=abc")).toBeNull();
    expect(parseVideoEmbed("http://youtu.be/aqz-KE-bpKQ")).toBeNull();
    expect(parseVideoEmbed("https://youtube.com/watch?v=short")).toBeNull();
    expect(parseVideoEmbed("https://vimeo.com/not-a-video")).toBeNull();
    expect(optionalTrailerUrlSchema.safeParse("").success).toBe(true);
    expect(optionalTrailerUrlSchema.safeParse("https://example.com/trailer").success).toBe(false);
    expect(optionalTrailerUrlSchema.safeParse("https://youtu.be/aqz-KE-bpKQ").success).toBe(true);
  });

  it("parses in-page viewing players: YouTube/Vimeo embeds and direct video files", () => {
    expect(parseViewingVideo("https://www.youtube.com/watch?v=aqz-KE-bpKQ")).toEqual({
      kind: "iframe",
      provider: "youtube",
      id: "aqz-KE-bpKQ",
      embedUrl: "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ",
      label: "YouTube",
      sourceUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    });
    expect(parseViewingVideo("https://vimeo.com/76979871")).toMatchObject({
      kind: "iframe",
      provider: "vimeo",
      embedUrl: "https://player.vimeo.com/video/76979871",
    });
    expect(parseViewingVideo("https://cdn.example.com/films/solstice.mp4?token=abc")).toEqual({
      kind: "file",
      url: "https://cdn.example.com/films/solstice.mp4?token=abc",
      label: "MP4 file on cdn.example.com",
      sourceUrl: "https://cdn.example.com/films/solstice.mp4?token=abc",
    });
    expect(parseViewingVideo("https://www.example.org/archive/FILM.MP4")).toMatchObject({
      kind: "file",
      label: "MP4 file on example.org",
    });
    expect(parseViewingVideo("https://example.com/play.webm")).toMatchObject({ kind: "file", label: "WEBM file on example.com" });
    expect(parseViewingVideo("https://example.com/film.ogv")).toMatchObject({ kind: "file" });
    // Non-video pages stay external links; unsafe or private URLs are never embedded.
    expect(parseViewingVideo("https://example.com/watch")).toBeNull();
    expect(parseViewingVideo("https://example.com/livestream.m3u8")).toBeNull();
    expect(parseViewingVideo("http://cdn.example.com/film.mp4")).toBeNull();
    expect(parseViewingVideo("https://192.168.1.20/film.mp4")).toBeNull();
    expect(parseViewingVideo("https://localhost/film.mp4")).toBeNull();
    expect(parseViewingVideo("javascript:alert(1)//.mp4")).toBeNull();
    expect(parseViewingVideo("")).toBeNull();
  });

  it("keeps only valid https social links", () => {
    expect(
      parseSocialLinks({ instagram: "https://instagram.com/example", x: "http://insecure", bad: "https://x.com/a" }),
    ).toEqual({ instagram: "https://instagram.com/example" });
    expect(parseSocialLinks(null)).toEqual({});
    expect(parseSocialLinks(["https://x.com/a"])).toEqual({});
  });
});

describe("auth validation", () => {
  const validSignup = {
    displayName: "Jane Doe",
    email: "Jane@Example.com",
    password: "password123",
    confirmPassword: "password123",
    acceptTerms: true,
  };

  it("accepts a valid signup and normalises the email", () => {
    const parsed = signupSchema.safeParse(validSignup);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe("jane@example.com");
  });

  it("rejects missing terms, mismatched passwords and weak passwords", () => {
    expect(signupSchema.safeParse({ ...validSignup, acceptTerms: false }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, confirmPassword: "different" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, password: "short", confirmPassword: "short" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, email: "not-an-email" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, displayName: "J" }).success).toBe(false);
  });

  it("validates login, forgot-password and reset-password payloads", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
    expect(forgotPasswordSchema.safeParse({ email: "a@b.co" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ password: "newpassword", confirmPassword: "newpassword" }).success,
    ).toBe(true);
    expect(resetPasswordSchema.safeParse({ password: "newpassword", confirmPassword: "other" }).success).toBe(false);
  });
});

describe("profile validation", () => {
  it("normalises usernames and rejects invalid/reserved values", () => {
    const parsed = usernameSchema.safeParse("Jane_Doe");
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toBe("jane_doe");
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("has spaces").success).toBe(false);
    expect(usernameSchema.safeParse("bad-dash").success).toBe(false);
    expect(usernameSchema.safeParse("admin").success).toBe(false);
    expect(usernameSchema.safeParse("support").success).toBe(false);
  });

  it("validates profile settings including https-only website and socials", () => {
    const valid = {
      displayName: "Jane Doe",
      username: "jane_doe",
      bio: "Filmmaker based in Glasgow.",
      location: "Glasgow",
      websiteUrl: "https://jane.example",
      socialLinks: { instagram: "https://instagram.com/jane", x: "", letterboxd: "", youtube: "", vimeo: "" },
      emailNotifications: true,
    };
    expect(profileSettingsSchema.safeParse(valid).success).toBe(true);
    expect(profileSettingsSchema.safeParse({ ...valid, websiteUrl: "http://jane.example" }).success).toBe(false);
    expect(
      profileSettingsSchema.safeParse({ ...valid, socialLinks: { ...valid.socialLinks, x: "javascript:alert(1)" } })
        .success,
    ).toBe(false);
  });

  it("requires a real filmmaker biography", () => {
    const base = {
      professionalName: "Jane Doe Films",
      biography: "Glasgow-based director working with practical light and non-professional casts.",
      publicLocation: "Glasgow",
      websiteUrl: "",
    };
    expect(filmmakerProfileSchema.safeParse(base).success).toBe(true);
    expect(filmmakerProfileSchema.safeParse({ ...base, biography: "too short" }).success).toBe(false);
    expect(filmmakerProfileSchema.safeParse({ ...base, professionalName: "" }).success).toBe(false);
  });
});

describe("film submission validation", () => {
  const basic = {
    title: "Solstice",
    tagline: "One last winter.",
    synopsis: "A projectionist keeps a small seaside cinema open through its final winter season.",
    releaseYear: 2025,
    runtimeMinutes: 14,
    primaryGenreId: genreA,
    additionalGenreIds: [genreB],
    country: "United Kingdom",
    language: "English",
  };
  const credits = {
    directors: ["Jane Doe"],
    writers: ["Jane Doe"],
    producers: [],
    cast: ["Lead Performer"],
    productionCompany: "Tiny Cinema Pictures",
  };
  const media = {
    posterPath: "user-id/film-id/poster.png",
    stills: [{ id: "s1", storagePath: "user-id/film-id/still.png", altText: "A platform at dusk" }],
    trailerUrl: "https://youtu.be/aqz-KE-bpKQ",
    viewingUrl: "https://vimeo.com/76979871",
    officialWebsiteUrl: "https://solstice.example",
  };
  const declarations = {
    isOriginalWork: true,
    hasArtworkPermission: true,
    isPubliclyAvailable: false,
    hasMatureContent: false,
    hasGraphicViolence: false,
    hasSensitiveSubject: true,
    aiVisualUse: "none",
    aiVisualUseExplanation: "",
  };
  const validSubmission = {
    basic,
    credits,
    media,
    declarations,
    creativeProcessNotes: "Hand-built sets and practical light; edited with non-generative tools.",
    guidelinesAccepted: true,
  };

  it("validates basic film information", () => {
    expect(basicInfoSchema.safeParse(basic).success).toBe(true);
    expect(basicInfoSchema.safeParse({ ...basic, title: "" }).success).toBe(false);
    expect(basicInfoSchema.safeParse({ ...basic, synopsis: "too short" }).success).toBe(false);
    expect(basicInfoSchema.safeParse({ ...basic, runtimeMinutes: 0 }).success).toBe(false);
    expect(basicInfoSchema.safeParse({ ...basic, runtimeMinutes: 601 }).success).toBe(false);
    expect(basicInfoSchema.safeParse({ ...basic, releaseYear: 1800 }).success).toBe(false);
    for (const year of [2026, 2027, 2028, 2100]) {
      expect(basicInfoSchema.safeParse({ ...basic, releaseYear: year }).success).toBe(true);
    }
    expect(basicInfoSchema.safeParse({ ...basic, releaseYear: 2101 }).success).toBe(false);
    expect(basicInfoSchema.safeParse({ ...basic, releaseYear: 2026.5 }).success).toBe(false);
  });

  it("requires at least one director and optional other credits", () => {
    expect(creditsSchema.safeParse(credits).success).toBe(true);
    expect(creditsSchema.safeParse({ ...credits, directors: [] }).success).toBe(false);
    expect(creditsSchema.safeParse({ ...credits, directors: ["  "] }).success).toBe(false);
    expect(creditsSchema.safeParse({ ...credits, writers: [], producers: [], cast: [] }).success).toBe(true);
  });

  it("validates media: poster required, max 8 stills, allowlisted URLs", () => {
    expect(mediaSchema.safeParse(media).success).toBe(true);
    expect(mediaSchema.safeParse({ ...media, posterPath: "" }).success).toBe(false);
    expect(mediaSchema.safeParse({ ...media, posterPath: "../escape.png" }).success).toBe(false);
    const nineStills = Array.from({ length: 9 }, (_, i) => ({
      id: `s${i}`,
      storagePath: `user/film/${i}.png`,
      altText: "",
    }));
    expect(mediaSchema.safeParse({ ...media, stills: nineStills }).success).toBe(false);
    expect(mediaSchema.safeParse({ ...media, trailerUrl: "https://example.com/trailer" }).success).toBe(false);
    expect(mediaSchema.safeParse({ ...media, viewingUrl: "http://vimeo.com/1" }).success).toBe(false);
    expect(mediaSchema.safeParse({ ...media, stills: [] }).success).toBe(true);
  });

  it("builds and parses credit rows", () => {
    const rows = buildCreditRows({ ...credits, producers: ["Producer One", "Producer Two"] });
    expect(rows.filter((r) => r.credit_type === "director")).toHaveLength(1);
    expect(rows.filter((r) => r.credit_type === "producer").map((r) => r.display_order)).toEqual([0, 1]);
    const back = creditsFromRows(rows);
    expect(back.directors).toEqual(["Jane Doe"]);
    expect(back.producers).toEqual(["Producer One", "Producer Two"]);
    expect(back.cast).toEqual(["Lead Performer"]);
  });

  it("accepts a complete, fully declared submission", () => {
    const result = submissionReviewSchema.safeParse(validSubmission);
    expect(result.success).toBe(true);
  });

  it("POLICY: requires an active Human-Created Film Policy AI visual-use disclosure", () => {
    expect(AI_VISUAL_USE_QUESTION).toBe(
      "Was generative AI used to create any visual elements in this film?",
    );
    expect(AI_VISUAL_USE_OPTIONS).toEqual(["none", "minor_supporting", "substantial"]);
    expect(AI_VISUAL_USE_LABELS).toEqual({
      none: "No.",
      minor_supporting: "Yes, for minor supporting elements.",
      substantial: "Yes, for substantial visual content.",
    });
    const missing = submissionReviewSchema.safeParse({
      ...validSubmission,
      declarations: { ...declarations, aiVisualUse: "" },
    });
    expect(missing.success).toBe(false);
    if (!missing.success) {
      const issue = missing.error.issues.find((i) => i.path.join(".") === "declarations.aiVisualUse");
      expect(issue?.message).toBe(AI_VISUAL_USE_REQUIRED_ERROR);
    }

    // The disclosure is never preselected for a new submission or draft.
    expect(EMPTY_DECLARATIONS.aiVisualUse).toBe("");
    expect(createEmptySubmission().declarations.aiVisualUse).toBe("");
    expect(declarationsSchema.safeParse({ ...declarations, aiVisualUse: "" }).success).toBe(true);
    expect(declarationsSchema.safeParse({ ...declarations, aiVisualUse: "yes" }).success).toBe(false);
  });

  it("POLICY: allows minor AI assistance without automatic rejection and warns on substantial use", () => {
    const minor = submissionReviewSchema.safeParse({
      ...validSubmission,
      declarations: {
        ...declarations,
        aiVisualUse: "minor_supporting",
        aiVisualUseExplanation: "AI cleanup used on a few background plates; all animation is hand-made.",
      },
    });
    expect(minor.success).toBe(true);

    const minorWithoutExplanation = submissionReviewSchema.safeParse({
      ...validSubmission,
      declarations: { ...declarations, aiVisualUse: "minor_supporting", aiVisualUseExplanation: "" },
    });
    expect(minorWithoutExplanation.success).toBe(true);

    const substantial = submissionReviewSchema.safeParse({
      ...validSubmission,
      declarations: { ...declarations, aiVisualUse: "substantial", aiVisualUseExplanation: "Most VFX shots." },
    });
    expect(substantial.success).toBe(true);
    expect(AI_VISUAL_USE_SUBSTANTIAL_WARNING).toMatch(/may not qualify/);

    const tooLong = submissionReviewSchema.safeParse({
      ...validSubmission,
      declarations: { ...declarations, aiVisualUse: "minor_supporting", aiVisualUseExplanation: "x".repeat(2001) },
    });
    expect(tooLong.success).toBe(false);
  });

  it("rejects submissions missing rights confirmations or guidelines acceptance", () => {
    expect(
      submissionReviewSchema.safeParse({ ...validSubmission, declarations: { ...declarations, isOriginalWork: false } })
        .success,
    ).toBe(false);
    expect(
      submissionReviewSchema.safeParse({
        ...validSubmission,
        declarations: { ...declarations, hasArtworkPermission: false },
      }).success,
    ).toBe(false);
    expect(submissionReviewSchema.safeParse({ ...validSubmission, guidelinesAccepted: false }).success).toBe(false);
    expect(
      submissionReviewSchema.safeParse({
        ...validSubmission,
        basic: { ...basic, additionalGenreIds: [genreA] },
      }).success,
    ).toBe(false);
  });

  it("allows saving a minimal draft with only a title (declaration defaults are never preselected)", () => {
    const minimalDraft = {
      title: "Untitled Work in Progress",
      tagline: "",
      synopsis: "",
      releaseYear: null,
      runtimeMinutes: null,
      primaryGenreId: null,
      additionalGenreIds: [],
      country: "",
      language: "",
      credits: { directors: [], writers: [], producers: [], cast: [], productionCompany: "" },
      posterPath: "",
      releaseInfo: "",
      stills: [],
      trailerUrl: "",
      viewingUrl: "",
      officialWebsiteUrl: "",
      declarations: { ...EMPTY_DECLARATIONS },
      creativeProcessNotes: "",
    };
    const parsed = draftSaveSchema.safeParse(minimalDraft);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.declarations.aiVisualUse).toBe("");
    expect(draftSaveSchema.safeParse({ ...minimalDraft, title: "" }).success).toBe(false);

    // Exercise the actual server action schema: incomplete credits must not
    // prevent the first draft save (which creates the ID for the artwork).
    const payload = { ...minimalDraft, productionCompany: "", releaseYear: 2028 };
    expect(draftPayloadSchema.safeParse(payload).success).toBe(true);
    expect(draftPayloadSchema.safeParse({ ...payload, releaseYear: null }).success).toBe(true);
    expect(draftPayloadSchema.safeParse({ ...payload, releaseYear: 2101 }).success).toBe(false);
    expect(draftPayloadSchema.safeParse({ ...payload, title: "" }).success).toBe(false);
    expect(draftPayloadSchema.safeParse({ ...payload, viewingUrl: "http://example.com" }).success).toBe(false);
    expect(creditsSchema.safeParse(payload.credits).success).toBe(false);
  });

  it("revision proposals carry a current Human-Created Film Policy AI-use disclosure", () => {
    const validRevision = {
      ...basic,
      release_year: 2025,
      runtime_minutes: 14,
      primary_genre_id: genreA,
      genre_ids: [genreA, genreB],
      country: "United Kingdom",
      language: "English",
      production_company: "Tiny Cinema Pictures",
      release_info: "",
      creative_process_notes: "Animation drawn by hand.",
      trailer_url: "",
      viewing_url: "https://vimeo.com/76979871",
      official_website_url: "",
      poster_path: "user/film/poster.png",
      credits: [{ person_name: "Jane Doe", credit_type: "director", display_order: 0 }],
      media: [],
      is_original_work: true,
      has_artwork_permission: true,
      is_publicly_available: false,
      has_mature_content: false,
      has_graphic_violence: false,
      has_sensitive_subject: false,
      ai_visual_use: "none",
      ai_visual_use_explanation: "",
    };
    expect(revisionProposedDataSchema.safeParse(validRevision).success).toBe(true);
    expect(
      revisionProposedDataSchema.safeParse({ ...validRevision, ai_visual_use: "minor_supporting", ai_visual_use_explanation: "Minor cleanup." }).success,
    ).toBe(true);
    expect(
      revisionProposedDataSchema.safeParse({ ...validRevision, ai_visual_use: "yes" }).success,
    ).toBe(false);
    expect(
      revisionProposedDataSchema.safeParse({ ...validRevision, ai_policy_version: "old-version" }).success,
    ).toBe(true);
    expect(
      revisionProposedDataSchema.safeParse({ ...validRevision, ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION })
        .success,
    ).toBe(true);
    // The database trigger serialises "No" explanations as JSON null.
    const nullExplanation = revisionProposedDataSchema.safeParse({
      ...validRevision,
      ai_visual_use_explanation: null,
    });
    expect(nullExplanation.success).toBe(true);
    if (nullExplanation.success) expect(nullExplanation.data.ai_visual_use_explanation).toBe("");
    // Legacy/ordinary proposals may omit the disclosure and inherit the original.
    const { ai_visual_use: _use, ai_visual_use_explanation: _explanation, ...withoutDisclosure } = validRevision;
    void _use;
    void _explanation;
    expect(revisionProposedDataSchema.safeParse(withoutDisclosure).success).toBe(true);
  });
});

describe("Human-Created Film Policy constants", () => {
  it("contains the required statement and version", () => {
    expect(HUMAN_CREATED_FILM_POLICY_STATEMENT).toBe(
      "Indie Society is a platform dedicated to human creativity and independent filmmaking. We welcome films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals make up a substantial part of the creative work. Our focus is on celebrating real filmmakers, original storytelling, and human artistic expression.",
    );
    expect(HUMAN_CREATED_FILM_POLICY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
  });

  it("lists allowed and prohibited AI use and includes the violation category", () => {
    expect(HUMAN_CREATED_FILM_ALLOWED_EXAMPLES.length).toBeGreaterThan(5);
    expect(HUMAN_CREATED_FILM_ALLOWED_EXAMPLES.join(" ")).toMatch(/Traditional filmmaking and animation/);
    expect(HUMAN_CREATED_FILM_ALLOWED_EXAMPLES.join(" ")).toMatch(/AI-assisted editing, restoration, or cleanup/);
    expect(HUMAN_CREATED_FILM_ALLOWED_EXAMPLES.join(" ")).toMatch(/Minor AI-generated visual effects/);
    expect(HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES.join(" ")).toMatch(/primarily AI-generated/);
    expect(HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES.join(" ")).toMatch(/substantial AI-generated scenes/);
    expect(HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES.join(" ")).toMatch(/Misrepresenting the extent/);
    expect(MODERATION_VIOLATION_CATEGORIES).toContain(AI_VISUALS_VIOLATION_CATEGORY);
    expect(isModerationViolationCategory("ai_generated_visuals")).toBe(true);
    expect(isModerationViolationCategory("made_up")).toBe(false);
    expect(violationCategoryLabel("ai_generated_visuals")).toBe("Primarily or substantially AI-generated visuals");
    expect(violationCategoryLabel(null)).toBeNull();
  });
});

describe("query parameter parsing", () => {
  it("normalises and sanitises film search params", () => {
    expect(parseFilmSearchParams({})).toEqual({
      q: "",
      genre: undefined,
      country: undefined,
      language: undefined,
      year: undefined,
      runtime: undefined,
      sort: "recent",
      page: 1,
    });
    const parsed = parseFilmSearchParams({
      q: ["  night%_owl (2025)  ", "ignored"],
      genre: "science-fiction",
      year: "2024",
      runtime: "mid",
      sort: "title_asc",
      page: "3",
    });
    expect(parsed).toEqual({
      q: "night owl 2025",
      genre: "science-fiction",
      year: 2024,
      runtime: "mid",
      sort: "title_asc",
      page: 3,
    });
  });

  it("falls back safely for invalid film params", () => {
    const parsed = parseFilmSearchParams({
      genre: "../../etc",
      year: "999",
      runtime: "epic",
      sort: "random",
      page: "-5",
    });
    expect(parsed).toEqual({
      q: "",
      genre: undefined,
      year: undefined,
      runtime: undefined,
      sort: "recent",
      page: 1,
    });
    expect(parseFilmSearchParams({ page: "99999" }).page).toBe(1);
    expect(parseFilmSearchParams({ runtime: "under10" }).runtime).toBe("under10");
    expect(buildFilmsHref(parseFilmSearchParams({ runtime: "under10" }), {})).toBe("/films?runtime=under10");
    expect(parseFilmSearchParams({ runtime: "feature" }).runtime).toBe("feature");
    expect(parseFilmSearchParams({ runtime: "short" }).runtime).toBe("short");
  });

  it("builds shareable film URLs preserving filters", () => {
    const current = parseFilmSearchParams({ q: "owl", genre: "drama", year: "2024", sort: "year_desc", page: "2" });
    expect(buildFilmsHref(current, { page: undefined })).toBe("/films?q=owl&genre=drama&year=2024&sort=year_desc");
    expect(buildFilmsHref(current, { genre: undefined })).toBe("/films?q=owl&year=2024&sort=year_desc&page=2");
    expect(buildFilmsHref(parseFilmSearchParams({}), {})).toBe("/films");
    expect(buildFilmsHref(parseFilmSearchParams({}), { page: 3 })).toBe("/films?page=3");
  });

  it("parses filmmaker and admin queue params", () => {
    expect(parseFilmmakerSearchParams({ q: " jane ", page: "2" })).toEqual({ q: "jane", page: 2 });
    expect(parseFilmmakerSearchParams({ page: "abc" })).toEqual({ q: "", page: 1 });
    expect(parseAdminQueueParams({})).toEqual({ status: "pending_review", page: 1 });
    expect(parseAdminQueueParams({ status: "approved", page: "4" })).toEqual({ status: "approved", page: 4 });
    expect(parseAdminQueueParams({ status: "bogus", page: "0" })).toEqual({ status: "pending_review", page: 1 });
    expect(parseAdminQueueParams({ status: "all" })).toEqual({ status: "all", page: 1 });
  });
});

describe("community reports", () => {
  it("accepts all documented reasons including suspected AI-generated visuals", () => {
    expect(REPORT_REASON_LABELS.ai_generated_visuals).toBe(
      "Suspected primarily/substantially AI-generated visuals",
    );
    for (const reason of ["copyright", "misleading", "inappropriate", "harassment", "ai_generated_visuals", "other"]) {
      const details = reason === "other" || reason === "ai_generated_visuals" ? "Enough detail to explain." : "";
      expect(
        reportSchema.safeParse({ targetType: "film", targetId: filmId, reason, details }).success,
      ).toBe(true);
    }
  });

  it("requires descriptive details for AI and Other reports and validates targets", () => {
    const ai = reportSchema.safeParse({
      targetType: "film",
      targetId: filmId,
      reason: "ai_generated_visuals",
      details: "short",
    });
    expect(ai.success).toBe(false);
    expect(
      reportSchema.safeParse({ targetType: "film", targetId: filmId, reason: "other", details: "" }).success,
    ).toBe(false);
    expect(
      reportSchema.safeParse({ targetType: "user", targetId: filmId, reason: "copyright", details: "" }).success,
    ).toBe(false);
    expect(
      reportSchema.safeParse({ targetType: "film", targetId: "not-a-uuid", reason: "copyright", details: "" })
        .success,
    ).toBe(false);
    expect(reportUpdateSchema.safeParse({ reportId: filmId, status: "resolved", resolutionNotes: "Done." }).success).toBe(
      true,
    );
    expect(reportUpdateSchema.safeParse({ reportId: filmId, status: "bogus", resolutionNotes: "" }).success).toBe(
      false,
    );
  });
});

describe("moderation validation", () => {
  it("requires feedback when rejecting or requesting changes", () => {
    expect(
      moderationDecisionSchema.safeParse({
        filmId,
        decision: "rejected",
        filmmakerFeedback: "",
        privateNotes: "",
        reason: "",
        violationCategory: "",
      }).success,
    ).toBe(false);
    expect(
      moderationDecisionSchema.safeParse({
        filmId,
        decision: "changes_requested",
        filmmakerFeedback: "Please expand the synopsis.",
        privateNotes: "",
        reason: "",
        violationCategory: "",
      }).success,
    ).toBe(true);
  });

  it("allows the AI-generated visual content category only with a rejection", () => {
    const rejected = moderationDecisionSchema.safeParse({
      filmId,
      decision: "rejected",
      filmmakerFeedback: "Rejected under the Human-Created Film Policy: substantial AI-generated visuals.",
      privateNotes: "Human review notes",
      reason: "AI visuals",
      violationCategory: "ai_generated_visuals",
    });
    expect(rejected.success).toBe(true);

    const withApproval = moderationDecisionSchema.safeParse({
      filmId,
      decision: "approved",
      filmmakerFeedback: "",
      privateNotes: "",
      reason: "",
      violationCategory: "ai_generated_visuals",
    });
    expect(withApproval.success).toBe(false);

    const withChanges = moderationDecisionSchema.safeParse({
      filmId,
      decision: "changes_requested",
      filmmakerFeedback: "Please replace the poster.",
      privateNotes: "",
      reason: "",
      violationCategory: "rights_issue",
    });
    expect(withChanges.success).toBe(false);

    const invalidCategory = moderationDecisionSchema.safeParse({
      filmId,
      decision: "rejected",
      filmmakerFeedback: "Rejected.",
      privateNotes: "",
      reason: "",
      violationCategory: "made_up",
    });
    expect(invalidCategory.success).toBe(false);
  });

  it("validates revision decisions, featured actions and role changes", () => {
    const revisionId = "44444444-4444-4444-8444-444444444444";
    expect(
      revisionDecisionSchema.safeParse({
        revisionId,
        decision: "rejected",
        feedback: "",
        privateNotes: "",
        violationCategory: "",
      }).success,
    ).toBe(false);
    expect(
      revisionDecisionSchema.safeParse({
        revisionId,
        decision: "rejected",
        feedback: "Proposed changes do not qualify under the Human-Created Film Policy.",
        privateNotes: "",
        violationCategory: "ai_generated_visuals",
      }).success,
    ).toBe(true);
    expect(
      revisionDecisionSchema.safeParse({
        revisionId,
        decision: "approved",
        feedback: "",
        privateNotes: "",
        violationCategory: "ai_generated_visuals",
      }).success,
    ).toBe(false);

    expect(featuredActionSchema.safeParse({ filmId, featured: true, order: 1 }).success).toBe(true);
    expect(featuredActionSchema.safeParse({ filmId, featured: true, order: -1 }).success).toBe(false);
    expect(featuredActionSchema.safeParse({ filmId, featured: false, order: null }).success).toBe(true);
    expect(roleChangeSchema.safeParse({ userId: filmId, role: "moderator" }).success).toBe(true);
    expect(roleChangeSchema.safeParse({ userId: filmId, role: "superuser" }).success).toBe(false);
  });
});
