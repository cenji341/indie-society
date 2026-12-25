/**
 * Canonical production host routing for the Cloudflare Worker entry.
 * Keeps the previous Netlify contract: HTTPS apex is canonical and www (or
 * plain HTTP apex reached directly) permanently redirects preserving path/query.
 */
export const CANONICAL_PRODUCTION_HOST = "indiesociety.online";
export const PRODUCTION_WWW_HOST = "www.indiesociety.online";

export function canonicalProductionRedirect(input: string | URL): string | null {
  let url: URL;
  try {
    url = input instanceof URL ? input : new URL(input);
  } catch {
    return null;
  }
  const isWww = url.hostname.toLowerCase() === PRODUCTION_WWW_HOST;
  const isInsecureApex = url.protocol === "http:" && url.hostname.toLowerCase() === CANONICAL_PRODUCTION_HOST;
  if (!isWww && !isInsecureApex) return null;
  const target = new URL(url);
  target.protocol = "https:";
  target.hostname = CANONICAL_PRODUCTION_HOST;
  target.port = "";
  return target.toString();
}
