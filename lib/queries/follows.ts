import "server-only";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type FollowState = {
  member_id: string;
  followers: number;
  following: number;
  followed: boolean;
};

export async function followStates(ids: string[]) {
  const viewer = await getAuthContext();
  const states = new Map<string, FollowState>();
  let failed = false;
  if (ids.length) {
    const client = await createClient();
    const { data, error } = await client.rpc("follow_summary", { targets: ids });
    failed = Boolean(error);
    for (const row of (data ?? []) as FollowState[]) states.set(row.member_id, row);
  }
  return { viewerId: viewer?.user.id, states, failed };
}
