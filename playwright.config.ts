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
    { name: "desktop", testIgnore: /devices\.spec/, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testIgnore: /devices\.spec/, use: { ...devices["Pixel 7"] } },
    // Device matrix (e2e/devices.spec.ts). Chromium engine with each device's screen, touch and pixel density.
    {
      name: "watch",
      testMatch: /devices\.spec/,
      use: { viewport: { width: 198, height: 242 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["Pixel 7"].userAgent },
    },
    {
      name: "phone-landscape",
      testMatch: /devices\.spec/,
      use: { ...devices["Pixel 7 landscape"] },
    },
    {
      name: "tablet",
      testMatch: /devices\.spec/,
      use: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["Galaxy Tab S4"].userAgent },
    },
    { name: "tv-4k", testMatch: /devices\.spec/, use: { viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: `npm run start -- -p ${PORT}`, url: `${BASE}/api/health`, reuseExistingServer: !process.env.CI, timeout: 120_000, ignoreHTTPSErrors: true },
});
