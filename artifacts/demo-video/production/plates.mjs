// Full-frame 1920x1080 composition plates built from GENUINE saved artwork and benchmark data
// (no new generation). Brand fonts from the deployed site. Output: ./plates/*.png
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("D:/CINEINK/apps/web/package.json");
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "plates");
mkdirSync(out, { recursive: true });
const FL = "D:/CINEINK/apps/web/public/demo/flagship/";
const BENCH = "D:/CINEINK/services/gpu/production/run/benchmark/";
const P = "panel-proj-the-last-lighthouse-2hve-";
const C = { canvas: "#131311", raised: "#24231f", line: "#35332d", fg: "#f4efe6", muted: "#a8a397", gold: "#e9b86e", red: "#d9735a", sage: "#9db08a" };
const uri = (f) => "data:image/png;base64," + readFileSync(f).toString("base64");

// benchmark results (real CSV)
const rows = readFileSync(BENCH + "results.csv", "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
const score = {}; for (const r of rows) score[r[0]] = parseFloat(r[r.length - 2]);
const review = {}; for (const l of readFileSync(BENCH + "review.csv", "utf8").trim().split(/\r?\n/).slice(1)) { const m = l.match(/^([^,]+),[^,]+,[^,]+,([^,]+),"?(.*?)"?$/); review[m[1]] = { d: m[2], n: m[3] }; }

const css = `
*{box-sizing:border-box;margin:0}
html,body{background:${C.canvas}!important}
body::before,body::after{display:none!important}
body>*{display:none!important}
#plate{display:block!important;position:fixed;inset:0;width:1920px;height:1080px;background:${C.canvas};color:${C.fg};font-family:var(--font-body),sans-serif;z-index:99999;overflow:hidden}
.serif{font-family:var(--font-serif),serif}
.mono{font-family:var(--font-code),monospace;letter-spacing:.18em;text-transform:uppercase}
.gold{color:${C.gold}} .muted{color:${C.muted}}
.tile{position:relative;border-radius:14px;overflow:hidden;border:1.5px solid ${C.line};background:#000}
.tile img{display:block;width:100%;height:100%;object-fit:cover}
.tag{position:absolute;left:10px;top:10px;padding:5px 11px;border-radius:999px;background:rgba(19,19,17,.85);font-size:15px}
.cap{font-size:17px;margin-top:10px;line-height:1.4}
`;
const head = (eyebrow, title) => `<div style="position:absolute;left:96px;top:64px"><div class="mono gold" style="font-size:18px">${eyebrow}</div><div class="serif" style="font-size:58px;margin-top:10px">${title}</div></div>`;

const plates = [];
const add = (name, html) => plates.push({ name, html });

// 1. Problem: approved anchor vs real text-only baseline renders (all rejected)
{
  const id = (s) => `proj-the-last-lighthouse-2hve-s2-p1-s${s}-baseline`;
  add("problem", `${head("Real baseline renders · text prompt only · RTX 3090 on Vast.ai · saved results", "Same prompt. <i class='gold'>Not the same person.</i>")}
  <div style="position:absolute;left:96px;right:96px;top:250px;display:flex;gap:28px">
    <div style="width:380px"><div class="tile" style="height:560px;border-color:${C.gold}"><img src="${uri(FL + "anchor-char-nell-t3.png")}" style="object-position:50% 20%"><span class="tag mono gold">Approved anchor</span></div>
      <div class="cap">Nell — braid, olive coat, satchel</div></div>
    ${[101, 202, 303].map((s) => `<div style="flex:1"><div class="tile" style="height:560px"><img src="${uri(BENCH + "images/" + id(s) + ".png")}"><span class="tag mono" style="color:${C.red}">Rejected</span></div>
      <div class="cap"><span class="mono muted" style="font-size:14px">seed ${s} · proxy ${score[id(s)].toFixed(3)}</span><br>${review[id(s)].n}</div></div>`).join("")}
  </div>`);
}
// 2. Benchmark comparison grid
{
  const id = (p, s, c) => `proj-the-last-lighthouse-2hve-${p}-s${s}-${c}`;
  const cell = (p, s, c) => `<div style="flex:1"><div class="tile" style="height:300px;${c === "reference" ? `border-color:${C.gold}` : ""}"><img src="${uri(BENCH + "images/" + id(p, s, c) + ".png")}"></div>
    <div class="mono" style="font-size:14px;margin-top:8px;color:${c === "reference" ? C.gold : C.muted}">seed ${s} · ${score[id(p, s, c)].toFixed(3)}</div></div>`;
  add("compare", `${head("Benchmark logged 2026-11-29 · RTX 3090 on Vast.ai · same prompt, seed, steps, CFG", "Baseline <span class='muted'>vs</span> <i class='gold'>reference-conditioned</i>")}
  <div style="position:absolute;left:96px;right:96px;top:228px;display:flex;gap:30px">
    <div style="width:250px"><div class="tile" style="height:676px;border-color:${C.gold}"><img src="${uri(FL + "anchor-char-nell-t3.png")}" style="object-position:50% 15%"><span class="tag mono gold">Anchor</span></div></div>
    <div style="flex:1;display:flex;flex-direction:column;gap:22px">
      <div><div class="mono muted" style="font-size:16px;margin-bottom:10px">Text only · mean 0.496 · 6 / 6 rejected</div><div style="display:flex;gap:18px">${[101, 202, 303].map((s) => cell("s2-p1", s, "baseline")).join("")}</div></div>
      <div><div class="mono gold" style="font-size:16px;margin-bottom:10px">With approved reference · mean 0.696 · 6 / 6 on-model</div><div style="display:flex;gap:18px">${[101, 202, 303].map((s) => cell("s2-p1", s, "reference")).join("")}</div></div>
    </div>
  </div>
  <div class="muted" style="position:absolute;right:96px;top:128px;width:640px;text-align:right;font-size:17px;line-height:1.45">Panel s2-p1 shown; s3-p1 was also run (3 seeds each). OpenCLIP ViT-H-14 similarity is a proxy, not proof of identity. Reviewer note: reference backgrounds are flatter.</div>`);
}
// 3. Character DNA boards
const dna = (who, name, desc, imgs) => add(`dna-${who}`, `${head("Character DNA · approved references · Pre-rendered on Vast.ai — cached", name)}
  <div class="muted" style="position:absolute;left:96px;top:200px;font-size:22px;max-width:1500px">${desc}</div>
  <div style="position:absolute;left:96px;right:96px;top:270px;display:flex;gap:20px;height:640px">
    <div class="tile" style="width:420px;border-color:${C.gold}"><img src="${uri(FL + imgs[0])}" style="object-position:50% 15%"><span class="tag mono gold">Locked anchor</span></div>
    <div style="flex:1;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:20px">
      ${imgs.slice(1).map((f) => `<div class="tile"><img src="${uri(FL + f)}" style="object-position:50% 20%"><span class="tag mono">${f.replace(/^(expr|pose)-char-\w+-/, "").replace(".png", "").replace(/-/g, " ")}</span></div>`).join("")}
    </div>
  </div>`);
dna("nell", "Nell <i class='gold'>· cartographer</i>", "Copper hair in a braid, olive field coat, leather satchel. Expressions and poses all conditioned on the one approved anchor.",
  ["anchor-char-nell-t3.png", "expr-char-nell-determined.png", "expr-char-nell-joyful.png", "expr-char-nell-surprised.png", "expr-char-nell-wary.png", "pose-char-nell-three-quarter-view.png", "pose-char-nell-walking-forward.png"]);
dna("perch", "Perch <i class='gold'>· salvager</i>", "Dark brown skin, short beard, worn leather jacket. (Known gap: the DNA asks for a fisherman's jumper; the approved anchor wears a jacket.)",
  ["anchor-char-perch-t2.png", "expr-char-perch-determined.png", "expr-char-perch-joyful.png", "expr-char-perch-surprised.png", "expr-char-perch-wary.png", "pose-char-perch-three-quarter-view.png", "pose-char-perch-walking-forward.png"]);
// 4. Continuity across distinct scenes (accepted story panels)
const cont = (who, name, anchor, panels) => add(`cont-${who}`, `${head("Accepted panels · reference-conditioned · Pre-rendered on Vast.ai — cached", `${name} <i class='gold'>across the story</i>`)}
  <div style="position:absolute;left:96px;right:96px;top:230px;display:flex;gap:18px;height:690px">
    <div class="tile" style="width:300px;border-color:${C.gold}"><img src="${uri(FL + anchor)}" style="object-position:50% 15%"><span class="tag mono gold">Anchor</span></div>
    ${panels.map(([f, label]) => `<div style="flex:1;display:flex;flex-direction:column"><div class="tile" style="flex:1"><img src="${uri(FL + P + f)}"></div><div class="cap mono muted" style="font-size:14px">${label}</div></div>`).join("")}
  </div>`);
cont("nell", "Nell", "anchor-char-nell-t3.png", [["s3-p1-t2.png", "Scene 3 · panel 1"], ["s3-p4-t2.png", "Scene 3 · panel 4"], ["s4-p2-t2.png", "Scene 4 · panel 2"], ["s5-p2-t1.png", "Scene 5 · panel 2"]]);
cont("perch", "Perch", "anchor-char-perch-t2.png", [["s2-p2-t2.png", "Scene 2 · panel 2"], ["s3-p2-t1.png", "Scene 3 · panel 2"], ["s3-p3-t2.png", "Scene 3 · panel 3"], ["s5-p3-t1-r1.png", "Scene 5 · panel 3 · selective regeneration"]]);
// 5. Evidence log excerpt (for the evidence reel)
{
  const ev = readFileSync("D:/CINEINK/services/gpu/production/video-run/evidence.jsonl", "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
  const fmt = (j) => `${(j.startedAt || j.finishedAt || "").toString().replace("T", " ").slice(0, 19)}  ${String(j.kind).padEnd(8)} ${String(j.gpu || "").replace("NVIDIA GeForce ", "").padEnd(9)} ${String((j.seconds ?? j.durationSec ?? 0).toFixed ? (j.seconds ?? j.durationSec ?? 0).toFixed(1) : j.seconds).padStart(7)} s  ${String(j.vramPeakMb ? (j.vramPeakMb / 1000).toFixed(1) + " GB" : "").padStart(8)}  $${(j.estCostUsd ?? j.costUsd ?? 0).toFixed(4)}  ${String(j.model || "").slice(0, 46)}`;
  const lines = ev.slice(0, 19).map(fmt);
  const total = ev.reduce((a, j) => a + (j.kind === "warmup" ? 0 : (j.seconds ?? j.durationSec ?? 0)), 0);
  writeFileSync(path.join(out, "video-evidence-summary.json"), JSON.stringify({ jobs: ev.length, activeSeconds: total, sample: ev[0] }, null, 1));
  add("evlog", `${head("services/gpu/production/video-run/evidence.jsonl · worker log, as saved", "Every GPU second, <i class='gold'>written down.</i>")}
  <pre class="mono" style="position:absolute;left:96px;right:96px;top:220px;font-size:17px;line-height:1.75;letter-spacing:0;text-transform:none;color:${C.fg};background:${C.raised};border:1.5px solid ${C.line};border-radius:14px;padding:22px 26px;white-space:pre;overflow:hidden">${lines.join("\n").replace(/</g, "&lt;")}</pre>
  <div class="mono gold" style="position:absolute;left:96px;bottom:44px;font-size:17px">${ev.length} jobs · ${(total / 60).toFixed(1)} active GPU-minutes in this log</div>`);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto("https://cineink.vercel.app/about", { waitUntil: "networkidle" });
for (const p of plates) {
  await page.evaluate(({ css, html }) => {
    document.getElementById("plate")?.remove(); document.getElementById("platecss")?.remove();
    const st = document.createElement("style"); st.id = "platecss"; st.textContent = css; document.head.appendChild(st);
    const d = document.createElement("div"); d.id = "plate"; d.innerHTML = html; document.body.appendChild(d);
  }, { css, html: p.html });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.querySelectorAll("#plate img")].map((i) => i.decode().catch(() => 0))); });
  await page.screenshot({ path: path.join(out, p.name + ".png") });
  console.log("plate", p.name);
}
await browser.close();
