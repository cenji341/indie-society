import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAuthContext: vi.fn() }));

import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  removeWebsiteOnlyExceptionAction,
  setWebsiteOnlyExceptionAction,
} from "@/lib/actions/website-only";
import {
  confirmManualYoutubeRightsAction,
  unpublishManualYoutubeUploadAction,
} from "@/lib/actions/youtube";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedCreateClient = vi.mocked(createClient);

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const WORK_ID = "11111111-1111-4111-8111-111111111111";
const UPLOAD_ID = "22222222-2222-4222-8222-222222222222";

const baseProfile = {
  id: WORK_ID,
  username: "user",
  display_name: "User",
  bio: null,
  avatar_path: null,
  location: null,
  website_url: null,
  social_links: {},
  role: "member" as const,
  email_notifications_enabled: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function contextFor(role: "member" | "filmmaker" | "moderator" | "admin") {
  return {
    user: { id: WORK_ID },
    profile: { ...baseProfile, role },
  };
}

afterEach(() => {
  mockedGetAuthContext.mockReset();
  mockedCreateClient.mockReset();
});

describe("Website-only admin server actions", () => {
  it("requires an administrator before touching the database", async () => {
    mockedGetAuthContext.mockResolvedValue(null);
    await expect(
      setWebsiteOnlyExceptionAction({}, formData({ workType: "film", targetId: WORK_ID })),
    ).resolves.toMatchObject({ error: "Sign in again." });
    await expect(
      removeWebsiteOnlyExceptionAction({}, formData({ workType: "film", targetId: WORK_ID })),
    ).resolves.toMatchObject({ error: "Sign in again." });

    for (const role of ["member", "filmmaker", "moderator"] as const) {
      mockedGetAuthContext.mockResolvedValue(contextFor(role) as never);
      await expect(
        setWebsiteOnlyExceptionAction({}, formData({ workType: "film", targetId: WORK_ID })),
      ).resolves.toMatchObject({ error: "Administrator access required." });
      await expect(
        removeWebsiteOnlyExceptionAction({}, formData({ workType: "film", targetId: WORK_ID })),
      ).resolves.toMatchObject({ error: "Administrator access required." });
    }
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("validates required documentation fields for administrators", async () => {
    mockedGetAuthContext.mockResolvedValue(contextFor("admin") as never);
    const missing = await setWebsiteOnlyExceptionAction(
      {},
      formData({
        workType: "film",
        targetId: WORK_ID,
        internalNote: "x",
        permissionReference: "",
        websitePermissionDocumented: "",
        websitePermissionDetails: " ",
      }),
    );
    expect(missing.fieldErrors?.internalNote?.[0]).toMatch(/at least 5/i);
    expect(missing.fieldErrors?.websitePermissionDocumented?.[0]).toMatch(/documented/i);
    expect(missing.fieldErrors?.websitePermissionDetails?.[0]).toMatch(/at least 5/i);
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("saves and removes exceptions through the admin-only RPC with documented permission", async () => {
    mockedGetAuthContext.mockResolvedValue(contextFor("admin") as never);
    const rpc = vi.fn().mockResolvedValue({ error: null });
    mockedCreateClient.mockResolvedValue({ rpc } as never);

    const saved = await setWebsiteOnlyExceptionAction(
      {},
      formData({
        workType: "series",
        targetId: WORK_ID,
        internalNote: "Creator only granted website permission.",
        permissionReference: "",
        websitePermissionDocumented: "on",
        websitePermissionDetails: "Creator confirmed website feature permission in writing.",
      }),
    );
    expect(saved.success).toMatch(/Website-only exception saved/i);
    expect(rpc).toHaveBeenCalledWith("admin_set_website_only_exception", {
      p_work_type: "series",
      p_film_id: null,
      p_series_id: WORK_ID,
      p_internal_note: "Creator only granted website permission.",
      p_permission_reference: null,
      p_website_permission_documented: true,
      p_website_permission_details: "Creator confirmed website feature permission in writing.",
    });

    rpc.mockClear();
    const removed = await removeWebsiteOnlyExceptionAction(
      {},
      formData({ workType: "film", targetId: WORK_ID, reason: "" }),
    );
    expect(removed.success).toMatch(/Website-only exception removed/i);
    expect(rpc).toHaveBeenCalledWith("admin_remove_website_only_exception", {
      p_work_type: "film",
      p_film_id: WORK_ID,
      p_series_id: null,
      p_reason: null,
    });
  });

  it("surfaces RPC errors without claiming success", async () => {
    mockedGetAuthContext.mockResolvedValue(contextFor("admin") as never);
    const rpc = vi.fn().mockResolvedValue({ error: { code: "42501", message: "administrator access required" } });
    mockedCreateClient.mockResolvedValue({ rpc } as never);
    const result = await setWebsiteOnlyExceptionAction(
      {},
      formData({
        workType: "film",
        targetId: WORK_ID,
        internalNote: "Creator only granted website permission.",
        permissionReference: "",
        websitePermissionDocumented: "on",
        websitePermissionDetails: "Creator confirmed website feature permission in writing.",
      }),
    );
    expect(result.error).toBe("Administrator access required.");
    expect(result.success).toBeUndefined();
  });
});

describe("Website-only YouTube server action blocking", () => {
  it("blocks rights confirmation for a website-only work before calling the RPC", async () => {
    mockedGetAuthContext.mockResolvedValue(contextFor("moderator") as never);
    const rpc = vi.fn(async (name: string) => {
      if (name === "work_is_website_only") return { data: true, error: null };
      return { data: null, error: null };
    });
    mockedCreateClient.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: UPLOAD_ID,
                upload_method: "manual",
                work_type: "film",
                film_id: WORK_ID,
                episode_id: null,
                status: "queued",
              },
              error: null,
            }),
          }),
        }),
      }),
      rpc,
    } as never);

    const result = await confirmManualYoutubeRightsAction(
      {},
      formData({ uploadId: UPLOAD_ID, rightsConfirmed: "on" }),
    );
    expect(result.error).toMatch(/website-only exception/i);
    expect(rpc).toHaveBeenCalledWith("work_is_website_only", {
      p_work_type: "film",
      p_film_id: WORK_ID,
      p_episode_id: null,
    });
    expect(rpc).not.toHaveBeenCalledWith("confirm_manual_youtube_rights", expect.anything());
  });

  it("still allows manual unpublish of an existing published upload on website-only work", async () => {
    mockedGetAuthContext.mockResolvedValue(contextFor("moderator") as never);
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    mockedCreateClient.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: UPLOAD_ID,
                upload_method: "manual",
                work_type: "film",
                film_id: WORK_ID,
                episode_id: null,
                status: "published",
              },
              error: null,
            }),
          }),
        }),
      }),
      rpc,
    } as never);

    const result = await unpublishManualYoutubeUploadAction({}, formData({ uploadId: UPLOAD_ID }));
    expect(result.success).toMatch(/hidden from Indie Society/i);
    expect(rpc).toHaveBeenCalledWith("mark_youtube_upload_state", {
      p_upload_id: UPLOAD_ID,
      p_expected_status: "published",
      p_new_status: "unpublished",
    });
  });
});
