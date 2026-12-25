import { describe, expect, it } from "vitest";
import { HUMAN_CREATED_FILM_POLICY_VERSION } from "@/lib/policy/ai-visuals";
import {
  detectRevisionMaterialChanges,
  evaluateRevisionDisclosure,
  extractDocumentedDisclosure,
  revisionApprovalBlocker,
  revisionNeedsUpdatedDisclosure,
  type RevisionPolicyFilmFields,
} from "@/lib/policy/revision-disclosure";
import { revisionProposedDataSchema, revisionSubmissionSchema } from "@/lib/validation/film";

const publishedFilm: RevisionPolicyFilmFields = {
  owner_id: "filmmaker-1",
  ai_visual_use: "none",
  ai_visual_use_explanation: null,
  ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
  ai_confirmed_at: "2026-12-24T20:06:37.518804+00:00",
  no_ai_visuals_confirmed: true,
  no_ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
  no_ai_confirmed_at: "2026-12-24T20:06:37.518804+00:00",
  is_original_work: true,
  has_artwork_permission: true,
  guidelines_accepted_at: "2026-12-24T20:06:43.892615+00:00",
};

const metadataOnlyProposal = {
  title: "The Last Fry",
  tagline: "Updated tagline",
  synopsis: "Updated synopsis for a metadata-only revision of the published film.",
  ai_visual_use: "none",
  ai_visual_use_explanation: null,
  ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
  ai_confirmed_at: "2026-12-24T20:29:34.985228+00:00",
  is_original_work: true,
  has_artwork_permission: true,
};

