import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:18422",
    viewport: { width: 1280, height: 720 },
    actionTimeout: 5000,
    launchOptions: { executablePath: process.env.CHROMIUM },
  },
  webServer: { command: "node tests/server.mjs", url: "http://127.0.0.1:18422", reuseExistingServer: false },
});
