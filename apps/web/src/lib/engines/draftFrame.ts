/**
 * Procedural "draft frame" — an SVG storyboard sketch drawn from scene data and
 * Character DNA palettes. Used until real GPU art exists. Always labelled
 * provenance.source = "procedural" (no AI involved).
 */
import type { AssetRef, Character, Panel, Scene } from "../contracts";
import { hashString, mulberry32 } from "./util";

const SKY: Record<Scene["timeOfDay"], [string, string]> = {
  dawn: ["#F6B38E", "#5C6FA8"],
  day: ["#9AD0EC", "#E9F4FB"],
  dusk: ["#E07A4F", "#2C2550"],
  night: ["#0E1430", "#2B2F5C"],
};

const ZOOM: Record<Panel["shot"], number> = {
  establishing: 0.35,
  wide: 0.5,
  "high-angle": 0.5,
  medium: 1,
  "over-shoulder": 1.1,
  "low-angle": 1,
  close: 1.6,
  "extreme-close": 2.2,
};

function figure(c: Character, x: number, ground: number, scale: number, rng: () => number): string {
  const [base, accent, , light] = [...c.dna.palette, "#F4EFE6", "#F4EFE6"];
  const isCreature = c.species.toLowerCase() !== "human";
  const h = (isCreature ? 110 : 260) * scale;
  const w = (isCreature ? 125 : 82) * scale;
  const y = ground - h;
  if (isCreature) {
    return `<g>
      <ellipse cx="${x}" cy="${ground - h * 0.45}" rx="${w / 2}" ry="${h * 0.38}" fill="${accent}" stroke="#0B0B10" stroke-width="${3 * scale}"/>
      <polygon points="${x + w * 0.25},${y + h * 0.15} ${x + w * 0.45},${y - h * 0.2} ${x + w * 0.55},${y + h * 0.2}" fill="${accent}" stroke="#0B0B10" stroke-width="${3 * scale}"/>
      <circle cx="${x + w * 0.3}" cy="${y + h * 0.3}" r="${5 * scale}" fill="#FFD27A"/>
      <path d="M${x - w / 2} ${ground - h * 0.4} q${-w * 0.6} ${-h * 0.5} ${-w * 0.2} ${-h * 0.9}" stroke="${base}" stroke-width="${10 * scale}" fill="none" stroke-linecap="round"/>
    </g>`;
  }
  const lean = (rng() - 0.5) * 10 * scale;
  return `<g>
    <path d="M${x - w / 2} ${ground} L${x - w * 0.42 + lean} ${y + h * 0.3} Q${x} ${y + h * 0.18} ${x + w * 0.42 + lean} ${y + h * 0.3} L${x + w / 2} ${ground} Z" fill="${base}" stroke="#0B0B10" stroke-width="${3 * scale}"/>
    <circle cx="${x + lean}" cy="${y + h * 0.15}" r="${w * 0.32}" fill="${light}" stroke="#0B0B10" stroke-width="${3 * scale}"/>
    <path d="M${x - w * 0.34 + lean} ${y + h * 0.13} Q${x + lean} ${y - h * 0.05} ${x + w * 0.34 + lean} ${y + h * 0.12}" fill="${accent}" stroke="#0B0B10" stroke-width="${2 * scale}"/>
  </g>`;
}

export function draftFrameSVG(scene: Scene, panel: Panel, cast: Character[], w = 960, h = 600): string {
  const rng = mulberry32(hashString(panel.id));
  const [top, bottom] = SKY[scene.timeOfDay];
  const zoom = ZOOM[panel.shot];
  const ground = h * (panel.shot === "low-angle" ? 0.92 : panel.shot === "high-angle" ? 0.7 : 0.82);
  const chars = panel.characterIds.map((id) => cast.find((c) => c.id === id)).filter(Boolean) as Character[];

  // Skyline / environment
  let city = "";
  const blocks = 9 + Math.floor(rng() * 6);
  for (let i = 0; i < blocks; i++) {
    const bw = w / blocks;
    const bh = (0.15 + rng() * 0.35) * h * (zoom > 1 ? 0.6 : 1);
    city += `<rect x="${i * bw}" y="${ground - bh}" width="${bw * 0.9}" height="${bh}" fill="#0B0B10" opacity="${0.35 + rng() * 0.3}"/>`;
  }
  let lanterns = "";
  const nL = scene.timeOfDay === "night" || scene.timeOfDay === "dusk" ? 14 : 4;
  for (let i = 0; i < nL; i++) {
    const lx = rng() * w;
    const ly = rng() * ground * 0.8;
    const r = 3 + rng() * 6;
    lanterns += `<circle cx="${lx}" cy="${ly}" r="${r * 3}" fill="#E8B04B" opacity="0.12"/><circle cx="${lx}" cy="${ly}" r="${r}" fill="#FFD27A"/>`;
  }

  const spacing = w / (chars.length + 1);
  const figs = chars
    .slice(0, 3)
    .map((c, i) => figure(c, spacing * (i + 1) + (rng() - 0.5) * 40, ground + (zoom > 1 ? h * 0.3 : 0), zoom, rng))
    .join("");

  // Halftone + ink border
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
    <pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.3" fill="#0B0B10" opacity="0.25"/></pattern>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky)"/>
  ${lanterns}${city}
  <rect y="${ground}" width="${w}" height="${h - ground}" fill="#0B0B10" opacity="0.55"/>
  ${figs}
  <rect width="${w}" height="${h}" fill="url(#dots)" opacity="0.5"/>
</svg>`;
}

export function draftFrameAsset(scene: Scene, panel: Panel, cast: Character[]): AssetRef {
  const svg = draftFrameSVG(scene, panel, cast);
  return {
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    kind: "image",
    width: 960,
    height: 600,
    provenance: { source: "procedural", provider: "cineink-draft-frame", model: null, createdAt: new Date(0).toISOString() },
  };
}
