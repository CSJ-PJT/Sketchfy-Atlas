import { defineConfig } from "@playwright/test";

const remoteBaseUrl = process.env.SKETCHFY_MOBILE_TEST_BASE_URL;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "mobile-presence-feedback.spec.ts",
  timeout: 180_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: remoteBaseUrl ?? "http://127.0.0.1:4318/sketchfy",
    browserName: "chromium",
    ignoreHTTPSErrors: Boolean(remoteBaseUrl),
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: remoteBaseUrl ? undefined : {
    command: "npm.cmd exec vite preview -- --host 127.0.0.1 --port 4318 --strictPort --base /sketchfy/",
    url: "http://127.0.0.1:4318/sketchfy/",
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
