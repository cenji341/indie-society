import type { ModerationStatus, PublicationStatus } from "@/lib/permissions/status";

export function projectMatchesStatus(
  project: { moderation_status: ModerationStatus; publication_status: PublicationStatus },
  status: string,
): boolean {
  if (status === "all") return true;
  if (status === "published") return project.publication_status === "published";
  return project.moderation_status === status;
}
