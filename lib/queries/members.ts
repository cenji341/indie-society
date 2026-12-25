import "server-only";
import { cache } from "react";
import { cachedPublic } from "@/lib/cache/public-content";
import { createPublicClient } from "@/lib/supabase/public";
import type { Profile, PublishedFilm } from "@/types/domain";

export interface PublicMemberData {
  profile: Profile;
  films: PublishedFilm[];
}

const getPublicMemberCached = cachedPublic(
  async (username: string): Promise<PublicMemberData | null> => {
    if (!/^[a-z0-9_]{3,30}$/.test(username)) return null;
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, username, display_name, bio, avatar_path, location, website_url, social_links, role, created_at, updated_at")
      .eq("username", username)
      .maybeSingle();
    if (!data) return null;
    const profile = data as unknown as Profile;
    let films: PublishedFilm[] = [];
    if (profile.role === "filmmaker") {
      const { data: filmRows } = await supabase
        .from("published_films")
        .select("*")
        .eq("filmmaker_username", profile.username)
        .order("published_at", { ascending: false });
      films = (filmRows ?? []) as unknown as PublishedFilm[];
    }
    return { profile, films };
  },
  ["public-member-by-username"],
  { revalidate: 120, tags: ["public-filmmakers", "public-films"] },
);

export const getPublicMember = cache(
  async (username: string): Promise<PublicMemberData | null> => getPublicMemberCached(username),
);
