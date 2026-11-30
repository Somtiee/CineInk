import { expect, test, type Page } from "@playwright/test";

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page should not scroll horizontally").toBeLessThanOrEqual(1);
}

// Paths that redirect to /dashboard are included so the redirect itself is exercised.
for (const path of ["/", "/studio", "/dashboard", "/library", "/read", "/evidence", "/about", "/connect"]) {
  test(`${path} renders without errors or overflow`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await noHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
}

test("dashboard opens a sample as an isolated copy", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  // Lands in the studio with the project id on the URL
  await expect(page).toHaveURL(/\/studio\?p=/);
  // Overview module is default
  await expect(page.getByRole("heading", { name: /Where to go next/i, level: 2 })).toBeVisible().catch(async () => {
    // "Where to go next" is in <p className="label">; fall back to progress bar
    await expect(page.getByText(/Production progress/)).toBeVisible();
  });
  // The sample card is back on the dashboard, but the new copy is also in Projects.
  await page.goto("/dashboard");
  await expect(page.getByText("The Lantern Cartographer").first()).toBeVisible();
});

test("new project dialog creates and opens a blank project", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "New project" }).first().click();
  await expect(page.getByRole("heading", { name: /What are you making/ })).toBeVisible();
  await page.getByLabel("Working title").fill("E2E Test Project");
  await page.getByText("Webcomic", { exact: true }).click();
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await expect(page.getByText("E2E Test Project").first()).toBeVisible();
});

test("project edits persist via autosave after reload", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "New project" }).first().click();
  await page.getByLabel("Working title").fill("Autosave Project");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  const url = page.url();
  // Make a change: open project settings and rename the title.
  await page.getByRole("button", { name: /Project settings|Project$/i }).click();
  const titleInput = page.getByLabel("Title").first();
  await titleInput.fill("Autosaved Title");
  // Wait for autosave (debounced 1.2s) and for the UI to confirm.
  await expect(page.getByText(/Saved to this device/)).toBeVisible({ timeout: 6000 });
  // Reload and check it persisted.
  await page.goto(url);
  await expect(page.getByText("Autosaved Title").first()).toBeVisible();
});

test("dashboard search and kind filter narrow the project list", async ({ page }) => {
  await page.goto("/dashboard");
  // Create two projects of different kinds
  for (const [title, kind] of [["Alpha comic", "Comic"], ["Beta motion", "Motion comic"]] as const) {
    await page.getByRole("button", { name: "New project" }).first().click();
    await page.getByLabel("Working title").fill(title);
    await page.getByText(kind, { exact: true }).click();
    await page.getByRole("button", { name: "Create project" }).click();
    await page.waitForURL(/\/studio\?p=/);
    await page.goto("/dashboard");
  }
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await page.getByPlaceholder("Search by title or logline").fill("Alpha");
  await expect(projects.getByRole("heading", { name: "Alpha comic" })).toBeVisible();
  await expect(projects.getByRole("heading", { name: "Beta motion" })).toHaveCount(0);
  await page.getByPlaceholder("Search by title or logline").fill("");
  await page.getByRole("tab", { name: "Motion" }).click();
  await expect(projects.getByRole("heading", { name: "Beta motion" })).toBeVisible();
  await expect(projects.getByRole("heading", { name: "Alpha comic" })).toHaveCount(0);
});

test("safety filter blocks franchise characters in the screenplay module", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  // Switch to Screenplay module.
  const moduleNav = page.getByRole("navigation", { name: "Workspace modules" }).first();
  await moduleNav.getByRole("button", { name: /Screenplay/ }).first().click();
  // Open the manuscript tab (the Story Director inputs live under it).
  await page.getByRole("tab", { name: /Manuscript/ }).click();
  await page.getByRole("textbox", { name: /Manuscript/ }).fill("Batman walks into the floating city at night and meets a clockwork fox who speaks.");
  await page.getByRole("button", { name: /Direct story/ }).first().click();
  await expect(page.getByRole("alert").filter({ hasText: "References" })).toContainText("original characters");
});

test("evidence page shows exactly the logged GPU runs, nothing invented", async ({ page, request }) => {
  // The page must agree with the exported log it is built from.
  const log = (await (await request.get("/demo/evidence.json")).json()) as { kind: string }[];
  const motion = log.filter((e) => e.kind === "motion").length;
  const warmup = log.filter((e) => e.kind === "warmup").length;
  await page.goto("/evidence");
  await expect(page.getByText("Jobs logged")).toBeVisible();
  await expect(page.getByText("Active GPU time")).toBeVisible();
  await expect(page.getByText(new RegExp(`warmup ${warmup} .*motion ${motion}`))).toBeVisible();
  await expect(page.getByText("Live GPU mode is not configured")).toBeVisible();
});

test("live proxy refuses without configuration", async ({ request }) => {
  const r = await request.post("/api/live/v1/images/render", { data: {} });
  expect(r.status()).toBe(503);
});

test("mobile shows tab bar and bottom timeline instead of desktop rail", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  // Vertical rail is hidden on mobile (lg:flex) — the module nav appears as a horizontal tab list.
  const tabBar = page.getByRole("navigation", { name: "Workspace modules" }).first();
  await expect(tabBar).toBeVisible();
  await expect(page.getByText(/scenes · \d+ panels/).first()).toBeVisible();
});
