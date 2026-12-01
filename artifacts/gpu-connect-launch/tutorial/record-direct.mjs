// Records the Direct HTTPS tutorial: title + step cards (rent, run one command), then the REAL flow on the
// live site against the owner's rented Vast.ai GPU (Connect link -> confirm -> dashboard -> real SDXL render).
// Privacy: the worker key never appears on screen (it only lives in the URL fragment, which the page strips
// immediately, and the browser chrome isn't recorded), and the tunnel hostname is replaced on screen.
// Usage: node record-direct.mjs <file-with-connect-link>
import { chromium } from "../../../apps/web/node_modules/@playwright/test/index.mjs";
import { readFileSync, writeFileSync, readdirSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const link = readFileSync(process.argv[2], "utf8").trim();
const workerHost = new URL(new URLSearchParams(link.split("#")[1]).get("worker")).host;
const MASK = "••••••.trycloudflare.com";

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, colorScheme: "dark", recordVideo: { dir: HERE, size: { width: 1280, height: 720 } } });
await ctx.addInitScript(([host, mask]) => {
  localStorage.setItem("cineink-theme", "dark");
  const scrub = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue && n.nodeValue.includes(host)) n.nodeValue = n.nodeValue.split(host).join(mask);
  };
  new MutationObserver(() => scrub(document.body)).observe(document, { subtree: true, childList: true, characterData: true });
  document.addEventListener("DOMContentLoaded", () => scrub(document.body));
}, [workerHost, MASK]);
const page = await ctx.newPage();
const t0 = Date.now();
const marks = [];
const mark = (name) => marks.push({ name, t: (Date.now() - t0) / 1000 });
const pause = (ms) => page.waitForTimeout(ms);

const CARD_CSS = `*{box-sizing:border-box;margin:0}body{width:1280px;height:720px;background:#131311;color:#f4efe6;font-family:'Instrument Sans',system-ui,sans-serif;display:flex;align-items:center;justify-content:center;overflow:hidden}
.wrap{width:1080px}.eyebrow{font:500 15px 'JetBrains Mono',monospace;letter-spacing:.24em;text-transform:uppercase;color:#e9b86e}
h1{font:400 92px/1 'Instrument Serif',serif;margin-top:18px}h2{font:400 64px/1.05 'Instrument Serif',serif;margin-top:14px}.tag{font:italic 400 38px 'Instrument Serif',serif;color:#e9b86e;margin-top:14px}
p{font-size:24px;line-height:1.45;color:rgba(244,239,230,.8);margin-top:20px}.num{display:inline-grid;place-items:center;width:54px;height:54px;border-radius:50%;background:#e9b86e;color:#131311;font:600 28px system-ui;margin-right:18px;vertical-align:middle}
.term{margin-top:26px;border:1px solid rgba(244,239,230,.18);border-radius:14px;background:#0b0b0a;padding:22px 26px;font:15px/1.6 'JetBrains Mono',monospace;color:#d9d4ca;min-height:300px;white-space:pre-wrap}
.ok{color:#8b9382}.gold{color:#e9b86e}.note{font-size:14px;color:rgba(244,239,230,.5);margin-top:10px}`;
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Instrument+Sans:wght@400;600&family=JetBrains+Mono&display=swap" rel="stylesheet">`;
async function card(html) {
  await page.setContent(`<!doctype html><html><head>${FONTS}<style>${CARD_CSS}</style></head><body><div class="wrap">${html}</div></body></html>`, { waitUntil: "networkidle" });
}
async function caption(step, text) {
  await page.evaluate(([s, t]) => {
    let el = document.getElementById("__cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "__cap";
      el.setAttribute("style", "position:fixed;z-index:99999;left:50%;bottom:28px;transform:translateX(-50%);display:flex;gap:12px;align-items:center;padding:12px 22px;border-radius:999px;background:rgba(19,19,17,.92);border:1px solid #e9b86e;color:#f4efe6;font:600 20px/1.2 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6);white-space:nowrap");
      document.body.appendChild(el);
    }
    el.innerHTML = s ? `<span style="display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#e9b86e;color:#131311;font-size:16px">${s}</span><span>${t}</span>` : `<span>${t}</span>`;
  }, [step, text]);
}

