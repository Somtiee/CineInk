// Renders every text element of the demo video (titles, labels, captions, data cards) as transparent PNGs,
// using the real CineInk brand fonts and tokens loaded from the deployed site. Output: ./cards/*.png
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("D:/CINEINK/apps/web/package.json");
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "cards");
mkdirSync(out, { recursive: true });
const BASE = "https://cineink.vercel.app";
const only = process.argv[2] || "";

const C = { canvas: "#131311", raised: "#24231f", line: "#35332d", fg: "#f4efe6", muted: "#a8a397", accent: "#ab614b", gold: "#e9b86e" };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const base = (W, H) => `
  html,body{background:transparent!important}
  body::before,body::after{display:none!important}
  body>*{display:none!important}
  #card{display:block!important;position:fixed;left:0;top:0;width:${W}px;height:${H}px;color:${C.fg};font-family:var(--font-body),sans-serif;z-index:99999;overflow:hidden}
  .serif{font-family:var(--font-serif),serif;font-weight:400;letter-spacing:-0.01em}
  .mono{font-family:var(--font-code),monospace;letter-spacing:.22em;text-transform:uppercase}
  .gold{color:${C.gold}} .muted{color:${C.muted}} i{font-style:italic}
  .pill{display:inline-flex;align-items:center;gap:14px;padding:12px 22px;border-radius:999px;background:rgba(19,19,17,.97);border:1.5px solid rgba(233,184,110,.6);font-size:19px;color:${C.fg};backdrop-filter:blur(6px)}
  .dot{width:10px;height:10px;border-radius:50%;background:${C.gold}}
  .cap{position:absolute;left:50%;transform:translateX(-50%);bottom:46px;max-width:1500px;width:max-content;text-align:center;font-size:38px;line-height:1.28;padding:12px 30px 14px;border-radius:14px;background:rgba(12,12,10,.72);color:${C.fg};text-wrap:balance}
`;

const cards = [];
const add = (name, html, W = 1920, H = 1080) => cards.push({ name, html, W, H });

// ---------- Logo reveal ----------
add("logo", `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px">
  <img src="${BASE}/icon.svg" style="width:132px;height:132px">
  <div class="serif" style="font-size:168px;line-height:1">Cine<i class="gold">ink</i></div>
  <div class="serif" style="font-size:54px;color:${C.fg};opacity:.92">From imagination <i class="gold">to motion.</i></div>
</div>`);

// ---------- Act titles (lower-left) ----------
const acts = [
  ["act2", "01", "The problem", "One character. <i class='gold'>Many strangers.</i>"],
  ["act3", "02", "Story Director", "From words <i class='gold'>to worlds.</i>"],
  ["act4", "03", "Character DNA", "Same face, <i class='gold'>every frame.</i>"],
  ["act5", "04", "Visual consistency", "Measured, <i class='gold'>then reviewed.</i>"],
  ["act6", "05", "Comic publishing", "Ink, letters, <i class='gold'>pages.</i>"],
  ["act7", "06", "Voice & motion", "From comic <i class='gold'>to cinema.</i>"],
  ["act8", "07", "Built on Vast", "Rented by the hour. <i class='gold'>Then gone.</i>"],
];
for (const [n, num, eyebrow, title] of acts)
  add(n, `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;background:radial-gradient(ellipse at center, rgba(19,19,17,.0) 0%, rgba(19,19,17,0) 60%)">
    <div class="mono gold" style="font-size:22px">${num} &nbsp;—&nbsp; ${esc(eyebrow)}</div>
    <div class="serif" style="font-size:118px;line-height:1.02;text-align:center">${title}</div>
  </div>`);

// ---------- Provenance / evidence labels (top-left pills) ----------
const labels = {
  "lbl-cached": "Pre-rendered on Vast.ai — cached",
  "lbl-app": "Live capture · cineink.vercel.app · demo mode",
  "lbl-film": "Motion comic · rendered locally with FFmpeg · real audio",
  "lbl-clip": "Genuine GPU output · Wan2.2 clip · real time, unedited",
  "lbl-montage": "Edited montage",
  "lbl-bench": "Benchmark · RTX 3090 on Vast.ai · logged 2026-11-29",
  "lbl-baseline": "Real baseline renders · text only · rejected in review",
  "lbl-reference": "Reference-conditioned · same prompt & seed",
  "lbl-log": "Saved evidence log · not a screen recording",
  "lbl-mobile": "Live capture · 390 px phone viewport",
  "lbl-anchor": "Approved anchors · human-selected",
};
for (const [n, t] of Object.entries(labels))
  add(n, `<div style="position:absolute;left:64px;top:52px"><span class="pill mono"><span class="dot"></span>${esc(t)}</span></div>`);

