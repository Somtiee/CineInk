import { expect, test, type Page } from "@playwright/test";

test.describe.configure({ timeout: 90_000 });

async function openModule(page: Page, name: RegExp) {
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle"); // click only after hydration
  await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
  await expect(page).toHaveURL(/\/studio\?p=/);
  await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name }).first().click();
}

test("Storyboard: reorder scenes and panels with buttons (no drag needed)", async ({ page }) => {
  await openModule(page, /Storyboard/);
  const firstDesc = page.getByLabel("Scene 1 description");
  const before = await firstDesc.inputValue();
  await page.getByRole("button", { name: "Move scene 1 down" }).click();
  await expect(page.getByLabel("Scene 2 description")).toHaveValue(before);

  const p1 = page.getByRole("button", { name: /^Select scene 1 panel 1,/ });
  const shot = (await p1.getAttribute("aria-label"))!.split(", ")[1];
  await page.getByRole("button", { name: "Move panel 1 later" }).first().click();
  await expect(page.getByRole("button", { name: new RegExp(`^Select scene 1 panel 2, ${shot}$`) })).toBeVisible();
});

test("Comic Publisher: pages, templates, preflight and SVG export", async ({ page }) => {
  await openModule(page, /Comic Publisher/);
  await expect(page.getByRole("heading", { name: "Design the book" })).toBeVisible();
  const pages = page.getByRole("navigation", { name: "Pages" }).getByRole("button");
  expect(await pages.count()).toBeGreaterThan(4);
  await expect(page.getByText(/Preflight · 0 errors/)).toBeVisible();

  // Pick a story page and change its template.
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: /^Page 3/ }).click();
  const tpl = page.getByRole("radiogroup", { name: "Page template" }).getByRole("radio");
  await tpl.last().click();
  await expect(tpl.last()).toHaveAttribute("aria-checked", "true");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /SVG page/ }).click();
  const svg = await download;
  expect(svg.suggestedFilename()).toMatch(/\.svg$/);
});

test("Reader: keyboard paging, position, vertical mode", async ({ page }) => {
  await page.goto("/read");
  const pos = page.getByTestId("reader-position");
  const pagesMode = page.getByRole("radiogroup", { name: "Reading mode" }).getByRole("radio", { name: /Pages/ });
  await pagesMode.click();
  await expect(pos).toHaveText(/^1 \/ \d+$/);
  const total = Number((await pos.textContent())!.split("/")[1]);
  await page.keyboard.press("ArrowRight");
  await expect(pos).toHaveText(`2 / ${total}`);
  await page.keyboard.press("End");
  await expect(pos).toHaveText(`${total} / ${total}`);
  await page.keyboard.press("Home");
  await expect(pos).toHaveText(`1 / ${total}`);
  await page.getByRole("radiogroup", { name: "Reading mode" }).getByRole("radio", { name: /Vertical/ }).click();
  await expect(page.getByRole("radiogroup", { name: "Reading mode" }).getByRole("radio", { name: /Vertical/ })).toHaveAttribute("aria-checked", "true");
});

test("Consistency Inspector: proxy disclaimer and human verdict", async ({ page }) => {
  await openModule(page, /Consistency Inspector/);
  await expect(page.getByText(/do not prove identity/i).first()).toBeVisible();
  const verdict = page.getByRole("radiogroup", { name: "Human verdict" }).first();
  await verdict.getByRole("radio", { name: /Issue/ }).click();
  await expect(verdict.getByRole("radio", { name: /Issue/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText(/Reviewer flagged/).first()).toBeVisible();
});
