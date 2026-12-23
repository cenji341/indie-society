export const ROLES = ["member", "filmmaker", "moderator", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  member: "Member",
  filmmaker: "Filmmaker",
  moderator: "Moderator",
  admin: "Administrator",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isStaff(role: Role | null | undefined): boolean {
  return role === "moderator" || role === "admin";
}

export function canAdminister(role: Role | null | undefined): boolean {
  return role === "admin";
}

export function canModerate(role: Role | null | undefined): boolean {
  return isStaff(role);
}

/** Filmmakers (and staff accounts acting as filmmakers) can create submissions. */
export function canSubmitFilms(role: Role | null | undefined): boolean {
  return role === "filmmaker" || role === "moderator" || role === "admin";
}

export function canFeatureFilms(role: Role | null | undefined): boolean {
  return role === "admin";
}
