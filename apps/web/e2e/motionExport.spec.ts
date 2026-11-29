import { expect, test, type Page } from "@playwright/test";

test.describe.configure({ timeout: 180_000 });

async function openModule(page: Page, name: RegExp) {
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name }).first().click();
}

test("Motion Studio: multitrack timeline, seeking, scene navigation, aspect, honest parallax", async ({ page }) => {
  await openModule(page, /Motion/);
  await expect(page.getByRole("heading", { name: "Cut the motion comic" })).toBeVisible();
  await expect(page.getByTestId("motion-canvas")).toBeVisible();
  await expect(page.getByText(/15 shots · 10 lines/)).toBeVisible();
  await expect(page.getByText(/not character animation/).first()).toBeVisible();
  await expect(page.getByText(/parallax needs separated foreground\/background layers/)).toBeVisible();

  const time = page.getByTestId("motion-time");
  await expect(time).toHaveText(/^0:00\.0 \/ /);
  await page.getByRole("navigation", { name: "Scenes" }).getByRole("button", { name: /^S3/ }).click();
  await expect(time).not.toHaveText(/^0:00\.0/);

  // Selecting a shot exposes trim, camera and focus controls.
  await page.getByRole("button", { name: /^Shot S1 panel 1/ }).click();
  await expect(page.getByRole("slider", { name: "Shot duration" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Camera move" })).toBeVisible();

  const vertical = page.getByRole("radiogroup", { name: "Aspect ratio" }).getByRole("radio", { name: "9:16" });
  await vertical.click();
  await expect(vertical).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("motion-canvas")).toHaveAttribute("aria-label", /Vertical/);

  // SRT from the live timeline downloads.
  const [srt] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /SRT \(this timeline\)/ }).click()]);
  expect(srt.suggestedFilename()).toMatch(/\.srt$/);
});

test("Export Studio: genuine pre-rendered files and in-browser exports", async ({ page }) => {
  await openModule(page, /Export/);
  await expect(page.getByRole("heading", { name: "Take it with you" })).toBeVisible();
  await expect(page.getByText(/pre-rendered productions/)).toBeVisible();
  // MP4 export now runs on the visitor's device (WebCodecs); the old server-render button is gone.
  await expect(page.getByRole("button", { name: /Render MP4 here/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Export MP4 · 16:9 \(1920×1080\)/ })).toBeEnabled();
  await expect(page.getByRole("radiogroup", { name: "Video format" })).toBeVisible();

  const [json] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Project JSON" }).click()]);
  expect(json.suggestedFilename()).toMatch(/\.cineink\.json$/);

  const [srt] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^SRT$/ }).click()]);
  expect(srt.suggestedFilename()).toMatch(/\.srt$/);

  const [pdf] = await Promise.all([page.waitForEvent("download", { timeout: 150_000 }), page.getByRole("button", { name: /Download PDF/ }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  const path = await pdf.path();
  const fs = await import("node:fs");
  const head = fs.readFileSync(path!).subarray(0, 5).toString();
  expect(head).toBe("%PDF-");
});
