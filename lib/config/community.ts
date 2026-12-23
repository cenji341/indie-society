/**
 * Verified community invite. The default is the owner-supplied Discord invite;
 * an explicit NEXT_PUBLIC_DISCORD_INVITE_URL can override it. Only approved
 * HTTPS Discord invite hosts/paths are ever rendered.
 */
export const DEFAULT_DISCORD_INVITE_URL = "https://discord.gg/qPZKWvzjXE";

export function getVerifiedDiscordInviteUrl(
  raw: string | undefined = process.env.NEXT_PUBLIC_DISCORD_INVITE_URL,
): string | null {
  const candidate = (raw ?? "").trim() || DEFAULT_DISCORD_INVITE_URL;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (host === "discord.gg" && /^\/[A-Za-z0-9-]+$/.test(url.pathname)) return url.toString();
    if (
      (host === "discord.com" || host === "www.discord.com") &&
      /^\/invite\/[A-Za-z0-9-]+$/.test(url.pathname)
    ) {
      return url.toString();
    }
    return null;
  } catch {
    return null;
  }
}
