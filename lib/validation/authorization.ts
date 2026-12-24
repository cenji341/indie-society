import { z } from "zod";
import {
  EMPTY_RIGHTS_DECLARATIONS,
  rightsDeclarationsComplete,
  type RightsDeclarations,
} from "@/lib/policy/youtube-distribution";

export const rightsDeclarationsSchema = z.object({
  music: z.boolean(),
  footage: z.boolean(),
  artwork: z.boolean(),
  performances: z.boolean(),
  other_third_party: z.boolean(),
  notes: z.string().trim().max(2000, "Rights notes must be 2000 characters or fewer").default(""),
});

export const authorizationAcceptanceSchema = z
  .object({
    workType: z.enum(["film", "episode"]),
    filmId: z.uuid().nullable().optional(),
    episodeId: z.uuid().nullable().optional(),
    checkbox1: z.literal(true, { error: "You must agree to the YouTube Distribution Agreement." }),
    checkbox2: z.literal(true, { error: "You must confirm that you control the necessary rights." }),
    rights: rightsDeclarationsSchema,
  })
  .superRefine((data, ctx) => {
    if (!rightsDeclarationsComplete(data.rights)) {
      ctx.addIssue({ code: "custom", path: ["rights"], message: "All required rights confirmations must be accepted." });
    }
    if (data.workType === "film" && (!data.filmId || data.episodeId)) {
      ctx.addIssue({ code: "custom", path: ["filmId"], message: "Invalid film target." });
    }
    if (data.workType === "episode" && (!data.episodeId || data.filmId)) {
      ctx.addIssue({ code: "custom", path: ["episodeId"], message: "Invalid episode target." });
    }
  })

export type AuthorizationAcceptanceInput = z.infer<typeof authorizationAcceptanceSchema>;

export function validateRightsDeclarations(input: Partial<RightsDeclarations> | null | undefined): boolean {
  return rightsDeclarationsComplete(input);
}

export const removalRequestSchema = z.object({
  workType: z.enum(["film", "episode"]),
  filmId: z.uuid().nullable().optional(),
  episodeId: z.uuid().nullable().optional(),
  scope: z.enum(["youtube_only", "website_only", "both"]),
  reason: z.enum(["withdrawal", "dispute", "rights_claim", "removal", "other"]),
  details: z.string().trim().max(4000, "Details must be 4000 characters or fewer").default(""),
});

export { EMPTY_RIGHTS_DECLARATIONS };
export type { RightsDeclarations };
