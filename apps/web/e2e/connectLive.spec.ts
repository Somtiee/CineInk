import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Real GPU Connect run: a real CINEINK Connect process and the real worker it starts (mock providers,
 * because this machine has no NVIDIA GPU). Nothing is scripted or faked: pairing codes are read from
 * the companion's own output. Screenshots that do not show a real GPU are labelled on the image.
 */
const ROOT = path.resolve(__dirname, "../../..");
const PY = [path.join(ROOT, "services/gpu/.venv/Scripts/python.exe"), path.join(ROOT, "services/gpu/.venv/bin/python")].find(existsSync);
const OUT = path.join(ROOT, "artifacts/gpu-connect-launch");
const ORIGIN = "http://localhost:3125";

let proc: ChildProcess | null = null;
let latestCode = "";

test.skip(!PY, "services/gpu/.venv not found");
// The local-GPU option is "coming soon" in the UI (it will move to the one-link flow); this managed-worker
// walkthrough is kept for when it ships. Re-enable by removing the next line.
test.skip(true, "Local GPU option is coming soon in the UI");
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  mkdirSync(OUT, { recursive: true });
  const home = mkdtempSync(path.join(tmpdir(), "cineink-connect-"));
  proc = spawn(PY!, ["-u", "-m", "cineink_connect", "--no-browser", "--port", "7865", "--allow-origin", ORIGIN, "--worker-providers", "mock"], {
    cwd: path.join(ROOT, "services/connect"),
    env: { ...process.env, CINEINK_CONNECT_HOME: home, CINEINK_DATA_DIR: path.join(home, "data") },
  });
  proc.stdout!.on("data", (b: Buffer) => {
    const m = b.toString().match(/Pairing code: ([A-Z0-9]{4}-[A-Z0-9]{4})/g);
    if (m) latestCode = m.at(-1)!.split(": ")[1];
  });
  for (let i = 0; i < 80 && !latestCode; i++) await new Promise((r) => setTimeout(r, 250));
  expect(latestCode, "companion printed a pairing code").not.toBe("");
});

test.afterAll(() => {
  proc?.kill(); // the managed worker's watchdog stops it too
});

async function label(page: Page, text: string) {
  await page.evaluate((t) => {
    const d = document.createElement("div");
    d.textContent = t;
    d.setAttribute("style", "position:fixed;z-index:9999;left:50%;top:76px;transform:translateX(-50%);max-width:92vw;padding:6px 14px;border-radius:999px;background:#e9b86e;color:#131311;font:600 12px/1.3 system-ui;letter-spacing:.02em;box-shadow:0 2px 10px rgba(0,0,0,.4)");
    document.body.appendChild(d);
  }, text);
}

async function pair(page: Page) {
  await page.getByRole("button", { name: /Check for CINEINK Connect/ }).click();
  await page.getByLabel("Pairing code").fill(latestCode);
  await page.getByRole("button", { name: /Pair this tab/ }).click();
}

test("overview, Vast wizard, real local connection, render, dashboard, disconnect", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cineink-theme", "dark"));
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/connect");
  await expect(page.getByRole("link", { name: /Continue without a GPU/ })).toBeVisible();
  await page.screenshot({ path: path.join(OUT, "01-gpu-connect-overview.png") });

  // Vast.ai wizard: genuine pairing with the running companion, then the instance-details step.
  await page.getByRole("button", { name: /Connect a Vast.ai GPU/ }).click();
  await pair(page);
  await expect(page.getByLabel(/Paste the SSH command/)).toBeVisible();
  await page.screenshot({ path: path.join(OUT, "02-vast-connection-wizard.png") });

  // Local: the companion starts a real worker process and runs the authenticated health checks.
  await page.getByRole("button", { name: /Back to connection options/ }).click();
  await page.getByRole("button", { name: /Connect a local GPU/ }).click();
  await page.getByRole("button", { name: /Connect and run health checks/ }).click();
  await expect(page.getByText(/Connected and verified/)).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText("Mock (no AI)").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Worker · no GPU" })).toBeVisible();

  // Generate through the connection (client-side navigation keeps the in-memory pairing).
  await page.locator('nav[aria-label="Main"] a[href="/studio"]').click();
  await page.getByRole("button", { name: "Storyboard", exact: true }).first().click();
  await page.getByRole("button", { name: /Queue render/ }).click();
  await expect(page.getByText(/needs-review/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: /Open Art Director/ }).click();
  await expect(page.getByText("Mock provider").first()).toBeVisible();
  const take = page.locator('main img[src^="data:image"]').first();
  await take.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(300);
  await label(page, "PREVIEW · real job through GPU Connect to a mock worker: no GPU, no AI. Not an SDXL render.");
  await page.screenshot({ path: path.join(OUT, "04-live-generation-result.png") });

  await page.locator('nav[aria-label="Main"] a[href="/connect"]').click();
  const openDash = page.getByRole("button", { name: /Open the GPU dashboard/ });
  await expect(openDash.or(page.getByRole("heading", { name: "Generation history" }))).toBeVisible();
  if (await openDash.isVisible()) await openDash.click();
  await expect(page.locator("tbody tr").first()).toContainText("ok", { timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await label(page, "Real connection to a CINEINK worker in mock mode on a PC without an NVIDIA GPU: no GPU telemetry exists, so none is shown.");
  await page.screenshot({ path: path.join(OUT, "03-connected-gpu-dashboard.png") });

  await page.getByRole("button", { name: /^Disconnect$/ }).click();
  await expect(page.getByText(/Disconnected\. Your projects and generated art are kept\./)).toBeVisible();
  await expect(page.getByRole("link", { name: "Worker · no GPU" })).toHaveCount(0);
});

test("mobile onboarding", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cineink-theme", "dark"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/connect");
  await expect(page.getByRole("link", { name: /Continue without a GPU/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: path.join(OUT, "05-mobile-gpu-connect.png"), fullPage: true });
});
