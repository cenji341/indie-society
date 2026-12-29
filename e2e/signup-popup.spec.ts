import { expect, test } from "@playwright/test";

test.describe("First-time visitor signup popup", () => {
  test("appears after the delay, dismisses cleanly, and does not repeat across reloads or navigation", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(900);
    await expect(page.getByRole("dialog", { name: "Join Indie Society" })).toHaveCount(0);

    const dialog = page.getByRole("dialog", { name: "Join Indie Society" });
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("link", { name: "Create Free Account" })).toBeFocused();
    await expect(page.getByText(/Discover independent films/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue Watching Without an Account" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Close signup prompt" })).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

    await page.getByRole("button", { name: "Continue Watching Without an Account" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    expect(await page.evaluate(() => localStorage.getItem("indiesociety:signup-prompt:v1"))).toContain("dismissedAt");

    await page.reload();
    await page.waitForTimeout(2400);
    await expect(dialog).toHaveCount(0);

    await page.goto("/films/sintel");
    await page.waitForTimeout(2300);
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("film-player-embed")).toBeVisible();
  });

  test("supports Escape, focus restoration, outside click, and signup navigation", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      document.querySelector<HTMLAnchorElement>('a[href="/films"]')?.focus();
    });

    const dialog = page.getByRole("dialog", { name: "Join Indie Society" });
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("href") ?? null))
      .toBe("/films");

    await page.evaluate(() => {
      localStorage.removeItem("indiesociety:signup-prompt:v1");
      sessionStorage.removeItem("indiesociety:signup-prompt:v1");
    });
    await page.reload();
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await page.mouse.click(8, 8);
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("indiesociety:signup-prompt:v1"))).toContain("dismissedAt");

    await page.evaluate(() => {
      localStorage.removeItem("indiesociety:signup-prompt:v1");
      sessionStorage.removeItem("indiesociety:signup-prompt:v1");
    });
    await page.reload();
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await page.getByRole("link", { name: "Create Free Account" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    await page.waitForTimeout(2200);
    await expect(dialog).toHaveCount(0);
  });

  test("suppresses playback interruption, excluded routes, and duplicate modals on 404 pages", async ({ page }) => {
    await page.goto("/films/sintel");
    await page.getByRole("button", { name: /Play Sintel on this page/ }).click();
    await expect(page.locator('[data-testid="film-player-embed"] iframe')).toHaveCount(1);
    await page.waitForTimeout(2400);
    await expect(page.getByRole("dialog", { name: "Join Indie Society" })).toHaveCount(0);

    for (const path of ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"]) {
      await page.goto(path);
      await page.waitForTimeout(2200);
      await expect(page.getByRole("dialog", { name: "Join Indie Society" })).toHaveCount(0);
    }

    await page.goto("/films/this-film-does-not-exist");
    await expect(page.getByRole("heading", { name: /This reel isn't in the archive/ })).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);
    await page.waitForTimeout(2300);
    await expect(page.getByRole("dialog", { name: "Join Indie Society" })).toHaveCount(1);
  });

  test("fits mobile viewports without overflow and survives blocked storage", async ({ browser }) => {
    const mobileContext = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto("/");
    const dialog = mobilePage.getByRole("dialog", { name: "Join Indie Society" });
    await expect(dialog).toBeVisible({ timeout: 5000 });
    const metrics = await mobilePage.evaluate(() => {
      const rect = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        rect: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null,
      };
    });
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
    expect(metrics.rect).not.toBeNull();
    expect(metrics.rect!.left).toBeGreaterThanOrEqual(0);
    expect(metrics.rect!.right).toBeLessThanOrEqual(320);
    expect(metrics.rect!.top).toBeGreaterThanOrEqual(0);
    expect(metrics.rect!.bottom).toBeLessThanOrEqual(640);
    await mobileContext.close();

    const blockedContext = await browser.newContext();
    await blockedContext.addInitScript(() => {
      const blocked = () => {
        throw new DOMException("Storage blocked", "SecurityError");
      };
      Object.defineProperty(window, "localStorage", { configurable: true, get: blocked });
      Object.defineProperty(window, "sessionStorage", { configurable: true, get: blocked });
    });
    const blockedPage = await blockedContext.newPage();
    await blockedPage.goto("/");
    const blockedDialog = blockedPage.getByRole("dialog", { name: "Join Indie Society" });
    await expect(blockedDialog).toBeVisible({ timeout: 5000 });
    await blockedPage.getByRole("button", { name: "Continue Watching Without an Account" }).click();
    await expect(blockedDialog).toHaveCount(0);
    await blockedPage.waitForTimeout(2200);
    await expect(blockedDialog).toHaveCount(0);
    await blockedContext.close();
  });
});
