import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);
const externalBaseUrl = process.env.E2E_BASE_URL?.replace(/\/$/, "");
if (externalBaseUrl) {
  const host = new URL(externalBaseUrl).hostname.toLowerCase();
  if (host === "indiesociety.online" || host === "www.indiesociety.online") {
    throw new Error("Refusing to run mutating E2E tests against the production site. Use scripts/prod-smoke.mjs for read-only production checks.");
  }
}
const baseURL = externalBaseUrl ? `${externalBaseUrl}` : `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 120_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `node scripts/run-with-env.mjs test -- next start --port ${PORT}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 90_000,
      },
});
