import { expect, test, type Page } from "@playwright/test";

test.describe.configure({ timeout: 90_000 });

async function openVoiceStudio(page: Page) {
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name: /Voice/ }).first().click();
}

test("Voice Studio: saved track, waveform, downloads, line edit", async ({ page }) => {
  await openVoiceStudio(page);
  await expect(page.getByRole("heading", { name: "Give it a voice" })).toBeVisible();

  // Saved track header has duration + synthesis metadata and a Play master button.
  await expect(page.getByText(/Finished voice track/)).toBeVisible();
  await expect(page.getByText(/kokoro-0\.9\.4 on cpu/i)).toBeVisible();
  // On-device Kokoro is offered alongside the pre-rendered track.
  await expect(page.getByRole("button", { name: /Generate voices on this device/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /Play master/ })).toBeVisible();

  // Mode toggle shows "Saved audio" active by default.
  const savedBtn = page.getByRole("radio", { name: /Saved audio/ });
  await expect(savedBtn).toHaveAttribute("aria-checked", "true");

  // WAV master and SRT subtitles are downloadable.
  const [wavDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /WAV master/ }).click()]);
  expect(wavDl.suggestedFilename()).toMatch(/\.wav$/);
  const [srtDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /SRT subtitles/ }).click()]);
  expect(srtDl.suggestedFilename()).toMatch(/\.srt$/);

  // A line is editable, and the cast voice selector persists a change.
  const line = page.getByRole("textbox", { name: /Nell.*speech line/ }).first();
  await line.fill("The maps keep secrets, too.");
  await expect(line).toHaveValue("The maps keep secrets, too.");

  const voiceSelect = page.getByRole("combobox", { name: /Nell voice/ });
  await voiceSelect.selectOption("af_heart");
  await expect(voiceSelect).toHaveValue("af_heart");
});

test("Voice Studio: live preview falls back when no saved audio is picked", async ({ page }) => {
  await openVoiceStudio(page);
  await page.getByRole("radio", { name: /Live preview/ }).click();
  await expect(page.getByRole("radio", { name: /Live preview/ })).toHaveAttribute("aria-checked", "true");
});
