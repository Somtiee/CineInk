// Renders artifacts/gpu-connect-launch/launch-graphic.html to a 1920x1080 PNG from the real screenshots.
// Run after `npx playwright test -c playwright.connect.config.ts`.
import { chromium } from "@playwright/test";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../artifacts/gpu-connect-launch");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(pathToFileURL(path.join(dir, "launch-graphic.html")).href, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(dir, "06-launch-graphic-1920x1080.png") });
await browser.close();
console.log("wrote", path.join(dir, "06-launch-graphic-1920x1080.png"));
