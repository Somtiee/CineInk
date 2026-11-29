/**
 * Landing / gallery art slots (Prompt 7). Filled by services/gpu/scripts/ingest.py with
 * ACCEPTED Vast.ai renders; until then each slot falls back to its temporary SVG.
 * Cached GPU art is always shown with its label ("Pre-rendered on Vast.ai — cached").
 */
import site from "../../public/art/site.json";

export interface SiteArt {
  file: string;
  alt: string;
  /** Production the art belongs to (copy next to the art must match it). */
  production: string | null;
  /** null for temporary art; otherwise the honest provenance label to display. */
  label: string | null;
  width?: number | null;
  height?: number | null;
}

type Slot = { file: string; alt?: string; production?: string; label: string; width?: number | null; height?: number | null };
const slots = (site as { slots: Record<string, Slot> }).slots;

const FALLBACK: Record<string, SiteArt> = {
  hero: { file: "/art/hero-floating-city.svg", alt: "", production: null, label: null },
  cover: { file: "/art/cover-lantern-cartographer.svg", alt: "Cover: a girl and a clockwork fox on a rooftop beneath a floating city of lanterns", production: null, label: null },
};

export function siteArt(slot: keyof typeof FALLBACK | string): SiteArt {
  const s = slots[slot];
  if (s) return { file: s.file, alt: s.alt ?? "", production: s.production ?? null, label: s.label, width: s.width, height: s.height };
  return FALLBACK[slot] ?? { file: "", alt: "", production: null, label: null };
}
