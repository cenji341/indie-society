import { ResponsiveImage } from "@/components/ui/responsive-image";
import { publicStorageUrl } from "@/lib/utils/storage";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { getInitials } from "@/lib/utils/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Follow } from "@/components/shared/follow";
import { Pagination } from "@/components/shared/pagination";
import { followStates } from "@/lib/queries/follows";
import { createPublicClient } from "@/lib/supabase/public";

export const metadata = { robots: { index: false, follow: false } };
const pageSize = 20;

type Props = {
  params: Promise<{ username: string; direction: string }>;
  searchParams: Promise<{ page?: string }>;
};

type Member = { id: string; username: string; avatar_path: string | null; display_name: string };

function MemberAvatar({ member }: { member: Member }) {
  const url = publicStorageUrl("avatars", member.avatar_path);
  const styles = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-elevated object-cover text-sm";
  return url
    ? <ResponsiveImage src={toOptimizedImageSrc(url) ?? url} alt="" width={40} height={40} className={styles} />
    : <span aria-hidden="true" className={styles}>{getInitials(member.display_name || member.username)}</span>;
}

export default async function Connections({ params, searchParams }: Props) {
  const { username, direction } = await params;
  if (!/^[a-z0-9_]{3,30}$/.test(username) || !["followers", "following"].includes(direction)) notFound();
  const page = Number((await searchParams).page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1000000) notFound();
  const base = `/members/${username}`;
  const hrefFor = (n: number) => `${base}/${direction}?page=${n}`;
  const incoming = direction === "followers";
  const owner = incoming ? "following_id" : "follower_id";
  const other = incoming ? "follower_id" : "following_id";
  const client = createPublicClient();
  const { data: profile, error: lookupError } = await client.from("profiles").select("id").eq("username", username).maybeSingle<{ id: string }>();
  if (lookupError) throw new Error("Unable to load profile.");
  if (!profile) notFound();
  const start = (page - 1) * pageSize;
  const { data, count, error } = await client.from("profile_follows")
    .select(`member:profiles!${other}!inner(id,username,display_name,avatar_path)`, { count: "exact" })
    .eq(owner, profile.id).order(other).range(start, start + pageSize - 1)
    .overrideTypes<{ member: Member }[], { merge: false }>();
  const members = (data ?? []).map(row => row.member);
  const { viewerId, states } = await followStates(members.map(member => member.id));
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-8">
      <Link href={base} className="break-all text-secondary hover:underline">@{username}</Link>
      <h1 className="display-title my-6 text-4xl">{incoming ? "Followers" : "Following"}</h1>
      {error ? <p role="alert">Couldn’t load this list. <a className="underline" href={hrefFor(page)}>Retry</a></p>
        : members.length ? (
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {members.map(member => (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <MemberAvatar member={member} />
                <Link className="min-w-0 flex-1 basis-32 break-words hover:underline" href={`/members/${member.username}`}>
                  <strong>{member.display_name.trim() || member.username}</strong>
                  <span className="block text-sm text-secondary">@{member.username}</span>
                </Link>
                <Follow username={member.username} viewerId={viewerId} state={states.get(member.id)} returnTo={hrefFor(page)} />
              </li>
            ))}
          </ul>
        ) : page > 1 ? <Link className="underline" href={hrefFor(1)}>Back to the first page</Link>
          : <p className="text-secondary">{incoming ? "No followers yet." : "Not following anyone yet."}</p>}
      <Pagination page={page} pageCount={Math.ceil((count ?? 0) / pageSize)} hrefFor={hrefFor} className="mt-6" />
    </section>
  );
}
