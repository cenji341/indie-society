import type { FilmCredit } from "@/types/domain";

export interface CreatorAttribution {
  displayName: string;
  username: string;
  profileUrl: string;
  websiteUrl?: string | null;
  socialLinks?: Record<string, string> | null;
}

export interface AttributionCredit {
  person_name: string;
  credit_type: string;
}

export interface GenerateYoutubeDescriptionInput {
  workType: "film" | "episode";
  title: string;
  releaseYear?: number | null;
  synopsis?: string | null;
  productionCompany?: string | null;
  copyrightNotice?: string | null;
  licenseName?: string | null;
  licenseUrl?: string | null;
  requiredAttribution?: string | null;
  creator: CreatorAttribution;
  siteUrl: string;
  workUrl: string;
  credits: Array<Pick<FilmCredit, "person_name" | "credit_type">> | AttributionCredit[];
  seriesTitle?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  seriesUrl?: string | null;
  episodeUrl?: string | null;
}

export function normalizePublicUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function uniqueNames(credits: AttributionCredit[], types: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const credit of credits) {
    if (!types.includes(credit.credit_type)) continue;
    const name = credit.person_name.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

function formatCreditList(credits: AttributionCredit[]): string[] {
  const director = uniqueNames(credits, ["director"]);
  const writer = uniqueNames(credits, ["writer"]);
  const producer = uniqueNames(credits, ["producer"]);
  const cast = uniqueNames(credits, ["cast"]);
  const other = uniqueNames(credits, ["other"]);
  const lines: string[] = [];
  if (director.length) lines.push(`Directed by: ${director.join(", ")}`);
  if (writer.length) lines.push(`Written by: ${writer.join(", ")}`);
  if (producer.length) lines.push(`Produced by: ${producer.join(", ")}`);
  if (cast.length) lines.push(`Cast: ${cast.slice(0, 8).join(", ")}`);
  if (other.length) lines.push(`Additional credits: ${other.slice(0, 8).join(", ")}`);
  return lines;
}

function socialLinkLines(links: Record<string, string> | null | undefined): string[] {
  if (!links) return [];
  const labels: Array<[string, string]> = [
    ["youtube", "YouTube"],
    ["instagram", "Instagram"],
    ["tiktok", "TikTok"],
    ["vimeo", "Vimeo"],
    ["x", "X"],
    ["letterboxd", "Letterboxd"],
  ];
  const lines: string[] = [];
  for (const [key, label] of labels) {
    const url = normalizePublicUrl(links[key]);
    if (url) lines.push(`${label}: ${url}`);
  }
  return lines;
}

/**
 * Builds the official YouTube description. Mandatory creator attribution,
 * Indie Society profile link and work page link are always included; empty
 * sections are omitted and Indie Society never claims ownership of the work.
 */
export function generateYoutubeDescription(input: GenerateYoutubeDescriptionInput): string {
  const siteUrl = input.siteUrl.replace(/\/$/, "");
  const workUrl = input.workUrl.startsWith("http")
    ? input.workUrl
    : `${siteUrl}${input.workUrl.startsWith("/") ? "" : "/"}${input.workUrl}`;
  const creatorProfileUrl = input.creator.profileUrl.startsWith("http")
    ? input.creator.profileUrl
    : `${siteUrl}${input.creator.profileUrl.startsWith("/") ? "" : "/"}${input.creator.profileUrl}`;
  const isEpisode = input.workType === "episode";
  const releaseYear = input.releaseYear ? ` (${input.releaseYear})` : "";
  const heading = isEpisode && input.seriesTitle
    ? `${input.seriesTitle}${input.seasonNumber ? ` — Season ${input.seasonNumber}` : ""}${input.episodeNumber ? `, Episode ${input.episodeNumber}` : ""}: ${input.title}`
    : `${input.title}${releaseYear}`;

  const sections: string[] = [];
  sections.push(heading);
  sections.push(
    isEpisode
      ? `An independent series episode by ${input.creator.displayName}.`
      : `An independent film by ${input.creator.displayName}.`,
  );
  const synopsis = input.synopsis?.trim();
  if (synopsis) sections.push(synopsis);

  const creditLines = formatCreditList(input.credits ?? []);
  const creatorLine = isEpisode && input.seriesTitle
    ? `Series: ${input.seriesTitle}`
    : `Created by: ${input.creator.displayName}`;
  const creditsBlock = [
    isEpisode && input.seasonNumber ? `Season: ${input.seasonNumber}` : null,
    isEpisode && input.episodeNumber ? `Episode: ${input.episodeNumber}` : null,
    creatorLine,
    input.productionCompany?.trim() ? `Production: ${input.productionCompany.trim()}` : null,
    ...creditLines,
  ].filter((line): line is string => Boolean(line));
  if (creditsBlock.length) {
    sections.push(["CREATOR & CREDITS", ...creditsBlock].join("\n"));
  }

  const followLines = [
    `Indie Society Profile: ${creatorProfileUrl}`,
    input.creator.websiteUrl && normalizePublicUrl(input.creator.websiteUrl)
      ? `Official Website: ${normalizePublicUrl(input.creator.websiteUrl)}`
      : null,
    ...socialLinkLines(input.creator.socialLinks),
  ].filter((line): line is string => Boolean(line));
  if (followLines.length) {
    sections.push(["FOLLOW THE FILMMAKER", ...followLines].join("\n"));
  }

  const watchLines = [
    isEpisode && input.seriesUrl ? `Series page: ${input.seriesUrl.startsWith("http") ? input.seriesUrl : `${siteUrl}${input.seriesUrl}`}` : null,
    isEpisode && input.episodeUrl ? `Episode page: ${input.episodeUrl.startsWith("http") ? input.episodeUrl : `${siteUrl}${input.episodeUrl}`}` : null,
    `Watch on Indie Society: ${workUrl}`,
  ].filter((line): line is string => Boolean(line));
  sections.push(["WATCH ON INDIE SOCIETY", ...watchLines].join("\n"));

  sections.push(
    [
      "ABOUT INDIE SOCIETY",
      "Indie Society is a platform for discovering independent films and supporting the filmmakers behind them.",
      siteUrl,
    ].join("\n"),
  );

  const rightsLines = [
    "This work is presented with authorization from the rights holder.",
    `© ${input.creator.displayName}${input.releaseYear ? ` ${input.releaseYear}` : ""}. All rights retained by the original creator.`,
    input.copyrightNotice?.trim() ? input.copyrightNotice.trim() : null,
    input.licenseName?.trim()
      ? `License: ${input.licenseName.trim()}${input.licenseUrl ? ` (${input.licenseUrl})` : ""}`
      : null,
    input.requiredAttribution?.trim() ? `Required attribution: ${input.requiredAttribution.trim()}` : null,
  ].filter((line): line is string => Boolean(line));
  sections.push(["RIGHTS & ATTRIBUTION", ...rightsLines].join("\n"));

  return sections.join("\n\n").slice(0, 10000);
}

export interface AttributionValidationInput {
  description: string;
  creatorDisplayName: string;
  creatorProfileUrl: string;
  workUrl: string;
}

/**
 * Verifies mandatory creator credit, profile link and work link remain in the
 * description before saving or uploading. Staff may edit surrounding copy but
 * cannot silently remove these required attribution lines.
 */
export function validateYouTubeDescriptionAttribution(input: AttributionValidationInput): string[] {
  const text = input.description;
  const missing: string[] = [];
  if (!text.includes(input.creatorDisplayName.trim())) missing.push("creator name");
  if (!text.includes(input.creatorProfileUrl)) missing.push("Indie Society profile link");
  if (!text.includes(input.workUrl)) missing.push("Indie Society work link");
  return missing;
}
