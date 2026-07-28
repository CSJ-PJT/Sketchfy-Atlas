import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "remote-stroke.spec.ts",
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4317/sketchfy",
    screenshot: "off",
    video: "off",
    trace: "off",
  },
  projects: [
    { name: "remote-chromium-390", use: { browserName: "chromium", viewport: { width: 390, height: 844 } } },
    { name: "remote-chromium-412", use: { browserName: "chromium", viewport: { width: 412, height: 915 } } },
    { name: "remote-chromium-1440", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: "npm.cmd exec vite preview -- --host 127.0.0.1 --port 4317 --strictPort --base /sketchfy/",
    url: "http://127.0.0.1:4317/sketchfy/",
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