try {
  mark("title");
  await card(`<p class="eyebrow">CineInk · GPU Connect</p><h1>Connect your Vast.ai GPU</h1><p class="tag">3 steps · nothing to install on your PC</p>`);
  await pause(2600);

  mark("step1");
  await card(`<p class="eyebrow">Step 1</p><h2><span class="num">1</span>Rent a GPU on your own Vast.ai account</h2><p>16 GB+ VRAM for SDXL (24 GB for everything), a PyTorch/CUDA image, 40 GB disk.<br>You pay Vast directly. CineInk never sees your account.</p>`);
  await pause(2800);

  mark("step2");
  await card(`<p class="eyebrow">Step 2 · in the instance's terminal</p><h2><span class="num">2</span>Run one command</h2><div class="term" id="t"></div><p class="note">Output shortened. The real link includes a private key: treat it like a password.</p>`);
  const lines = [
    ["<span class='gold'>$</span> git clone --branch gpu-connect-v0.3.0 --depth 1 https://github.com/Somtiee/CineInk.git", 650],
    ["<span class='gold'>$</span> bash CineInk/services/gpu/vast/onstart.sh", 650],
    ["== CINEINK worker install · NVIDIA GeForce RTX 3090", 250],
    ["<span class='ok'>66 passed</span> · == Downloading cloudflared 2026.11.2 (SHA-256 verified)", 250],
    ["== Opening the HTTPS tunnel", 400],
    ["<span class='gold'>CINEINK GPU Connect is ready. Open this link in your browser:</span>", 150],
    ["https://cineink.vercel.app/connect#worker=https://••••••.trycloudflare.com&amp;key=••••••••", 0],
  ];
  for (const [l, d] of lines) {
    await page.evaluate((x) => (document.getElementById("t").innerHTML += x + "\n"), l);
    await pause(d);
  }
  await pause(2200);

  mark("step3");
  await page.goto(link, { waitUntil: "networkidle" });
  await caption(3, "Open the link, confirm it's your worker");
  await page.getByRole("heading", { name: "Connect to your GPU worker?" }).waitFor();
  await pause(2000);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByText("Connected · Verified").waitFor({ timeout: 60000 });
  mark("connected");
  await caption("✓", "Connected: authenticated health check passed");
  await pause(1400);
  await page.getByRole("heading", { name: "Hardware" }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -120));
  await caption("✓", "Your 2× RTX 3090, live from the worker");
  await pause(2800);

  mark("studio");
  await page.locator('nav[aria-label="Main"] a[href="/studio"]').click();
  await page.getByRole("button", { name: "Storyboard", exact: true }).first().click();
  await caption("", "Create: renders now run on YOUR GPU");
  await pause(900);
  await page.getByRole("button", { name: /Queue GPU render/ }).click();
  await pause(600);
  await page.getByRole("button", { name: /Open Art Director/ }).click();
  mark("rendering");
  await page.getByText(/Live · GPU/).first().waitFor({ timeout: 170000 });
  mark("rendered");
  const img = page.locator('main img[src^="data:image"]').first();
  await img.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 120);
  await caption("", "Real SDXL panel, rendered on the rented RTX 3090");
  await pause(3000);

  mark("outro");
  await card(`<p class="eyebrow">CineInk · GPU Connect</p><h2>Your compute. Your creative freedom.</h2><p>cineink.vercel.app/connect<br>GPU optional · works in any modern browser · your GPU, your bill</p><p class="note">When you're done, destroy the instance in the Vast.ai console: disconnecting doesn't stop billing.</p>`);
  await pause(3000);
  mark("end");
} finally {
  writeFileSync(path.join(HERE, "marks-direct.json"), JSON.stringify(marks, null, 2));
  await page.close();
  await ctx.close();
  await browser.close();
  const vid = readdirSync(HERE).filter((f) => f.endsWith(".webm") && !f.startsWith("raw"));
  if (vid.length) renameSync(path.join(HERE, vid.at(-1)), path.join(HERE, "raw-direct.webm"));
  console.log(JSON.stringify(marks));
}
