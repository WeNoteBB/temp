import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry"
  },
  webServer: [
    {
      command: "npm run dev:server",
      url: "http://localhost:8787/healthz",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        OCR_PROVIDER: "mock",
        AI_PROVIDER: "mock",
        DATABASE_PATH: "./data/e2e.db",
        UPLOAD_DIR: "./data/e2e-uploads"
      }
    },
    {
      command: "npm run dev:web",
      url: "http://localhost:5173",
      reuseExistingServer: false,
      timeout: 120_000
    }
  ]
});
