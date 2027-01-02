import Link from "next/link";
import { BrandMark } from "./wordmark";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { getVerifiedDiscordInviteUrl } from "@/lib/config/community";

const COLUMNS = [
  {
    heading: "Explore",
    links: [
      { href: "/films", label: "Film catalogue" },
      { href: "/series", label: "Series catalogue" },
      { href: "/filmmakers", label: "Filmmakers" },
      { href: "/submit", label: "Submit a project" },
    ],
  },
  {
    heading: "Platform",
    links: [
      { href: "/about", label: "About" },
      { href: "/guidelines", label: "Community guidelines" },
      { href: "/submission-guidelines", label: "Submission guidelines" },
      { href: "/feedback", label: "Feedback & reporting" },
      { href: "/contact", label: "Contact" },
      { href: "/support", label: "Support Indie Society" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { href: "/privacy", label: "Privacy policy" },
      { href: "/terms", label: "Terms of use" },
      { href: "/youtube-distribution-agreement", label: "YouTube distribution agreement" },
    ],
  },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  const socials: Array<{ label: string; href: string }> = [];
  const socialEnv: Array<[string, string | undefined]> = [
    ["Instagram", process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM],
    ["YouTube", process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE],
    ["Vimeo", process.env.NEXT_PUBLIC_SOCIAL_VIMEO],
  ];
  for (const [label, href] of socialEnv) {
    if (href && href.startsWith("https://")) socials.push({ label, href });
  }
  const discordUrl = getVerifiedDiscordInviteUrl();

  return (
    <footer className="safe-footer mt-auto border-t border-border-subtle bg-surface/70">
      <div className="mx-auto w-full max-w-[1800px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-x-5 gap-y-7 md:grid-cols-[1.4fr_repeat(3,1fr)] md:gap-8">
          <div className="col-span-2 max-w-sm md:col-span-1">
            <div className="flex items-center gap-2.5 text-foreground">
              <BrandMark className="h-6 w-6" />
              <span className="font-display text-xl tracking-[-0.02em]">
                Indie <span className="italic">Society</span>
              </span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-secondary">
              A home for independent cinema and the people who make it. Discover original films,
              meet their makers, and give stories outside the mainstream the audience they deserve.
            </p>
            {socials.length > 0 || discordUrl ? (
              <ul className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-secondary">
                {socials.map((social) => (
                  <li key={social.label}>
                    <a
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer me"
                      className="underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {social.label}
                    </a>
                  </li>
                ))}
                {discordUrl ? (
                  <li>
                    <a
                      href={discordUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Join Indie Society on Discord (opens in a new tab)"
                      className="inline-flex items-center gap-1.5 rounded-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-offset-2"
                    >
                      <DiscordIcon className="h-4 w-4 text-accent-hover" />
                      Discord
                    </a>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </div>

          {COLUMNS.map((column) => (
            <div key={column.heading} className={column.heading === "Legal" ? "col-span-2 md:col-span-1" : "min-w-0"}>
              <h2 className="eyebrow">{column.heading}</h2>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-secondary transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-border-subtle pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} Indie Society. All filmmaker works remain the property of their creators.{" "}
            <span className="text-secondary">Public beta</span> — the catalogue is growing.
          </p>
          <p className="flex items-center gap-2">
            <span className="accent-dot" aria-hidden="true" />
            Independent film, considered.
          </p>
        </div>
      </div>
    </footer>
  );
}
