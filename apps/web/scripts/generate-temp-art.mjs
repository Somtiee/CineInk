#!/usr/bin/env node
/**
 * Generates CINEINK's TEMPORARY artwork (original, code-drawn SVG; no AI, no third-party assets).
 * Output: public/art/*.svg + public/art/manifest.json.
 * Every slot is meant to be replaced by genuine CINEINK GPU renders in Prompt 7 —
 * the manifest records the replacement brief for each slot.
 *   node scripts/generate-temp-art.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "art");
mkdirSync(OUT, { recursive: true });

const C = { ink: "#131311", charcoal: "#24231F", ivory: "#F4EFE6", gold: "#E9B86E", terra: "#AB614B", sage: "#8B9382", night: "#1C2230", deep: "#0E1119" };

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n) => Math.round(n * 10) / 10;

function defs(id) {
  return `<defs>
  <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.deep}"/><stop offset=".62" stop-color="${C.night}"/><stop offset="1" stop-color="#3A2A25"/></linearGradient>
  <radialGradient id="${id}-glow"><stop offset="0" stop-color="${C.gold}" stop-opacity=".9"/><stop offset=".35" stop-color="${C.gold}" stop-opacity=".25"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
  <radialGradient id="${id}-moon" cx=".45" cy=".4"><stop offset="0" stop-color="#FBF3E2"/><stop offset="1" stop-color="#E7D6B4"/></radialGradient>
  <pattern id="${id}-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.1" fill="${C.ink}" opacity=".35"/></pattern>
  <filter id="${id}-grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .08 0"/></filter>
</defs>`;
}

/** A floating island district: rock underside + rooftops + hanging lanterns. */
function island(r, cx, cy, w, scale, tone) {
  const h = 46 * scale;
  let s = `<g>`;
  // rock underside
  s += `<path d="M${f(cx - w / 2)} ${f(cy)} Q${f(cx - w * 0.3)} ${f(cy + h * 1.6)} ${f(cx)} ${f(cy + h * 2.4)} Q${f(cx + w * 0.32)} ${f(cy + h * 1.5)} ${f(cx + w / 2)} ${f(cy)} Z" fill="${tone}" />`;
  // rooftops
  let x = cx - w / 2 + 6 * scale;
  while (x < cx + w / 2 - 14 * scale) {
    const bw = (14 + r() * 22) * scale;
    const bh = (16 + r() * 46) * scale;
    const roof = r() > 0.45;
    s += `<rect x="${f(x)}" y="${f(cy - bh)}" width="${f(bw)}" height="${f(bh + 2)}" fill="${tone}"/>`;
    if (roof) s += `<path d="M${f(x - 2 * scale)} ${f(cy - bh)} L${f(x + bw / 2)} ${f(cy - bh - bw * 0.55)} L${f(x + bw + 2 * scale)} ${f(cy - bh)} Z" fill="${tone}"/>`;
    // lit windows
    for (let k = 0; k < 3; k++) if (r() > 0.55) s += `<rect x="${f(x + bw * (0.2 + 0.25 * k))}" y="${f(cy - bh * (0.3 + r() * 0.5))}" width="${f(2.4 * scale)}" height="${f(3.4 * scale)}" fill="${C.gold}" opacity=".85"/>`;
    x += bw + (1 + r() * 4) * scale;
  }
  // hanging lantern strings
  for (let k = 0; k < 4; k++) {
    const lx = cx - w * 0.38 + (w * 0.76 * k) / 3 + (r() - 0.5) * 12 * scale;
    const ly = cy + h * (0.6 + r() * 1.1);
    s += `<line x1="${f(lx)}" y1="${f(cy + 4)}" x2="${f(lx)}" y2="${f(ly)}" stroke="${tone}" stroke-width="${f(0.8 * scale)}"/>`;
    s += `<circle cx="${f(lx)}" cy="${f(ly)}" r="${f(16 * scale)}" fill="url(#G-glow)"/><rect x="${f(lx - 3.2 * scale)}" y="${f(ly - 4.4 * scale)}" width="${f(6.4 * scale)}" height="${f(8.8 * scale)}" rx="${f(2 * scale)}" fill="${k % 3 === 1 ? C.terra : C.gold}"/>`;
  }
  return s + `</g>`;
}

function skyLanterns(r, w, h, n, id) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h * 0.75;
    const z = 0.4 + r() * 1.2;
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(14 * z)}" fill="url(#${id}-glow)" opacity="${f(0.5 + r() * 0.5)}"/><rect x="${f(x - 2.2 * z)}" y="${f(y - 3 * z)}" width="${f(4.4 * z)}" height="${f(6 * z)}" rx="${f(1.4 * z)}" fill="${r() > 0.8 ? C.terra : C.gold}"/>`;
  }
  return s;
}

