// CineInk demo video — automated capture of the REAL deployed app with Playwright.
// Usage: node capture.mjs [baseUrl]   (default https://cineink.vercel.app)
// Writes PNGs to ./captures. Every capture is a real browser render of the public demo build.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("D:/CINEINK/apps/web/package.json");
const { chromium } = require("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "captures");
mkdirSync(out, { recursive: true });
const BASE = process.argv[2] || "https://cineink.vercel.app";
const only = process.argv[3] || "";
const log = [];

async function shot(page, name, opts = {}) {
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file, ...opts });
  log.push({ name, url: page.url(), at: new Date().toISOString() });
  console.log("captured", name);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function settle(page, ms = 1500) {
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 3000))])).catch(() => {});
  // wait (max 6 s) for images inside the viewport to finish decoding; lazy images below the fold never load
  await page.evaluate(async () => {
    const vis = [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    await Promise.race([
      Promise.all(vis.map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener("load", r); i.addEventListener("error", r); })))),
      new Promise((r) => setTimeout(r, 6000)),
    ]);
  }).catch(() => {});
  await wait(ms);
}

async function hideDevChrome(page) {
  // No dev tools or cookie overlays in a production build; just make sure the Next dev indicator is absent.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
}

const browser = await chromium.launch();
try {
  // ---------- Desktop 1920x1080 @1.5x (2880x1620 PNGs, for legible push-ins) ----------
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.5, colorScheme: "dark", reducedMotion: "no-preference" });
  const page = await ctx.newPage();

  if (!only || only === "landing") {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await settle(page, 2500);
    await hideDevChrome(page);
    await shot(page, "landing-hero");
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    // Walk down the landing page section by section
    const sections = await page.evaluate(() => [...document.querySelectorAll("main section, main > div > section")].map((s) => ({ id: s.id || "", top: s.getBoundingClientRect().top + window.scrollY, h: s.offsetHeight, text: (s.querySelector("h2,h1")?.textContent || "").trim().slice(0, 60) })));
    writeFileSync(path.join(out, "landing-sections.json"), JSON.stringify({ H, sections }, null, 2));
    let i = 0;
    for (const s of sections) {
      if (s.h < 200) continue;
      await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, s.top - 40));
      await settle(page, 1200);
      await shot(page, `landing-s${String(i++).padStart(2, "0")}`);
    }
  }

  if (!only || only === "dash") {
    await page.goto(BASE + "/dashboard", { waitUntil: "domcontentloaded" });
    await settle(page, 2000);
    await shot(page, "dashboard");
  }

  if (!only || only === "studio") {
    await page.goto(BASE + "/studio?sample=sample-last-lighthouse", { waitUntil: "domcontentloaded" });
    await settle(page, 3500);
    await shot(page, "studio-overview");
    const mods = ["Screenplay", "Production Bible", "Character Studio", "Art Director", "Storyboard", "Comic Publisher", "Consistency Inspector", "Voice", "Motion", "Export"];
    for (const m of mods) {
      const btn = page.locator(`nav[aria-label="Workspace modules"] button[aria-label="${m}"]`).first();
      await btn.click();
      await settle(page, 2500);
      const slug = m.toLowerCase().replace(/[^a-z]+/g, "-");
      await shot(page, `studio-${slug}`);
      // a second, scrolled view of the module's main panel
      await page.evaluate(() => {
        const el = [...document.querySelectorAll("main *")].find((e) => e.scrollHeight > e.clientHeight + 200 && getComputedStyle(e).overflowY !== "visible");
        if (el) el.scrollBy(0, 700); else window.scrollBy(0, 700);
      });
      await settle(page, 1200);
      await shot(page, `studio-${slug}-2`);
    }
  }

  if (!only || only === "reader") {
    await page.goto(BASE + "/read", { waitUntil: "domcontentloaded" });
    await settle(page, 3000);
    await shot(page, "reader-cover");
    for (let k = 1; k <= 4; k++) {
      await page.keyboard.press("ArrowRight");
      await settle(page, 1400);
      await shot(page, `reader-page-${k}`);
    }
  }

  if (!only || only === "evidence") {
    await page.goto(BASE + "/evidence", { waitUntil: "domcontentloaded" });
    await settle(page, 2500);
    await shot(page, "evidence");
    await page.evaluate(() => window.scrollBy(0, 900));
    await settle(page, 1200);
    await shot(page, "evidence-2");
    await page.evaluate(() => window.scrollBy(0, 900));
    await settle(page, 1200);
    await shot(page, "evidence-3");
  }
  await ctx.close();

  // ---------- Mobile 390x844 @3x ----------
  if (!only || only === "mobile") {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "dark" });
    const p = await m.newPage();
    await p.goto(BASE + "/read", { waitUntil: "domcontentloaded" });
    await settle(p, 3000);
    await shot(p, "mobile-reader-1");
    for (let k = 2; k <= 4; k++) {
      await p.evaluate(() => {
        const el = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 400 && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
        if (el) el.scrollBy(0, 1400); else window.scrollBy(0, 1400);
      });
      await settle(p, 1500);
      await shot(p, `mobile-reader-${k}`);
    }
    await p.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await settle(p, 2500);
    await shot(p, "mobile-landing");
    await m.close();
  }
} finally {
  await browser.close();
  writeFileSync(path.join(out, `capture-log${only ? "-" + only : ""}.json`), JSON.stringify({ base: BASE, log }, null, 2));
}