// ---------- Data cards ----------
const stat = (big, small) => `<div style="flex:1;border-top:1.5px solid ${C.line};padding-top:22px"><div class="serif" style="font-size:96px;line-height:1">${big}</div><div class="mono muted" style="font-size:17px;margin-top:14px;line-height:1.6">${small}</div></div>`;
add("bench", `<div style="position:absolute;left:150px;right:150px;top:250px">
  <div class="mono gold" style="font-size:20px">OpenCLIP ViT-H-14 similarity to the approved anchor · 6 matched pairs</div>
  <div style="display:flex;gap:60px;margin-top:40px">
    ${stat("0.496", "Text-only baseline<br>mean · range 0.396–0.598")}
    ${stat("<span class='gold'>0.696</span>", "Reference-conditioned<br>mean · range 0.617–0.764")}
    ${stat("6 / 6", "Pairs won by the reference<br>6 / 6 baselines rejected by a person")}
  </div>
  <div class="muted" style="font-size:26px;margin-top:56px;max-width:1300px;line-height:1.45">Same prompt, seed, size, 28 steps, CFG 6.5. Only the IP-Adapter reference differs (+0.16 s per image). Similarity is a proxy, not proof of identity, so every panel is also reviewed by a person.</div>
</div>`);
add("vast", `<div style="position:absolute;left:150px;right:150px;top:215px">
  <div class="mono gold" style="font-size:20px">From the worker evidence logs · two Vast.ai sessions · 2026-11-29</div>
  <div style="display:flex;gap:56px;margin-top:40px">
    ${stat("117.9", "Active GPU minutes<br>34.0 illustration + 83.9 video")}
    ${stat("RTX&nbsp;3090", "24 GB · peak VRAM 14.7 GB (SDXL)<br>16.6 GB (Wan2.2, tiled VAE)")}
    ${stat("<span class='gold'>$0.53</span>", "Session 1, billed by Vast<br>all sessions ≈ $0.76 (estimate)")}
  </div>
  <div style="display:flex;gap:56px;margin-top:54px">
    ${stat("228", "Logged GPU jobs, excl. warm-up<br>199 image · 10 scoring · 19 video")}
    ${stat("56", "Images accepted<br>of 109 reviewed")}
    ${stat("7", "Living panels accepted<br>Wan2.2-TI2V-5B · 1 rejected")}
  </div>
  <div class="muted" style="font-size:22px;margin-top:44px">SDXL + IP-Adapter Plus · OpenCLIP · Wan2.2 · Depth Anything V2. Independent project — not sponsored or endorsed by Vast.ai.</div>
</div>`);
add("arch", `<div style="position:absolute;left:150px;right:150px;top:330px;display:flex;align-items:center;gap:26px;font-size:30px">
  ${[["Vercel", "public demo · cached results"], ["Your device", "Kokoro voices · MP4 export"], ["Vast.ai GPU", "temporary · SSH only · destroyed"]].map(([a, b], i) => `
  ${i ? `<div class="gold serif" style="font-size:64px">⇄</div>` : ""}
  <div style="flex:1;border:1.5px solid ${i === 2 ? C.gold : C.line};border-radius:20px;padding:34px 30px;background:rgba(36,35,31,.82)">
    <div class="serif" style="font-size:58px">${a}</div><div class="mono muted" style="font-size:17px;margin-top:14px">${b}</div></div>`).join("")}
</div>
<div class="muted" style="position:absolute;left:150px;right:150px;top:640px;font-size:27px;line-height:1.5">Live mode needs an operator token; the public site never calls the GPU. Every cached asset carries its provenance: model, GPU, seconds and estimated cost.</div>`);

// ---------- Final card ----------
add("final", `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;text-align:center">
  <img src="${BASE}/icon.svg" style="width:96px;height:96px">
  <div class="serif" style="font-size:150px;line-height:1;letter-spacing:.06em">CINEINK</div>
  <div class="serif" style="font-size:54px">From imagination <i class="gold">to motion.</i></div>
  <div class="mono" style="font-size:24px;margin-top:26px">Built on Vast. &nbsp;·&nbsp; <span class="gold">@vast_ai</span> &nbsp;·&nbsp; <span class="gold">#BuiltOnVast</span></div>
  <div class="mono muted" style="font-size:19px;margin-top:30px;line-height:1.9;letter-spacing:.12em;text-transform:none">cineink.vercel.app &nbsp;·&nbsp; github.com/Somtiee/CineInk</div>
  <div class="muted" style="font-size:17px;margin-top:8px">Independent project. Not sponsored or endorsed by Vast.ai. Original fictional characters.</div>
</div>`);
add("urls", `<div style="position:absolute;left:64px;bottom:150px"><span class="pill mono" style="text-transform:none;letter-spacing:.1em">cineink.vercel.app &nbsp;·&nbsp; github.com/Somtiee/CineInk</span></div>`);