function stars(r, w, h, n) {
  let s = "";
  for (let i = 0; i < n; i++) s += `<circle cx="${f(r() * w)}" cy="${f(r() * h * 0.6)}" r="${f(0.4 + r() * 1.1)}" fill="${C.ivory}" opacity="${f(0.25 + r() * 0.6)}"/>`;
  return s;
}

/** Wren (small figure, big coat, satchel) + Ember (clockwork fox) on a rooftop edge — silhouettes. */
function heroes(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M-160 0 H220 V40 H-160 Z" fill="${C.ink}"/>
    <path d="M-160 0 L-120 -30 L-60 -30 L-30 0 Z" fill="${C.ink}"/>
    <!-- Wren -->
    <path d="M-8 0 L-14 -58 Q-18 -86 0 -92 Q18 -86 14 -58 L10 0 Z" fill="${C.ink}"/>
    <path d="M-16 -60 Q-26 -40 -30 -4 L-6 -4 Z" fill="${C.ink}"/>
    <circle cx="0" cy="-104" r="13" fill="${C.ink}"/>
    <path d="M-13 -106 Q0 -124 14 -106 Q10 -112 0 -113 Q-8 -112 -13 -106Z" fill="${C.terra}"/>
    <path d="M12 -78 L40 -96 L44 -90 L16 -72 Z" fill="${C.ink}"/>
    <rect x="38" y="-112" width="34" height="24" rx="2" fill="${C.ivory}" opacity=".92" transform="rotate(-18 38 -112)"/>
    <path d="M44 -106 l20 -6 M46 -100 l14 -4" stroke="${C.terra}" stroke-width="1.4" transform="rotate(-18 38 -112)"/>
    <!-- Ember -->
    <g transform="translate(-70 0)">
      <path d="M-22 0 Q-24 -22 -4 -26 L12 -26 Q22 -24 24 -10 L24 0 Z" fill="${C.ink}"/>
      <path d="M14 -26 L18 -44 L24 -28 Z M4 -27 L6 -44 L12 -28 Z" fill="${C.ink}"/>
      <circle cx="17" cy="-20" r="2.2" fill="${C.gold}"/>
      <path d="M-22 -8 Q-56 -12 -50 -46 Q-44 -30 -24 -20 Z" fill="${C.ink}"/>
    </g>
  </g>`;
}

function hero() {
  const W = 1600, H = 1000, r = rng(1207);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${defs("G")}
  <rect width="${W}" height="${H}" fill="url(#G-sky)"/>
  ${stars(r, W, H, 160)}
  <circle cx="1180" cy="250" r="120" fill="url(#G-moon)" opacity=".95"/>
  <circle cx="1180" cy="250" r="260" fill="url(#G-glow)" opacity=".18"/>
  ${skyLanterns(r, W, H, 38, "G")}
  <g opacity=".75">${island(r, 300, 400, 360, 0.8, "#3B4152")}${island(r, 1380, 500, 300, 0.7, "#3B4152")}</g>
  <g>${island(r, 820, 540, 520, 1.15, "#252936")}</g>
  <circle cx="1140" cy="760" r="170" fill="url(#G-glow)" opacity=".22"/>${heroes(1140, 860, 1.25)}
  <rect y="${H - 120}" width="${W}" height="120" fill="${C.ink}"/>
  <rect width="${W}" height="${H}" filter="url(#G-grain)"/>
</svg>`;
}

