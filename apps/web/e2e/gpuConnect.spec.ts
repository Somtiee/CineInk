import { expect, test, type Page } from "@playwright/test";

/**
 * GPU Connect, browser side. These tests do NOT need a companion: they cover the GPU-free path,
 * error states (companion missing, permission denied) and the wizard against a scripted companion
 * (page.route), which is labelled as a fixture here and never used for screenshots.
 */
const COMPANION = "http://127.0.0.1:7865";

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test("GPU Connect is optional: 'Continue without a GPU' leads straight to projects", async ({ page }) => {
  await page.goto("/connect");
  await expect(page.getByRole("heading", { name: /GPU Connect/ })).toBeVisible();
  await expect(page.getByText("No GPU connected · everything else works")).toBeVisible();
  const cont = page.getByRole("link", { name: /Continue without a GPU/ });
  await expect(cont).toBeVisible();
  await noOverflow(page);
  await cont.click();
  await expect(page).toHaveURL(/\/dashboard/);
});

test("missing companion is explained, not a dead button", async ({ page }) => {
  await page.route(`${COMPANION}/**`, (r) => r.abort("connectionrefused"));
  await page.goto("/connect");
  await page.getByRole("button", { name: /Connect a Vast.ai GPU/ }).click();
  await page.getByRole("button", { name: /Advanced: connect over SSH/ }).click();
  await page.getByRole("button", { name: /Check for CINEINK Connect/ }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("CINEINK Connect isn’t running");
  await expect(page.getByText("python -m cineink_connect").first()).toBeVisible();
});

test("browser local-network permission denied is reported as such", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = ((d: PermissionDescriptor) =>
      (d.name as string) === "local-network-access" ? Promise.resolve({ state: "denied" } as PermissionStatus) : orig(d)) as typeof navigator.permissions.query;
  });
  await page.route(`${COMPANION}/**`, (r) => r.abort("accessdenied"));
  await page.goto("/connect");
  await page.getByRole("button", { name: /Connect a Vast.ai GPU/ }).click();
  await page.getByRole("button", { name: /Advanced: connect over SSH/ }).click();
  await page.getByRole("button", { name: /Check for CINEINK Connect/ }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("blocked local network access");
});

test("studio offers a contextual GPU Connect action and keeps working without a GPU", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await page.getByRole("button", { name: "Storyboard", exact: true }).first().click();
  const render = page.getByRole("button", { name: /Queue render \(fixture\)/ });
  await expect(render).toBeEnabled();
  const hint = page.getByRole("link", { name: /Connect your own GPU \(optional\)/ }).first();
  await expect(hint).toBeVisible();
  await hint.click();
  await expect(page).toHaveURL(/\/connect/);
});

test("manual artwork: upload your own illustration to a panel (no GPU)", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await page.getByRole("button", { name: "Storyboard", exact: true }).first().click();
  // A real 8x6 PNG, generated in the page so no fixture file is needed.
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 6;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ab614b";
    ctx.fillRect(0, 0, 8, 6);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Upload artwork for this panel").setInputFiles({ name: "my-panel.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByText(/Assigned “my-panel.png” to this panel/)).toBeVisible();
  await expect(page.getByText("Your artwork · uploaded").first()).toBeVisible();
  await page.getByLabel("Upload artwork for this panel").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByText(/is not a PNG, JPEG or WebP image/)).toBeVisible();
});

