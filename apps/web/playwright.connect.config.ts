import { defineConfig } from "@playwright/test";

/**
 * GPU Connect against a REAL companion + REAL worker process (mock providers; this machine has no GPU).
 * Also writes the launch screenshots to artifacts/gpu-connect-launch/. Run: npx playwright test -c playwright.connect.config.ts
 * Needs port 7865 free and services/gpu/.venv (see docs/GPU_CONNECT.md).
 */
const PORT = 3125;
export default defineConfig({
  testDir: "./e2e",
  testMatch: /connectLive\.spec\.ts/,
  timeout: 240_000,
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, browserName: "chromium", viewport: { width: 1440, height: 900 } },
  webServer: { command: `npx next start -p ${PORT}`, port: PORT, reuseExistingServer: false, timeout: 120_000 },
});