describe("revision disclosure inheritance", () => {
  it("published film metadata-only revision inherits its original disclosure without re-acceptance", () => {
    const evaluation = evaluateRevisionDisclosure(publishedFilm, {
      proposed_data: metadataOnlyProposal,
      // Legacy pending revision before ai_disclosure_source existed.
      ai_disclosure_source: null,
      ai_visual_use: "none",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: "2026-12-24T20:29:34.985228+00:00",
    });
    expect(evaluation.valid).toBe(true);
    expect(evaluation.inherited).toBe(true);
    expect(evaluation.source).toBe("inherited");
    expect(evaluation.effective).toEqual({
      use: "none",
      explanation: "",
      policyVersion: HUMAN_CREATED_FILM_POLICY_VERSION,
      confirmedAt: "2026-12-24T20:06:37.518804+00:00",
    });
    expect(evaluation.material).toEqual({
      aiDisclosureChanged: false,
      rightsChanged: false,
      ownershipChanged: false,
    });
    expect(revisionNeedsUpdatedDisclosure(publishedFilm, metadataOnlyProposal)).toBe(false);
  });

  it("legacy approval under an earlier policy version stays valid for ordinary revisions", () => {
    const legacyFilm: RevisionPolicyFilmFields = {
      ...publishedFilm,
      ai_policy_version: "2026-12-23.1",
      ai_confirmed_at: "2026-12-20T10:00:00.000Z",
      no_ai_policy_version: "2026-12-23.1",
      no_ai_confirmed_at: "2026-12-20T10:00:00.000Z",
    };
    const evaluation = evaluateRevisionDisclosure(legacyFilm, {
      proposed_data: {
        ...metadataOnlyProposal,
        ai_policy_version: "2026-12-23.1",
      },
      ai_visual_use: "none",
      ai_policy_version: "2026-12-23.1",
      ai_confirmed_at: "2026-12-20T10:00:00.000Z",
    });
    expect(evaluation.valid).toBe(true);
    expect(evaluation.source).toBe("inherited");
    expect(evaluation.effective?.policyVersion).toBe("2026-12-23.1");
    expect(evaluation.effective?.confirmedAt).toBe("2026-12-20T10:00:00.000Z");
    expect(revisionNeedsUpdatedDisclosure(legacyFilm, metadataOnlyProposal)).toBe(false);
  });

  it("accepts a fully documented legacy no-AI declaration but never a bare undocumented boolean", () => {
    expect(
      extractDocumentedDisclosure({
        no_ai_visuals_confirmed: true,
        no_ai_policy_version: "2026-12-23.1",
        no_ai_confirmed_at: "2026-12-20T10:00:00.000Z",
      }),
    ).toEqual({
      use: "none",
      explanation: "",
      policyVersion: "2026-12-23.1",
      confirmedAt: "2026-12-20T10:00:00.000Z",
    });
    expect(extractDocumentedDisclosure({ no_ai_visuals_confirmed: true })).toBeNull();
    expect(extractDocumentedDisclosure({ ai_visual_use: "none" })).toBeNull();
  });

  it("requires an updated current-policy disclosure for a material AI disclosure change", () => {
    const materialProposal = {
      ...metadataOnlyProposal,
      ai_visual_use: "minor_supporting",
      ai_visual_use_explanation: "Minor generative cleanup added to two shots.",
      ai_policy_version: "old-version",
      ai_confirmed_at: "2026-12-24T20:30:00.000Z",
    };
    expect(detectRevisionMaterialChanges(publishedFilm, materialProposal).aiDisclosureChanged).toBe(true);
    expect(revisionNeedsUpdatedDisclosure(publishedFilm, materialProposal)).toBe(true);

    const staleRevision = evaluateRevisionDisclosure(publishedFilm, {
      proposed_data: materialProposal,
      ai_disclosure_source: "revision",
      ai_visual_use: "minor_supporting",
      ai_visual_use_explanation: "Minor generative cleanup added to two shots.",
      ai_policy_version: "old-version",
      ai_confirmed_at: "2026-12-24T20:30:00.000Z",
    });
    expect(staleRevision.valid).toBe(false);
    expect(staleRevision.requiresUpdatedDisclosure).toBe(true);
    expect(revisionApprovalBlocker(true, staleRevision)).toContain("materially changes");
    expect(revisionApprovalBlocker(false, null)).toBe(
      "This proposal is incomplete and cannot be approved until the required fields are provided. Reject it or ask the filmmaker to resubmit.",
    );
    expect(revisionApprovalBlocker(true, evaluateRevisionDisclosure(publishedFilm, {
      proposed_data: metadataOnlyProposal,
      ai_disclosure_source: null,
    }))).toBeNull();

    const currentRevision = evaluateRevisionDisclosure(publishedFilm, {
      proposed_data: materialProposal,
      ai_disclosure_source: "revision",
      ai_visual_use: "minor_supporting",
      ai_visual_use_explanation: "Minor generative cleanup added to two shots.",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: "2026-12-24T20:30:00.000Z",
    });
    expect(currentRevision.valid).toBe(true);
    expect(currentRevision.source).toBe("revision");
    expect(currentRevision.inherited).toBe(false);
    expect(currentRevision.effective?.use).toBe("minor_supporting");
  });

  it("requires an updated disclosure when rights or ownership declarations materially change", () => {
    const rightsChanged = { ...metadataOnlyProposal, is_original_work: false };
    expect(detectRevisionMaterialChanges(publishedFilm, rightsChanged).rightsChanged).toBe(true);
    expect(revisionNeedsUpdatedDisclosure(publishedFilm, rightsChanged)).toBe(true);

    const ownershipChanged = { ...metadataOnlyProposal, owner_id: "someone-else" };
    expect(detectRevisionMaterialChanges(publishedFilm, ownershipChanged).ownershipChanged).toBe(true);
    expect(revisionNeedsUpdatedDisclosure(publishedFilm, ownershipChanged)).toBe(true);

    const inheritedWithChange = evaluateRevisionDisclosure(publishedFilm, {
      proposed_data: rightsChanged,
      ai_disclosure_source: "inherited",
      ai_visual_use: "none",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: "2026-12-24T20:06:37.518804+00:00",
    });
    expect(inheritedWithChange.valid).toBe(false);
  });

  it("does not invent or auto-validate a missing original disclosure", () => {
    const undocumentedFilm: RevisionPolicyFilmFields = {
      ...publishedFilm,
      ai_visual_use: null,
      ai_policy_version: null,
      ai_confirmed_at: null,
      no_ai_visuals_confirmed: false,
      no_ai_policy_version: null,
      no_ai_confirmed_at: null,
    };
    expect(extractDocumentedDisclosure(undocumentedFilm)).toBeNull();
    expect(revisionNeedsUpdatedDisclosure(undocumentedFilm, { ...metadataOnlyProposal, ai_visual_use: undefined })).toBe(true);

    const missing = evaluateRevisionDisclosure(undocumentedFilm, {
      proposed_data: { title: "Metadata only", synopsis: "Updated synopsis with no disclosure." },
      ai_disclosure_source: null,
    });
    expect(missing.valid).toBe(false);
    expect(missing.requiresUpdatedDisclosure).toBe(true);

    // A genuinely new current disclosure in the revision is documented and valid.
    const documentedNew = evaluateRevisionDisclosure(undocumentedFilm, {
      proposed_data: { ...metadataOnlyProposal, ai_visual_use: "none" },
      ai_disclosure_source: "revision",
      ai_visual_use: "none",
      ai_policy_version: HUMAN_CREATED_FILM_POLICY_VERSION,
      ai_confirmed_at: "2026-12-24T20:30:00.000Z",
    });
    expect(documentedNew.valid).toBe(true);
    expect(documentedNew.source).toBe("revision");
  });

  it("keeps revision schemas compatible with inherited/legacy disclosures while enforcing rights", () => {
    const base = {
      title: "The Last Fry",
      tagline: "Updated tagline",
      synopsis: "Updated synopsis for a metadata-only revision of the published film.",
      release_year: 2026,
      runtime_minutes: 2,
      primary_genre_id: "70b1c360-02cc-4b4c-9a91-889b362600c6",
      genre_ids: ["70b1c360-02cc-4b4c-9a91-889b362600c6"],
      country: "United States",
      language: "English",
      production_company: "Vxy Studios",
      release_info: "",
      creative_process_notes: "",
      trailer_url: "",
      viewing_url: "https://www.youtube.com/watch?v=7Zg0Pu4wMmI",
      official_website_url: "",
      poster_path: "owner/film/poster.png",
      credits: [{ person_name: "Director", credit_type: "director", display_order: 0 }],
      media: [],
      is_original_work: true,
      has_artwork_permission: true,
      is_publicly_available: true,
      has_mature_content: true,
      has_graphic_violence: false,
      has_sensitive_subject: true,
      ai_visual_use: "none",
      ai_visual_use_explanation: null,
      ai_policy_version: "2026-12-23.1",
    };
    expect(revisionProposedDataSchema.safeParse(base).success).toBe(true);
    expect(revisionProposedDataSchema.safeParse({ ...base, ai_visual_use: "invalid" }).success).toBe(false);

    const submissionPayload = {
      basic: {
        title: base.title,
        tagline: base.tagline,
        synopsis: base.synopsis,
        releaseYear: base.release_year,
        runtimeMinutes: base.runtime_minutes,
        primaryGenreId: base.primary_genre_id,
        additionalGenreIds: [],
        country: base.country,
        language: base.language,
      },
      credits: { directors: ["Director"], writers: [], producers: [], cast: [], productionCompany: "" },
      media: {
        posterPath: base.poster_path,
        stills: [],
        trailerUrl: "",
        viewingUrl: base.viewing_url,
        officialWebsiteUrl: "",
      },
      declarations: {
        isOriginalWork: true,
        hasArtworkPermission: true,
        isPubliclyAvailable: true,
        hasMatureContent: true,
        hasGraphicViolence: false,
        hasSensitiveSubject: true,
        aiVisualUse: "",
        aiVisualUseExplanation: "",
      },
      creativeProcessNotes: "",
      guidelinesAccepted: false,
    };
    expect(revisionSubmissionSchema.safeParse(submissionPayload).success).toBe(true);
    expect(
      revisionSubmissionSchema.safeParse({
        ...submissionPayload,
        declarations: { ...submissionPayload.declarations, isOriginalWork: false },
      }).success,
    ).toBe(false);
  });
});
