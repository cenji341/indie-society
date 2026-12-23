import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowUpRight, Calendar, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilmGrid } from "@/components/films/film-card";
import { SocialLinks } from "@/components/shared/social-links";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate, getInitials, truncate } from "@/lib/utils/format";
import { ROLE_LABELS, isRole } from "@/lib/permissions/roles";
import type { Profile, PublishedFilm } from "@/types/domain";

type PageProps = { params: Promise<{ username: string }> };

async function getPublicMember(username: string) {
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return null;
  const supabase = await createClient();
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
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const data = await getPublicMember(username);
  if (!data) return { title: "Member not found", robots: { index: false, follow: false } };
  const { profile } = data;
  return {
    title: profile.display_name,
    description: truncate(profile.bio || `${profile.display_name} on Indie Society.`, 180),
    alternates: { canonical: `/members/${profile.username}` },
    // Member profiles are public but kept out of search indexes by default.
    robots: { index: false, follow: true },
  };
}

export default async function MemberProfilePage({ params }: PageProps) {
  const { username } = await params;
  const data = await getPublicMember(username);
  if (!data) notFound();

  const { profile, films } = data;
  const avatar = publicStorageUrl("avatars", profile.avatar_path);

  return (
    <div className="container-page py-12 sm:py-16">
      <div className="grid gap-8 sm:grid-cols-[120px_minmax(0,1fr)] lg:grid-cols-[152px_minmax(0,1fr)] lg:gap-12">
        <div>
          {avatar ? (
            <Image
              src={avatar}
              alt={`${profile.display_name} profile photo`}
              width={152}
              height={152}
              priority
              className="h-28 w-28 rounded-full border border-border object-cover sm:h-[152px] sm:w-[152px]"
            />
          ) : (
            <span className="flex h-28 w-28 items-center justify-center rounded-full border border-border bg-elevated font-display text-4xl text-secondary sm:h-[152px] sm:w-[152px]">
              {getInitials(profile.display_name)}
            </span>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow flex items-center gap-2">
              <span className="accent-dot" aria-hidden="true" /> {ROLE_LABELS[isRole(profile.role) ? profile.role : "member"]}
            </span>
          </div>
          <h1 className="display-title mt-2 text-[clamp(2.2rem,5vw,3.8rem)] text-foreground">
            {profile.display_name}
          </h1>
          <p className="mt-2 text-sm text-secondary">@{profile.username}</p>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-secondary">
            {profile.location ? (
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-muted" aria-hidden="true" /> {profile.location}
              </span>
            ) : null}
            <span className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-muted" aria-hidden="true" /> Joined {formatDate(profile.created_at)}
            </span>
          </div>

          {profile.bio ? (
            <p className="mt-5 max-w-2xl whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">
              {profile.bio}
            </p>
          ) : (
            <p className="mt-5 max-w-2xl text-sm italic text-muted">This member hasn&apos;t written a bio yet.</p>
          )}

          <div className="mt-5">
            <SocialLinks links={profile.social_links} websiteUrl={profile.website_url} />
          </div>

          {profile.role === "filmmaker" ? (
            <div className="mt-6 rounded-md border border-border-subtle bg-card p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">Filmmaker on Indie Society</p>
                <p className="mt-0.5 text-xs text-secondary">See biography, website and published films.</p>
              </div>
              <Button asChild variant="secondary" size="sm" className="mt-3 sm:mt-0">
                <Link href={`/filmmakers/${profile.username}`}>
                  View filmmaker profile <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {profile.role === "filmmaker" ? (
        <section className="mt-14 border-t border-border-subtle pt-10" aria-labelledby="member-films-heading">
          <div className="mb-6 flex items-center gap-3">
            <span className="accent-dot" aria-hidden="true" />
            <h2 id="member-films-heading" className="eyebrow text-secondary">
              Published films ({films.length})
            </h2>
          </div>
          {films.length > 0 ? (
            <FilmGrid films={films} priorityCount={4} />
          ) : (
            <EmptyState
              title="No published films yet"
              description="Approved films appear here once they are published by the moderation team."
            />
          )}
        </section>
      ) : null}
    </div>
  );
}
