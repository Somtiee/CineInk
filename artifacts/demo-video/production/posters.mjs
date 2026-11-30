// Thumbnail (1280x720 JPG) and poster (1600x2400 PNG) from genuine approved CineInk art + brand fonts.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire("D:/CINEINK/apps/web/package.json");
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "..");
const FL = "D:/CINEINK/apps/web/public/demo/flagship/";
const uri = (f) => "data:image/png;base64," + readFileSync(FL + f).toString("base64");
const C = { canvas: "#131311", fg: "#f4efe6", muted: "#a8a397", gold: "#e9b86e", line: "#35332d" };
const css = (W, H) => `*{box-sizing:border-box;margin:0}body>*{display:none!important}body::before,body::after{display:none!important}
#p{display:block!important;position:fixed;inset:0;width:${W}px;height:${H}px;background:${C.canvas};color:${C.fg};font-family:var(--font-body);overflow:hidden;z-index:99999}
.serif{font-family:var(--font-serif)} .mono{font-family:var(--font-code);letter-spacing:.2em;text-transform:uppercase} .gold{color:${C.gold}} i{font-style:italic}`;

const thumb = `
<img src="${uri("cover2-t3.png")}" style="position:absolute;right:0;top:-120px;width:760px;height:1100px;object-fit:cover">
<div style="position:absolute;inset:0;background:linear-gradient(90deg,${C.canvas} 38%,rgba(19,19,17,.75) 55%,rgba(19,19,17,0) 75%)"></div>
${[["anchor-char-nell-t3.png", 700, 150, -3], ["anchor-char-perch-t2.png", 940, 190, 3]].map(([f, x, y, r]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:220px;height:380px;border-radius:16px;overflow:hidden;border:2px solid ${C.gold};transform:rotate(${r}deg);box-shadow:0 20px 50px rgba(0,0,0,.6)"><img src="${uri(f)}" style="width:100%;height:100%;object-fit:cover;object-position:50% 10%"></div>`).join("")}
<div style="position:absolute;left:64px;top:70px">
  <div class="mono gold" style="font-size:20px">Story → Character DNA → Comic → Motion</div>
  <div class="serif" style="font-size:150px;line-height:.95;margin-top:26px">Cine<i class="gold">ink</i></div>
  <div class="serif" style="font-size:58px;line-height:1.05;margin-top:22px">From imagination<br><i class="gold">to motion.</i></div>
  <div class="mono" style="font-size:19px;margin-top:44px">Built on Vast · RTX 3090 · 117.9 GPU-min</div>
</div>`;

const poster = `
<img src="${uri("cover2-t3.png")}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(19,19,17,.92) 0%,rgba(19,19,17,.2) 30%,rgba(19,19,17,0) 52%,rgba(19,19,17,.85) 76%,${C.canvas} 92%)"></div>
<div style="position:absolute;left:0;right:0;top:120px;text-align:center">
  <div class="mono gold" style="font-size:30px">An original motion comic, made in CineInk</div>
  <div class="serif" style="font-size:150px;line-height:1;margin-top:30px">The Last <i class="gold">Lighthouse</i></div>
</div>
<div style="position:absolute;left:120px;right:120px;bottom:120px;text-align:center">
  <div style="display:flex;justify-content:center;gap:28px;margin-bottom:60px">
    ${["anchor-char-nell-t3.png", "anchor-char-perch-t2.png"].map((f) => `<div style="width:300px;height:420px;border-radius:20px;overflow:hidden;border:2px solid ${C.gold}"><img src="${uri(f)}" style="width:100%;height:100%;object-fit:cover;object-position:50% 12%"></div>`).join("")}
  </div>
  <div class="serif" style="font-size:132px;letter-spacing:.06em;line-height:1">CINEINK</div>
  <div class="serif" style="font-size:62px;margin-top:20px">From imagination <i class="gold">to motion.</i></div>
  <div class="mono" style="font-size:28px;margin-top:46px">Built on Vast · <span class="gold">@vast_ai · #BuiltOnVast</span></div>
  <div class="mono" style="font-size:24px;margin-top:22px;color:${C.muted};text-transform:none;letter-spacing:.1em">cineink.vercel.app · github.com/Somtiee/CineInk</div>
  <div style="font-size:22px;margin-top:20px;color:${C.muted}">Art: SDXL + IP-Adapter on a rented RTX 3090, human-reviewed, pre-rendered and cached. Original fictional characters. Independent project, not endorsed by Vast.ai.</div>
</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 2400 } });
await page.goto("https://cineink.vercel.app/about", { waitUntil: "networkidle" });
for (const [name, html, W, H, type] of [["cineink-thumbnail.jpg", thumb, 1280, 720, "jpeg"], ["cineink-poster.png", poster, 1600, 2400, "png"]]) {
  await page.setViewportSize({ width: W, height: H });
  await page.evaluate(({ c, h }) => { document.getElementById("p")?.remove(); document.getElementById("pc")?.remove();
    const s = document.createElement("style"); s.id = "pc"; s.textContent = c; document.head.appendChild(s);
    const d = document.createElement("div"); d.id = "p"; d.innerHTML = h; document.body.appendChild(d); }, { c: css(W, H), h: html });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.querySelectorAll("#p img")].map((i) => i.decode().catch(() => 0))); });
  await page.screenshot({ path: path.join(OUT, name), type, ...(type === "jpeg" ? { quality: 92 } : {}) });
  console.log("wrote", name);
}
await browser.close();
