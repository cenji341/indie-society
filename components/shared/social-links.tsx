const LABELS: Record<string, string> = {
  instagram: "Instagram",
  x: "X",
  letterboxd: "Letterboxd",
  youtube: "YouTube",
  vimeo: "Vimeo",
  imdb: "IMDb",
};

export function SocialLinks({
  links,
  websiteUrl,
}: {
  links: Record<string, string> | null | undefined;
  websiteUrl?: string | null;
}) {
  const entries = Object.entries(links ?? {}).filter(
    ([key, value]) => LABELS[key] && typeof value === "string" && value.startsWith("https://"),
  );
  if (!websiteUrl && entries.length === 0) return null;

  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {websiteUrl ? (
        <li>
          <a
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-accent"
          >
            Website ↗
          </a>
        </li>
      ) : null}
      {entries.map(([key, value]) => (
        <li key={key}>
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-secondary underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-accent"
          >
            {LABELS[key]} ↗
          </a>
        </li>
      ))}
    </ul>
  );
}
