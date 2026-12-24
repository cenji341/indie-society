import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAuthContext: vi.fn() }));

import { getAuthContext } from "@/lib/auth/session";
import {
  confirmManualYoutubeRightsAction,
  prepareManualYoutubeUploadAction,
} from "@/lib/actions/youtube";

const mockedGetAuthContext = vi.mocked(getAuthContext);

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const memberContext = {
  user: { id: "11111111-1111-4111-8111-111111111111" },
  profile: {
    id: "11111111-1111-4111-8111-111111111111",
    username: "member",
    display_name: "Member",
    bio: null,
    avatar_path: null,
    location: null,
    website_url: null,
    social_links: {},
    role: "member" as const,
    email_notifications_enabled: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
};
const moderatorContext = {
  ...memberContext,
  profile: { ...memberContext.profile, role: "moderator" as const, username: "moderator" },
};

afterEach(() => {
  mockedGetAuthContext.mockReset();
});

describe("YouTube manual preparation server action authorization", () => {
  it("requires authentication and staff role before touching the database", async () => {
    mockedGetAuthContext.mockResolvedValue(null);
    await expect(
      prepareManualYoutubeUploadAction({}, formData({ workSelect: "film:11111111-1111-4111-8111-111111111111" })),
    ).resolves.toMatchObject({ error: "Sign in again." });

    mockedGetAuthContext.mockResolvedValue(memberContext as never);
    await expect(
      prepareManualYoutubeUploadAction({}, formData({ workSelect: "film:11111111-1111-4111-8111-111111111111" })),
    ).resolves.toMatchObject({ error: "Staff access required." });
    await expect(
      confirmManualYoutubeRightsAction(
        {},
        formData({ uploadId: "22222222-2222-4222-8222-222222222222", rightsConfirmed: "on" }),
      ),
    ).resolves.toMatchObject({ error: "Staff access required." });
  });

  it("validates staff input before creating or modifying upload records", async () => {
    mockedGetAuthContext.mockResolvedValue(moderatorContext as never);
    await expect(prepareManualYoutubeUploadAction({}, formData({ workSelect: "not-a-work" }))).resolves.toMatchObject({
      error: "Choose an approved work to prepare for manual upload.",
    });
    await expect(
      confirmManualYoutubeRightsAction(
        {},
        formData({ uploadId: "22222222-2222-4222-8222-222222222222" }),
      ),
    ).resolves.toMatchObject({
      error: "Confirm that you reviewed the authorization evidence and rights declarations for this work.",
    });
    await expect(
      confirmManualYoutubeRightsAction(
        {},
        formData({ uploadId: "not-a-uuid", rightsConfirmed: "on" }),
      ),
    ).resolves.toMatchObject({ error: "Invalid upload." });
  });
});
