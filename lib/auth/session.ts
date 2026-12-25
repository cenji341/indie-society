import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";
import type { Profile } from "@/types/domain";
import { canAdminister, canModerate, isRole } from "@/lib/permissions/roles";

export interface AuthContext {
  user: User;
  profile: Profile;
}

function normalizeProfile(raw: Record<string, unknown>): Profile {
  return {
    id: String(raw.id),
    username: String(raw.username),
    display_name: String(raw.display_name),
    bio: (raw.bio as string | null) ?? null,
    avatar_path: (raw.avatar_path as string | null) ?? null,
    location: (raw.location as string | null) ?? null,
    website_url: (raw.website_url as string | null) ?? null,
    social_links:
      raw.social_links && typeof raw.social_links === "object" && !Array.isArray(raw.social_links)
        ? (raw.social_links as Record<string, string>)
        : {},
    role: isRole(raw.role) ? raw.role : "member",
    email_notifications_enabled: raw.email_notifications_enabled !== false,
    created_at: String(raw.created_at),
    updated_at: String(raw.updated_at),
  };
}

/**
 * Returns the verified auth user and their profile for this request.
 * Uses auth.getUser() (which validates the JWT with Supabase Auth) rather than
 * trusting the cookie contents. Cached per request.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const cookieStore = await cookies();
  // Avoid a network round-trip to Supabase Auth for anonymous visitors.
  if (!hasSupabaseAuthCookie(cookieStore.getAll())) return null;

  const supabase = await createClient();
  let user = null;
  let userError: unknown = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
    userError = result.error;
  } catch (error) {
    userError = error;
  }
  if (userError || !user) {
    // Treat an invalid/expired token as signed out. Never log the token.
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, username, display_name, bio, avatar_path, location, website_url, social_links, role, email_notifications_enabled, created_at, updated_at",
    )
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) return null;
  return { user, profile: normalizeProfile(profile as Record<string, unknown>) };
});

export async function requireUser(nextPath = "/dashboard"): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  return ctx;
}

export async function requireStaff(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent("/admin")}`);
  if (!canModerate(ctx.profile.role)) redirect("/dashboard?error=forbidden");
  return ctx;
}

export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent("/admin/users")}`);
  if (!canAdminister(ctx.profile.role)) redirect("/admin?error=forbidden");
  return ctx;
}
