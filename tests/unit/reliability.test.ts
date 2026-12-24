import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const cookiesMock = vi.fn();
const createClientMock = vi.fn();
const revalidateTagMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: () => cookiesMock(),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}));
vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => revalidateTagMock(...args),
}));

import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";
import { getAuthContext } from "@/lib/auth/session";
import { revalidatePublicContent } from "@/lib/cache/public-content";

beforeEach(() => {
  cookiesMock.mockReset();
  createClientMock.mockReset();
  revalidateTagMock.mockReset();
});

describe("Supabase auth cookie detection", () => {
  it("detects real SSR session cookie names including chunked cookies", () => {
    expect(hasSupabaseAuthCookie([{ name: "sb-npxhpftsogmnwakgfrkz-auth-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-npxhpftsogmnwakgfrkz-auth-token.0" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-some-project-auth-token.1" }])).toBe(true);
  });

  it("ignores unrelated cookies, PKCE verifiers, theme preferences and empty lists", () => {
    expect(hasSupabaseAuthCookie([])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "theme" }, { name: "sidebar_state" }])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "sb-npxhpftsogmnwakgfrkz-auth-token-code-verifier" }])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "sb-ref-auth-token.abc" }])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "not-sb-ref-auth-token" }])).toBe(false);
  });
});

describe("anonymous public auth isolation", () => {
  it("returns no auth context without creating a Supabase client or calling Auth", async () => {
    cookiesMock.mockResolvedValue({
      getAll: () => [{ name: "theme", value: "dark" }],
    });
    const ctx = await getAuthContext();
    expect(ctx).toBeNull();
    expect(createClientMock).not.toHaveBeenCalled();
  });
});

describe("public cache invalidation", () => {
  it("immediately expires all public content tags by default", () => {
    revalidatePublicContent();
    expect(revalidateTagMock).toHaveBeenCalledTimes(4);
    for (const tag of ["public-home", "public-films", "public-series", "public-filmmakers"]) {
      expect(revalidateTagMock).toHaveBeenCalledWith(tag, { expire: 0 });
    }
  });

  it("deduplicates explicitly selected tags", () => {
    revalidatePublicContent(["public-films", "public-films", "public-home"]);
    expect(revalidateTagMock).toHaveBeenCalledTimes(2);
    expect(revalidateTagMock).toHaveBeenCalledWith("public-films", { expire: 0 });
    expect(revalidateTagMock).toHaveBeenCalledWith("public-home", { expire: 0 });
  });
});
