import { defineConfig } from "@playwright/test";

/** Visual review captures: `npm run screens` → screenshots/<width>/<page>-<theme>.png */
const PORT = 3124;
const W = [360, 390, 768, 1024, 1440];
export default defineConfig({
  testDir: "./e2e",
  testMatch: /screens\.spec\.ts/,
  timeout: 120_000,
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: { command: `npx next start -p ${PORT}`, port: PORT, reuseExistingServer: false, timeout: 120_000 },
  projects: W.map((w) => ({ name: `w${w}`, use: { browserName: "chromium" as const, viewport: { width: w, height: w < 768 ? 800 : 900 } } })),
});
