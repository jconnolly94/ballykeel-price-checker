import { randomUUID } from "node:crypto";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3107";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  use: { baseURL },
  webServer: {
    command: "npm run setup && npm start -- --port 3107",
    url: baseURL,
    reuseExistingServer: false,
    env: { BALLYKEEL_DATABASE: `.next/playwright-${randomUUID()}.sqlite` },
  },
});