function cover() {
  const W = 600, H = 900, r = rng(4401);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${defs("G")}
  <rect width="${W}" height="${H}" fill="url(#G-sky)"/>
  ${stars(r, W, H, 90)}
  <circle cx="390" cy="420" r="120" fill="url(#G-moon)"/>
  <circle cx="390" cy="420" r="240" fill="url(#G-glow)" opacity=".16"/>
  ${skyLanterns(r, W, H, 22, "G")}
  <g>${island(r, 280, 600, 440, 1, "#242836")}</g>
  ${heroes(330, 820, 0.95)}
  <rect y="840" width="${W}" height="60" fill="${C.ink}"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none" stroke="${C.ivory}" stroke-opacity=".35" stroke-width="1.5"/>
  <rect width="${W}" height="${H}" fill="url(#G-dots)" opacity=".25"/>
  <rect width="${W}" height="${H}" filter="url(#G-grain)"/>
</svg>`;
}

/** Character turnaround sketch plate (silhouette + palette chips) — a placeholder for the real reference sheet. */
function plate(id, palette, kind) {
  const W = 800, H = 1000;
  const [a, b, c, d] = palette;
  const fig =
    kind === "fox"
      ? `<g transform="translate(400 640) scale(3.2)"><path d="M-22 0 Q-24 -22 -4 -26 L12 -26 Q22 -24 24 -10 L24 0 Z" fill="${b}" stroke="${C.ink}" stroke-width="1.5"/><path d="M14 -26 L18 -44 L24 -28 Z M4 -27 L6 -44 L12 -28 Z" fill="${b}" stroke="${C.ink}" stroke-width="1.5"/><circle cx="17" cy="-19" r="2.4" fill="${c}"/><path d="M-22 -8 Q-56 -12 -50 -46 Q-44 -30 -24 -20 Z" fill="${a}" stroke="${C.ink}" stroke-width="1.5"/></g>`
      : `<g transform="translate(400 820) scale(${kind === "tall" ? 3.6 : 3.1})"><path d="M-14 0 L-20 -70 Q-24 -100 0 -106 Q24 -100 20 -70 L14 0 Z" fill="${b}" stroke="${C.ink}" stroke-width="1.6"/><path d="M-20 -72 Q-32 -40 -36 -2 L-10 -2 Z" fill="${a}" stroke="${C.ink}" stroke-width="1.6"/><circle cx="0" cy="-120" r="15" fill="${d}" stroke="${C.ink}" stroke-width="1.6"/><path d="M-15 -122 Q0 -142 16 -122 Q10 -130 0 -131 Q-9 -130 -15 -122Z" fill="${c}" stroke="${C.ink}" stroke-width="1.2"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${C.ivory}"/>
  <g stroke="${C.ink}" stroke-opacity=".08">${Array.from({ length: 20 }, (_, i) => `<line x1="0" y1="${i * 50}" x2="${W}" y2="${i * 50}"/><line x1="${i * 50}" y1="0" x2="${i * 50}" y2="${H}"/>`).join("")}</g>
  <ellipse cx="400" cy="${kind === "fox" ? 644 : 824}" rx="150" ry="14" fill="${C.ink}" opacity=".12"/>
  ${fig}
  ${palette.map((p, i) => `<rect x="${60 + i * 70}" y="${H - 110}" width="54" height="54" rx="6" fill="${p}" stroke="${C.ink}" stroke-opacity=".3"/>`).join("")}
</svg>`;
}

const PLATES = [
  ["char-wren", ["#2B3A55", "#E8B04B", "#C1432E", "#F4EFE6"], "small"],
  ["char-ember", ["#7A4A22", "#D97B3B", "#FFD27A", "#2A1D14"], "fox"],
  ["char-sorrel", ["#202A44", "#B8C4D6", "#C9A227", "#F6F1E7"], "tall"],
];

const files = { "hero-floating-city.svg": hero(), "cover-lantern-cartographer.svg": cover() };
for (const [id, pal, kind] of PLATES) files[`plate-${id}.svg`] = plate(id, pal, kind);
for (const [name, svg] of Object.entries(files)) writeFileSync(join(OUT, name), svg);

const manifest = {
  note: "TEMPORARY original artwork drawn by scripts/generate-temp-art.mjs (no AI, no third-party assets). Replace each slot with a genuine CINEINK GPU render in Prompt 7 and set status to 'final' with gpu provenance.",
  generatedBy: "apps/web/scripts/generate-temp-art.mjs",
  slots: [
    { id: "hero", file: "/art/hero-floating-city.svg", status: "temporary", usedIn: ["landing hero"], aspect: "16:10", replaceWith: "SDXL 1536×960: Halloway floating city at night, paper lanterns, Wren and Ember silhouetted on a rooftop, Ink & Lantern style" },
    { id: "cover", file: "/art/cover-lantern-cartographer.svg", status: "temporary", usedIn: ["landing cover", "reader title page", "library card"], aspect: "2:3", replaceWith: "SDXL 832×1216 cover: Wren holding a glowing map, Ember at her feet, moon, floating city; leave top 30% clear for title" },
    ...PLATES.map(([id]) => ({ id: `plate-${id}`, file: `/art/plate-${id}.svg`, status: "temporary", usedIn: ["Character DNA section", "studio characters"], aspect: "4:5", replaceWith: `Character reference sheet for ${id} (compileCharacterSheet) → IP-Adapter anchor` })),
    { id: "panels", file: "(runtime) draftFrame.ts", status: "temporary", usedIn: ["storyboard", "reader", "motion"], aspect: "16:10", replaceWith: "Per-panel SDXL + IP-Adapter renders registered in public/demo/manifest.json (gpu-cached provenance)" },
  ],
};
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`wrote ${Object.keys(files).length} svg + manifest.json → ${OUT}`);