test.describe("wizard against a scripted companion (fixture)", () => {
  async function scripted(page: Page, scan: { known: "match" | "unknown" | "mismatch" }) {
    const keys = [{ type: "ssh-ed25519", fingerprint: "SHA256:" + "A".repeat(43) }];
    const calls: string[] = [];
    await page.route(`${COMPANION}/**`, async (r) => {
      const u = new URL(r.request().url());
      calls.push(`${r.request().method()} ${u.pathname}`);
      const json = (b: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/health") return json({ service: "cineink-connect", version: "0.2.0", pairing: "required" });
      if (u.pathname === "/v1/pair") return json({ token: "fixture_token_abcdefghijklmnop", sessionId: "s1", expiresAt: "2026-12-01T00:00:00Z" });
      if (u.pathname === "/v1/status")
        return json({
          companion: { version: "0.2.0", workerManaged: false },
          session: { id: "s1", expiresAt: "x", maxJobs: 200, jobsUsed: 0, budgetUsd: null, hourlyUsd: null, estimatedSpendUsd: null, estimateNote: "n", completed: 0, failed: 0, cancelled: 0, active: 0 },
          connection: null,
        });
      if (u.pathname === "/v1/ssh/scan") return json({ host: "ssh4.vast.ai", port: 41022, keys, known: scan.known, howToVerify: "…" });
      if (u.pathname === "/v1/ssh/trust") return json({ trusted: true });
      if (u.pathname === "/v1/connect/ssh") return json({ error: "worker_missing", detail: "The tunnel is up but no CINEINK worker answers on the remote port." }, 502);
      return json({ error: "not_found" }, 404);
    });
    await page.goto("/connect");
    await page.getByRole("button", { name: /Connect a Vast.ai GPU/ }).click();
  await page.getByRole("button", { name: /Advanced: connect over SSH/ }).click();
    await page.getByRole("button", { name: /Check for CINEINK Connect/ }).click();
    await page.getByLabel("Pairing code").fill("ABCD-EFGH");
    await page.getByRole("button", { name: /Pair this tab/ }).click();
    await page.getByLabel(/Paste the SSH command/).fill("ssh -p 41022 root@ssh4.vast.ai -L 8080:localhost:8080");
    await expect(page.getByLabel("Host")).toHaveValue("ssh4.vast.ai");
    await expect(page.getByLabel("SSH port")).toHaveValue("41022");
    await expect(page.getByText(/Ignored: -L 8080:localhost:8080/)).toBeVisible();
    await page.getByLabel(/Worker token/).fill("x".repeat(32));
    const next = page.getByRole("button", { name: /Next: verify the host/ });
    await expect(next).toBeDisabled(); // billing responsibility must be confirmed first
    await page.getByText(/I rented this instance myself/).click();
    await next.click();
    await page.getByRole("button", { name: /Read the host key/ }).click();
    return calls;
  }

  test("changed host key stops the connection", async ({ page }) => {
    const calls = await scripted(page, { known: "mismatch" });
    await expect(page.getByText("Host key changed: stopped.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Trust this key/ })).toHaveCount(0);
    expect(calls).not.toContain("POST /v1/connect/ssh");
  });

  test("unknown host needs explicit fingerprint confirmation; a failed health check is never shown as connected", async ({ page }) => {
    const calls = await scripted(page, { known: "unknown" });
    const go = page.getByRole("button", { name: /Trust this key and connect/ });
    await expect(go).toBeDisabled();
    await page.getByText(/I compared the selected fingerprint/).click();
    await go.click();
    await expect(page.locator("main").getByRole("alert")).toContainText("No CINEINK worker answering");
    await expect(page.getByText(/Connected and verified/)).toHaveCount(0);
    expect(calls).toContain("POST /v1/ssh/trust");
  });
});

test("one-click pairing link pairs automatically and removes the code from the address bar (fixture companion)", async ({ page }) => {
  const paired: string[] = [];
  await page.route(`${COMPANION}/**`, async (r) => {
    const u = new URL(r.request().url());
    const json = (b: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/v1/pair") {
      paired.push(JSON.parse(r.request().postData() ?? "{}").code);
      return json({ token: "fixture_token_abcdefghijklmnop", sessionId: "s1", expiresAt: "x" });
    }
    if (u.pathname === "/v1/status")
      return json({
        companion: { version: "0.2.1", workerManaged: false },
        session: { id: "s1", expiresAt: "x", maxJobs: 200, jobsUsed: 0, budgetUsd: null, hourlyUsd: null, estimatedSpendUsd: null, estimateNote: "n", completed: 0, failed: 0, cancelled: 0, active: 0 },
        connection: null,
      });
    return json({ error: "not_found" }, 404);
  });
  await page.goto("/connect#pair=WXYZ-2345");
  await expect(page.getByText("Paired with CINEINK Connect.")).toBeVisible();
  expect(paired).toEqual(["WXYZ-2345"]);
  expect(new URL(page.url()).hash).toBe("");
});

test("local GPU and custom server are clearly 'coming soon', never dead buttons", async ({ page }) => {
  await page.goto("/connect");
  for (const name of [/Connect a local GPU/, /Connect a custom GPU server/]) {
    const card = page.getByRole("button", { name });
    await expect(card).toContainText("Coming soon");
    await card.click();
    await expect(page.locator("#coming-soon-note")).toContainText("coming soon");
    await expect(page.getByRole("heading", { name: /Connect a GPU in this computer|Connect your own GPU server/ })).toHaveCount(0);
  }
  await page.locator("#coming-soon-note").getByRole("button", { name: "Vast.ai GPU" }).click();
  await expect(page.getByRole("heading", { name: "Connect your Vast.ai GPU" })).toBeVisible();
});
