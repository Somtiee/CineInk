import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

// Real end-to-end media generation in the browser (Prompt 9b). Desktop only: these are slow.
test.beforeEach(() => {
  test.skip(test.info().project.name !== "desktop-1280", "Runs once, on desktop");
});

const OUT = process.env.CINEINK_E2E_OUT ?? "test-results/device-media";

async function openModule(page: Page, name: RegExp) {
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name }).first().click();
}

test("Export Studio encodes a narrated vertical MP4 on this device", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  mkdirSync(OUT, { recursive: true });
  await openModule(page, /Export/);
  await page.getByRole("radiogroup", { name: "Video format" }).getByRole("radio", { name: "9:16" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 19 * 60_000 }), page.getByRole("button", { name: /Export MP4 · 9:16/ }).click()]);
  const name = dl.suggestedFilename();
  expect(name).toMatch(/\.(mp4|webm)$/);
  await dl.saveAs(`${OUT}/${name}`);
  await expect(page.getByText(/ready: 1080×1920/)).toBeVisible();
  console.log("DEVICE-MP4", name, await page.getByText(/ready: 1080×1920/).textContent());
});

test("Voice Studio synthesises Kokoro voices on this device", async ({ page }) => {
  test.skip(!process.env.CINEINK_E2E_KOKORO, "Set CINEINK_E2E_KOKORO=1: downloads the ~90 MB model from Hugging Face");
  test.setTimeout(20 * 60_000);
  await openModule(page, /Voice/);
  await page.getByRole("button", { name: /Generate voices on this device/ }).click();
  await expect(page.getByText(/lines voiced on this device in/)).toBeVisible({ timeout: 19 * 60_000 });
  console.log("DEVICE-VOICES", await page.getByText(/lines voiced on this device in/).textContent());
  await expect(page.getByText("Synthesised on this device")).toBeVisible();
  // The motion timeline now uses the device voices.
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name: /Motion/ }).first().click();
  await expect(page.getByText(/15 shots · \d+ lines/)).toBeVisible();
});
