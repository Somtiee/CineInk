import { expect, test } from "@playwright/test";

const PAGES: [string, string][] = [["/", "home"], ["/studio", "studio"], ["/read", "reader"], ["/library", "library"], ["/evidence", "evidence"], ["/about", "about"], ["/connect", "connect"]];

for (const theme of ["dark", "light"] as const) {
  for (const [path, name] of PAGES) {
    test(`${name} ${theme}`, async ({ page }, info) => {
      await page.addInitScript((t) => localStorage.setItem("cineink-theme", t), theme);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // Walk the page so lazy images load before the full-page capture.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const bad = [...document.querySelectorAll("body *")]
          .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && getComputedStyle(el).position !== "fixed" && !el.closest("[data-scroll-x], .overflow-x-auto"); })
          .slice(0, 5)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
        return { scroll: document.documentElement.scrollWidth - vw, bad };
      });
      const w = info.project.name.slice(1);
      await page.screenshot({ path: `screenshots/${w}/${name}-${theme}.png`, fullPage: true });
      expect(overflow.scroll, `horizontal overflow: ${overflow.bad.join(", ")}`).toBeLessThanOrEqual(1);
    });
  }
}

// Prompt 6 modules: open the flagship copy and capture each publishing surface (dark only).
const MODULES: [RegExp, string][] = [[/Storyboard/, "storyboard"], [/Comic Publisher/, "publisher"], [/Consistency Inspector/, "inspector"]];
for (const [mod, name] of MODULES) {
  test(`module ${name}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /Copy to library & open/ }).first().click();
    await expect(page).toHaveURL(/\/studio\?p=/);
    await page.getByRole("navigation", { name: "Workspace modules" }).first().getByRole("button", { name: mod }).first().click();
    await page.waitForTimeout(1200);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: `screenshots/${info.project.name.slice(1)}/module-${name}.png`, fullPage: true });
    expect(scroll, "horizontal overflow").toBeLessThanOrEqual(1);
  });
}

test("reader vertical", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/read");
  await page.getByRole("radiogroup", { name: "Reading mode" }).getByRole("radio", { name: /Vertical/ }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `screenshots/${info.project.name.slice(1)}/reader-vertical.png` });
});
