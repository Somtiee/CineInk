// Records the REAL GPU Connect flow for the tutorial: live site -> local companion -> SSH tunnel -> the
// owner's rented Vast.ai RTX 3090 Ti -> a real SDXL render. Nothing is mocked. Step captions are DOM overlays.
// Usage: node record.mjs <worker-token-file>   (writes raw.webm + marks.json next to this script)
import { chromium } from "../../../apps/web/node_modules/@playwright/test/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const PY = path.join(ROOT, "services/gpu/.venv/Scripts/python.exe");
const SITE = "https://cineink.vercel.app";
const SSH_CMD = "ssh -p 44950 root@171.235.173.155 -L 8080:localhost:8080";
const workerToken = readFileSync(process.argv[2], "utf8").split(/\r?\n/)[0].trim();

let code = "";
const home = mkdtempSync(path.join(tmpdir(), "cineink-tutorial-"));
const comp = spawn(PY, ["-u", "-m", "cineink_connect", "--no-browser", "--port", "7865"], { cwd: path.join(ROOT, "services/connect"), env: { ...process.env, CINEINK_CONNECT_HOME: home } });
comp.stdout.on("data", (b) => {
  const m = b.toString().match(/Pairing code: ([A-Z0-9]{4}-[A-Z0-9]{4})/g);
  if (m) code = m.at(-1).split(": ")[1];
});
for (let i = 0; i < 80 && !code; i++) await new Promise((r) => setTimeout(r, 250));
if (!code) throw new Error("companion did not start");

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, colorScheme: "dark", recordVideo: { dir: HERE, size: { width: 1280, height: 720 } } });
await ctx.grantPermissions(["local-network-access"], { origin: SITE }).catch((e) => console.log("grant failed:", e.message));
const page = await ctx.newPage();
const t0 = Date.now();
const marks = [];
const mark = (name) => marks.push({ name, t: (Date.now() - t0) / 1000 });

async function caption(step, text) {
  await page.evaluate(
    ([s, t]) => {
      let el = document.getElementById("__cap");
      if (!el) {
        el = document.createElement("div");
        el.id = "__cap";
        el.setAttribute("style", "position:fixed;z-index:99999;left:50%;bottom:28px;transform:translateX(-50%);display:flex;gap:12px;align-items:center;padding:12px 22px;border-radius:999px;background:rgba(19,19,17,.92);border:1px solid #e9b86e;color:#f4efe6;font:600 20px/1.2 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6);white-space:nowrap");
        document.body.appendChild(el);
      }
      el.innerHTML = s ? `<span style="display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#e9b86e;color:#131311;font-size:16px">${s}</span><span>${t}</span>` : `<span>${t}</span>`;
    },
    [step, text],
  );
}
const pause = (ms) => page.waitForTimeout(ms);

try {
  await page.addInitScript(() => localStorage.setItem("cineink-theme", "dark"));
  await page.goto(`${SITE}/connect`, { waitUntil: "networkidle" });
  mark("intro");
  await caption("", "GPU Connect · bring your own Vast.ai GPU to CineInk");
  await pause(2200);

  mark("start");
  await page.getByRole("button", { name: /Connect a Vast.ai GPU/ }).click();
  await caption(1, "Run CINEINK Connect on your PC, then check");
  await pause(1600);
  await page.getByRole("button", { name: /Check for CINEINK Connect/ }).click();
  await page.getByLabel("Pairing code").waitFor();

  mark("pair");
  await caption(2, "Pair with the code shown in the companion");
  await page.getByLabel("Pairing code").pressSequentially(code, { delay: 70 });
  await pause(400);
  await page.getByRole("button", { name: /Pair this tab/ }).click();
  await page.getByLabel(/Paste the SSH command/).waitFor();

  mark("details");
  await caption(3, "Paste your instance's SSH command + worker token");
  await page.getByLabel(/Paste the SSH command/).pressSequentially(SSH_CMD, { delay: 18 });
  await pause(500);
  await page.getByLabel(/Key file/).fill("cineink_vast_ed25519");
  await page.getByLabel(/Worker token/).fill(workerToken);
  await pause(500);
  await page.getByText(/I rented this instance myself/).click();
  await pause(900);
  await page.getByRole("button", { name: /Next: verify the host/ }).click();

  mark("hostkey");
  await caption(4, "Verify the host key, then trust it");
  await page.getByRole("button", { name: /Read the host key/ }).click();
  await page.getByText(/I compared the selected fingerprint/).waitFor({ timeout: 30000 });
  await pause(1800);
  await page.getByText(/I compared the selected fingerprint/).click();
  await pause(500);
  await page.getByRole("button", { name: /Trust this key and connect/ }).click();

  mark("connecting");
  await caption(5, "Secure SSH tunnel + authenticated health check");
  await page.getByText(/Connected and verified/).waitFor({ timeout: 90000 });
  mark("connected");
  await caption(5, "Connected: features your GPU can really run switch on");
  await pause(2600);

  mark("dashboard");
  await page.getByRole("button", { name: /Open the GPU dashboard/ }).click();
  await caption(6, "Live telemetry from your RTX 3090 Ti");
  await page.getByRole("heading", { name: "Hardware" }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -90));
  await pause(3000);

  mark("studio");
  await page.locator('nav[aria-label="Main"] a[href="/studio"]').click();
  await page.getByRole("button", { name: "Storyboard", exact: true }).first().click();
  await caption(7, "Create: every render now runs on YOUR GPU");
  await pause(900);
  await page.getByRole("button", { name: /Queue GPU render/ }).click();
  await pause(700);
  await page.getByRole("button", { name: /Open Art Director/ }).click();
  mark("rendering");
  await page.getByText(/Live · GPU/).first().waitFor({ timeout: 120000 });
  mark("rendered");
  const img = page.locator('main img[src^="data:image"]').first();
  await img.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 120);
  await caption(7, "Real SDXL panel · rendered on your rented RTX 3090 Ti");
  await pause(3200);

  mark("outro");
  await caption("", "cineink.vercel.app/connect · optional, your GPU, your bill");
  await pause(2400);
  mark("end");
} finally {
  writeFileSync(path.join(HERE, "marks.json"), JSON.stringify(marks, null, 2));
  await page.close();
  await ctx.close();
  await browser.close();
  comp.kill();
  const vid = readdirSync(HERE).filter((f) => f.endsWith(".webm") && f !== "raw.webm");
  if (vid.length) renameSync(path.join(HERE, vid.at(-1)), path.join(HERE, "raw.webm"));
  console.log(JSON.stringify(marks));
}
