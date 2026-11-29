import { expect, test, type Page } from "@playwright/test";

// Multi-step studio flows; the default 45 s budget is tight under full-suite load.
test.describe.configure({ timeout: 90_000 });

/** Open the flagship sample as a private copy and switch to a workspace module. */
async function openModule(page: Page, name: RegExp) {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name }).first().click();
}

test("Character Studio: render, approve, anchor and commit a reference (demo fixtures)", async ({ page }) => {
  await openModule(page, /Character Studio/);
  await expect(page.getByRole("heading", { name: "Nell", level: 2 })).toBeVisible();
  await page.getByRole("tab", { name: "References" }).click();
  await page.getByRole("button", { name: "Render turnaround" }).click();

  // The fixture lands as a pending reference, clearly labelled as not AI.
  const approve = page.getByRole("button", { name: /^Approve front/ }).first();
  await expect(approve).toBeVisible();
  await expect(page.getByText("Fixture · procedural, not AI").first()).toBeVisible();
  await approve.click();
  await page.getByRole("button", { name: /^Use front .* as anchor/ }).first().click();

  // Draft vs published: the anchor change is not used until committed.
  await expect(page.getByText(/Draft not used in renders yet/)).toBeVisible();
  await page.getByLabel("Version note").fill("first approved turnaround");
  await page.getByRole("button", { name: /^Commit v/ }).click();
  await expect(page.getByText(/Published: renders use this exact identity/)).toBeVisible();

  // Locking freezes appearance fields.
  await page.getByRole("button", { name: /Lock appearance/ }).click();
  await page.getByRole("tab", { name: "Identity" }).click();
  await expect(page.getByLabel("Hair")).toBeDisabled();
});

test("Art Director: presets, compiler preview, queue approved scenes, review and approve", async ({ page }) => {
  await openModule(page, /Art Director/);
  await expect(page.getByRole("radio", { name: /Cinematic Graphic Novel/ })).toHaveAttribute("aria-checked", "true");
  for (const name of ["Japanese Manga", "Watercolor Storybook", "Stylized 3D Animation", "Retro Comic", "Noir Illustration"]) {
    await expect(page.getByRole("radio", { name: new RegExp(name) })).toBeVisible();
  }
  // Switching preset changes what encoder 2 receives.
  await page.getByRole("radio", { name: /Noir Illustration/ }).click();
  await expect(page.getByText("noir ink illustration, black and white with a single muted spot color").first()).toBeVisible();
  await page.getByRole("radio", { name: /Cinematic Graphic Novel/ }).click();

  // Every flagship panel already has reviewed GPU art, so bulk queueing correctly finds nothing to render.
  await page.getByRole("button", { name: "Queue approved scenes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Queued 0 renders" })).toBeVisible();

  // A deliberate re-take of one panel goes through the same review gates before it can replace the art.
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name: /Storyboard/ }).first().click();
  await page.getByRole("button", { name: /Queue render \(fixture\)/ }).first().click();
  await expect(page.getByText(/Review it in the Art Director/)).toBeVisible();
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name: /Art Director/ }).first().click();
  await expect(page.getByText("needs-review").first()).toBeVisible();

  // Approval is blocked until every reviewer gate is decided.
  const review = page.getByRole("region", { name: /Artwork review/ });
  await expect(review.getByRole("button", { name: /^Approve$/ })).toBeDisabled();
  await review.getByRole("button", { name: /Unchecked → pass/ }).click();
  await review.getByRole("button", { name: /^Approve$/ }).click();
  await expect(review.getByRole("status")).toContainText(/Approved/);
});
