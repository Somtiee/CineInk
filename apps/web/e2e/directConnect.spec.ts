import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Direct HTTPS mode against a REAL worker process (mock providers) on a different origin, exactly like a
 * tunnel URL: the browser must pass CORS and the key. (A plain-http loopback address stands in for the
 * https tunnel here; the live tunnel is checked separately against https://cineink.vercel.app.)
 */
const ROOT = path.resolve(__dirname, "../../..");
const PY = [path.join(ROOT, "services/gpu/.venv/Scripts/python.exe"), path.join(ROOT, "services/gpu/.venv/bin/python")].find(existsSync);
const KEY = "e2e_direct_key_" + "x".repeat(32);

test.skip(!PY, "services/gpu/.venv not found");
test.describe.configure({ mode: "serial" });

function freePort(): Promise<number> {
  return new Promise((res) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => res(p));
    });
  });
}

async function startWorker(cors: string): Promise<{ proc: ChildProcess; url: string }> {
  const port = await freePort();
  const data = mkdtempSync(path.join(tmpdir(), "cineink-direct-"));
  const proc = spawn(PY!, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(port)], {
    cwd: path.join(ROOT, "services/gpu"),
    env: { ...process.env, CINEINK_WORKER_TOKEN: KEY, CINEINK_PROVIDERS: "mock", CINEINK_CORS_ORIGINS: cors, CINEINK_DATA_DIR: data },
  });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    const ok = await fetch(`${url}/health`).then((r) => r.ok).catch(() => false);
    if (ok) return { proc, url };
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error("worker did not start");
}

test("Connect link: confirm, authenticated connect, render on the worker, disconnect with billing note", async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "desktop-1280", "one worker process is enough");
  const { proc, url } = await startWorker(new URL(baseURL!).origin);
  try {
    await page.goto(`/connect#worker=${encodeURIComponent(url)}&key=${KEY}`);
    // The key is removed from the address bar before anything else happens.
    await expect.poll(() => new URL(page.url()).hash).toBe("");
    await expect(page.getByRole("heading", { name: "Connect to your GPU worker?" })).toBeVisible();
    await expect(page.getByText(new URL(url).host)).toBeVisible();
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.getByText("Connected · Verified")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Direct HTTPS ·/)).toBeVisible();

    await page.locator('nav[aria-label="Main"] a[href="/studio"]').click();
    await page.getByRole("button", { name: "Storyboard", exact: true }).first().click();
    await page.getByRole("button", { name: /Queue render/ }).click();
    await page.getByRole("button", { name: /Open Art Director/ }).click();
    await expect(page.getByText("Mock provider").first()).toBeVisible({ timeout: 30_000 }); // rendered on the worker, labelled honestly

    await page.locator('nav[aria-label="Main"] a[href="/connect"]').click();
    await expect(page.locator("tbody tr").first()).toContainText("ok");
    await page.getByRole("button", { name: /^Disconnect$/ }).click();
    await expect(page.getByText(/does not stop or destroy your rented GPU/)).toBeVisible();
  } finally {
    proc.kill();
  }
});

test("a worker that doesn't allow this site is refused (CORS), and nothing shows as connected", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1280", "one worker process is enough");
  const { proc, url } = await startWorker("https://some-other-site.example");
  try {
    await page.goto(`/connect#worker=${encodeURIComponent(url)}&key=${KEY}`);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Can’t reach your worker");
    await expect(page.getByText("Connected · Verified")).toHaveCount(0);
  } finally {
    proc.kill();
  }
});

test("wrong key is rejected", async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "desktop-1280", "one worker process is enough");
  const { proc, url } = await startWorker(new URL(baseURL!).origin);
  try {
    await page.goto(`/connect#worker=${encodeURIComponent(url)}&key=${"w".repeat(43)}`);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("rejected");
    await expect(page.getByText("Connected · Verified")).toHaveCount(0);
  } finally {
    proc.kill();
  }
});

test("Vast card opens the 3-step direct setup; SSH flow is still reachable as Advanced", async ({ page }) => {
  await page.goto("/connect");
  await page.getByRole("button", { name: /Connect a Vast.ai GPU/ }).click();
  await expect(page.getByRole("heading", { name: "Connect your Vast.ai GPU" })).toBeVisible();
  await expect(page.getByText("bash CineInk/services/gpu/vast/onstart.sh")).toBeVisible();
  const go = page.getByRole("button", { name: "Connect", exact: true });
  await page.getByLabel("Connect link").fill("https://cineink.vercel.app/connect#nope");
  await expect(go).toBeDisabled(); // billing confirmation first
  await page.getByText(/I rented this GPU myself/).click();
  await go.click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Connect link isn’t valid");
  await page.getByRole("button", { name: /Advanced: connect over SSH/ }).click();
  await expect(page.getByRole("heading", { name: "Connect your Vast.ai instance" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
