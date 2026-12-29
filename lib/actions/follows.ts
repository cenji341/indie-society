"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";

export async function setFollow(viewerId: string, target: string, follow: boolean) {
  const viewer = await getAuthContext();
  if (!viewer || viewer.user.id !== viewerId) return "Your session changed. Refresh and sign in again.";
  if (!z.string().uuid().safeParse(target).success || target === viewerId || typeof follow !== "boolean") {
    return "This account can’t be followed.";
  }
  const client = await createClient();
  const edges = client.from("profile_follows");
  const { error } = follow
    ? await edges.insert({ following_id: target })
    : await edges.delete().eq("follower_id", viewerId).eq("following_id", target);
  refresh();
  if (error && !(follow && error.code === "23505")) return "Couldn’t update this follow. Please try again.";
  return null;
}