// ---------- Captions ----------
const narr = JSON.parse(readFileSync(path.join(here, "narration.json"), "utf8"));
// split long lines into readable caption chunks (<= ~84 chars), at sentence then clause boundaries
function chunk(text, max = 84) {
  const sents = text.split(/(?<=[.?!…:])\s+/).map((s) => s.trim()).filter(Boolean);
  const outc = [];
  for (const s of sents) {
    if (s.length <= max) { outc.push(s); continue; }
    let cur = "";
    for (const part of s.split(/(?<=,)\s+/)) {
      if (cur && (cur + " " + part).length > max) { outc.push(cur); cur = part; } else cur = cur ? cur + " " + part : part;
    }
    if (cur) outc.push(cur);
  }
  // merge very short neighbours
  const merged = [];
  for (const c of outc) { if (merged.length && (merged.at(-1) + " " + c).length <= max) merged[merged.length - 1] += " " + c; else merged.push(c); }
  return merged;
}
const capIndex = {};
for (const L of narr.lines) {
  const parts = chunk(L.text);
  capIndex[L.id] = parts;
  parts.forEach((p, k) => add(`cap-${L.id}-${k}`, `<div class="cap">${esc(p)}</div>`));
  parts.forEach((p, k) => add(`vcap-${L.id}-${k}`, `<div class="cap" style="max-width:940px;font-size:44px;bottom:300px">${esc(p)}</div>`, 1080, 1920));
}
writeFileSync(path.join(out, "captions.json"), JSON.stringify(capIndex, null, 1));
// flagship film's own subtitles (shown while the film plays with its own audio)
const srt = readFileSync("D:/CINEINK/apps/web/public/media/flagship/the-last-lighthouse.srt", "utf8").trim().split(/\r?\n\r?\n/);
for (const blk of srt) {
  const [n, , ...txt] = blk.split(/\r?\n/);
  const t = txt.join(" ");
  const italic = t.startsWith("<i>");
  add(`film-${n}`, `<div class="cap" style="${italic ? "font-style:italic" : ""}">${esc(t.replace(/<\/?i>/g, ""))}</div>`);
}

// vertical (1080x1920) variants of captions and labels for the social edit
add("vlogo", `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;text-align:center">
  <img src="${BASE}/icon.svg" style="width:120px;height:120px">
  <div class="serif" style="font-size:150px;line-height:1">Cine<i class="gold">ink</i></div>
  <div class="serif" style="font-size:56px">From imagination<br><i class="gold">to motion.</i></div></div>`, 1080, 1920);
add("vfinal", `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;text-align:center">
  <img src="${BASE}/icon.svg" style="width:100px;height:100px">
  <div class="serif" style="font-size:128px;letter-spacing:.06em;line-height:1">CINEINK</div>
  <div class="serif" style="font-size:54px">From imagination<br><i class="gold">to motion.</i></div>
  <div class="mono" style="font-size:26px;margin-top:30px;line-height:1.9">Built on Vast.<br><span class="gold">@vast_ai · #BuiltOnVast</span></div>
  <div class="mono muted" style="font-size:22px;margin-top:20px;text-transform:none;letter-spacing:.08em;line-height:1.9">cineink.vercel.app<br>github.com/Somtiee/CineInk</div>
  <div class="muted" style="font-size:20px;margin-top:6px;max-width:800px">Independent project. Not sponsored or endorsed by Vast.ai.</div></div>`, 1080, 1920);
for (const n of ["lbl-cached", "lbl-film", "lbl-clip", "lbl-mobile", "lbl-app"])
  add("v" + n, `<div style="position:absolute;left:54px;top:110px"><span class="pill mono" style="font-size:18px"><span class="dot"></span>${esc(labels[n])}</span></div>`, 1080, 1920);

