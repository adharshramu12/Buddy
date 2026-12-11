import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);
const BASE = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

/**
 * Browser tests. Locally and in CI they run against a production build (`next start`).
 * Point E2E_BASE_URL at a deployed site to smoke-test it instead.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  fullyParallel: true,
  workers: 2, // more parallel workers overwhelm a single `next start` while it warms up
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  // PW_CHANNEL=msedge uses the installed Edge, for Windows machines that block Playwright's bundled Chromium.
  use: { baseURL: BASE, trace: "retain-on-failure", screenshot: "only-on-failure", ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: `npm run start -- -p ${PORT}`, url: `${BASE}/api/health`, reuseExistingServer: !process.env.CI, timeout: 120_000, ignoreHTTPSErrors: true },
});
