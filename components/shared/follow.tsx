"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setFollow } from "@/lib/actions/follows";
import type { FollowState } from "@/lib/queries/follows";

export function Follow({ username, viewerId, state, counts = false, returnTo }: {
  username: string;
  viewerId?: string;
  state?: FollowState;
  counts?: boolean;
  returnTo?: string;
}) {
  const path = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [followed, setFollowed] = useOptimistic(state?.followed ?? false);
  const base = `/members/${username}`;
  if (!state) return <p role="alert" className="text-sm text-secondary">Follow status unavailable. <button className="underline" onClick={() => router.refresh()}>Retry</button></p>;
  const own = viewerId === state.member_id;
  const total = state.followers + Number(followed) - Number(state.followed);

  function toggle(target: string, actor: string) {
    if (pending) return;
    setError("");
    start(async () => {
      setFollowed(!followed);
      try {
        setError(await setFollow(actor, target, !followed) ?? "");
      } catch {
        setError("Couldn’t confirm the change. Refresh to check and try again.");
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {counts && <>
        <Link className="py-3 hover:underline" href={base + "/followers"}><strong>{total}</strong> {total === 1 ? "follower" : "followers"}</Link>
        <Link className="py-3 hover:underline" href={base + "/following"}><strong>{state.following}</strong> following</Link>
      </>}
      {own ? counts && <Button asChild size="sm" variant="outline"><Link href={path.startsWith("/filmmakers/") ? "/dashboard/filmmaker" : "/dashboard/settings"}>Edit profile</Link></Button>
        : viewerId ? (
          <Button type="button" className="min-w-28" size="sm" variant={followed ? "secondary" : "primary"}
            aria-label={followed ? `Following @${username}, unfollow` : `Follow @${username}`}
            aria-busy={pending} aria-disabled={pending} aria-pressed={followed} onClick={() => toggle(state.member_id, viewerId)}>
            {followed ? "Following" : "Follow"}
          </Button>
        ) : (
          <Button asChild size="sm"><Link aria-label={`Follow @${username} — log in`} href={`/login?next=${encodeURIComponent(returnTo ?? path)}`}>Follow</Link></Button>
        )}
      <span role="status" className="sr-only">{pending ? "Updating" : followed ? `Following @${username}` : `Not following @${username}`}</span>
      {error && <span role="alert" className="basis-full text-secondary">{error}</span>}
    </div>
  );
}