// ---------- Evidence reel cards (from the saved worker log + review file) ----------
{
  const VRD = "D:/CINEINK/services/gpu/production/video-run/";
  const ev = readFileSync(VRD + "evidence.jsonl", "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
  const rv = JSON.parse(readFileSync(VRD + "review.json", "utf8")).decisions;
  for (const j of ev) {
    const m = j.meta || {};
    if (m.task !== "image-to-video") continue;
    const key = `${m.clip}-seed1147`; const r = rv[key] || rv[`${m.clip}-smoke-seed1147`];
    if (!r || m.steps !== 40) continue;
    const ok = r[0] === "accept";
    add(`ev-${m.clip}`, `<div style="position:absolute;left:64px;right:64px;bottom:40px;background:rgba(12,12,10,.84);border:1.5px solid ${ok ? C.gold : "#d9735a"};border-radius:16px;padding:20px 26px">
      <div class="mono" style="font-size:18px;color:${ok ? C.gold : "#d9735a"}">${ok ? "Accepted" : "Rejected in review"} · ${esc(m.clip)} · Wan2.2-TI2V-5B · RTX 3090 · started ${j.startedAt.replace("T", " ").replace("Z", " UTC")}</div>
      <div style="font-size:25px;margin-top:10px">GPU time to generate: <b>${j.seconds.toFixed(1)} s</b> · ${m.steps} steps · ${m.frames} frames at ${m.width}×${m.height} · peak VRAM ${(j.vramPeakMb / 1000).toFixed(1)} GB</div>
      <div class="muted" style="font-size:21px;margin-top:6px">Playing at its real 24 fps speed, unedited (raw output file). Reviewer: “${esc(r[2])}”</div></div>`);
  }
  add("ev-intro", `<div style="position:absolute;left:160px;right:160px;top:250px">
    <div class="mono gold" style="font-size:22px">CineInk · technical evidence reel</div>
    <div class="serif" style="font-size:96px;line-height:1.05;margin-top:22px">Saved GPU evidence, <i class="gold">uncut.</i></div>
    <div style="font-size:30px;line-height:1.5;margin-top:34px;max-width:1500px">No GPU is running now. This reel replays what was saved during the Vast.ai sessions on 2026-11-29: raw Wan2.2 clips at real playback speed, the worker's evidence log, nvidia-smi output, the benchmark, and the full motion comic, unedited.</div>
    <div class="muted" style="font-size:24px;margin-top:26px">Not a screen recording of a live session. Nothing here is sped up or re-generated.</div></div>`);
  add("ev-film", `<div style="position:absolute;left:64px;top:52px"><span class="pill mono"><span class="dot"></span>Full motion comic · 79.5 s · unedited file · art pre-rendered on Vast.ai — cached</span></div>`);
  add("ev-end", `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;text-align:center">
    <div class="serif" style="font-size:96px">CINEINK</div>
    <div class="mono" style="font-size:22px">Built on Vast. · <span class="gold">@vast_ai · #BuiltOnVast</span></div>
    <div class="mono muted" style="font-size:19px;text-transform:none;letter-spacing:.1em">cineink.vercel.app/evidence · github.com/Somtiee/CineInk</div></div>`);
  const smi = readFileSync("D:/CINEINK/services/gpu/production/session/production-nvidia-smi.txt", "utf8").split(/\r?\n/).slice(0, 18).join("\n");
  add("ev-smi", `<div style="position:absolute;left:96px;top:64px"><div class="mono gold" style="font-size:18px">services/gpu/production/session/production-nvidia-smi.txt · captured on the instance, 2026-11-29</div>
    <div class="serif" style="font-size:58px;margin-top:10px">The rented GPU, <i class="gold">as it reported itself.</i></div></div>
    <pre style="position:absolute;left:96px;right:96px;top:230px;font-family:var(--font-code),monospace;font-size:19px;line-height:1.5;background:${C.raised};border:1.5px solid ${C.line};border-radius:14px;padding:22px 26px;white-space:pre;overflow:hidden">${esc(smi)}</pre>`);
}

// ---------- Render ----------
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1920 }, deviceScaleFactor: 1 });
await page.goto(BASE + "/about", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
let n = 0;
for (const c of cards) {
  if (only && !c.name.startsWith(only)) continue;
  await page.setViewportSize({ width: c.W, height: c.H });
  await page.evaluate(({ css, html }) => {
    document.getElementById("card")?.remove();
    document.getElementById("cardcss")?.remove();
    const st = document.createElement("style"); st.id = "cardcss"; st.textContent = css; document.head.appendChild(st);
    const d = document.createElement("div"); d.id = "card"; d.innerHTML = html; document.body.appendChild(d);
  }, { css: base(c.W, c.H), html: c.html });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.querySelectorAll("#card img")].map((i) => i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))); });
  await page.screenshot({ path: path.join(out, c.name + ".png"), omitBackground: true, clip: { x: 0, y: 0, width: c.W, height: c.H } });
  n++;
}
await browser.close();
writeFileSync(path.join(out, "index.json"), JSON.stringify(cards.map((c) => ({ name: c.name, W: c.W, H: c.H })), null, 1));
console.log("cards rendered", n);
