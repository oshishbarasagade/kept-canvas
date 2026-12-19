import { defineConfig } from "@playwright/test";

// Runs against the real production build, because the service worker only exists there.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  fullyParallel: true,
  workers: 4,
  use: {
    baseURL: "http://localhost:3217",
    // The installed Chrome. Playwright's own Chromium cannot play MP4.
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "node scripts/serve.mjs",
    url: "http://localhost:3217",
    env: { PORT: "3217" },
    reuseExistingServer: false,
  },
});
