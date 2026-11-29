/**
 * Character regions and continuity findings for the Consistency Inspector (Prompt 6).
 *
 * There is no face/person detector in the stack, so regions start from a shot-
 * and slot-based estimate and are corrected by a person in the inspector. The
 * similarity score is a PROXY: embeddings neither prove identity nor guarantee
 * continuity, and the human verdict always wins.
 */
import type { Box, Character, ContinuityCheck, Panel, Screenplay } from "../contracts";
import { anchorFor, identitySource, resolveOutfit } from "./compiler";
import { findStyle } from "./styles";

const FAR = ["establishing", "wide", "high-angle"];
const NEAR = ["close", "extreme-close"];

/** Region for a character in a panel: the saved box, else an estimate from shot + position. */
export function regionFor(panel: Panel, characterId: string): Box {
  const saved = panel.regions?.[characterId];
  if (saved) return saved;
  const n = Math.max(1, panel.characterIds.length);
  const i = Math.max(0, panel.characterIds.indexOf(characterId));
  const w = Math.max(0.3, Math.min(1, 1 / n + (n > 1 ? 0.12 : 0)));
  const center = (i + 0.5) / n;
  const x = Math.min(1 - w, Math.max(0, center - w / 2));
  if (NEAR.includes(panel.shot)) return { x, y: 0, w, h: 1 };
  if (FAR.includes(panel.shot)) return { x, y: 0.3, w, h: 0.62 };
  return { x, y: 0.06, w, h: 0.88 };
}

export type Band = "strong" | "check" | "weak" | "unscored";

/** Similarity proxy bands (OpenCLIP cosine). Heuristic scores are never banded "strong". */
export function bandFor(check: ContinuityCheck | undefined): Band {
  if (!check || check.score == null) return "unscored";
  if (check.method !== "openclip") return "check";
  return check.score >= 0.8 ? "strong" : check.score >= 0.7 ? "check" : "weak";
}

export interface Finding {
  level: "info" | "warn" | "issue";
  text: string;
}

export function continuityFindings(sp: Screenplay, panel: Panel, characterId: string, styleId?: string): Finding[] {
  const out: Finding[] = [];
  const c = identitySource(sp, characterId) as Character | undefined;
  if (!c) return [{ level: "issue", text: "Character is not in the Production Bible." }];
  const anchor = anchorFor(c);
  const check = panel.checks?.[characterId];
  const artUrl = panel.art?.url ?? null;
  if (!anchor) out.push({ level: "warn", text: "No approved anchor reference — there is nothing to compare against." });
  if (anchor?.ref && styleId && anchor.ref.settings.styleId !== findStyle(styleId).id) out.push({ level: "warn", text: `Anchor rendered in ${findStyle(anchor.ref.settings.styleId).name}; panels use ${findStyle(styleId).name}.` });
  if (!panel.art || panel.art.provenance.source === "procedural") out.push({ level: "info", text: "Panel shows a procedural draft frame, not a render — any score here is meaningless." });
  if (check && check.artUrl !== artUrl) out.push({ level: "warn", text: "Art changed since the last check — the score is stale." });
  if (check?.score != null && check.method === "openclip" && check.score < 0.7) out.push({ level: "issue", text: `Low similarity proxy (${check.score.toFixed(2)}). Look at face, hair and outfit.` });
  if (check?.human === "issue") out.push({ level: "issue", text: `Reviewer flagged: ${check.note || "continuity issue"}` });
  const scene = sp.scenes.find((s) => s.panels.some((p) => p.id === panel.id));
  const outfit = scene ? resolveOutfit(c, scene) : null;
  if (outfit?.warning) out.push({ level: "warn", text: outfit.warning });
  return out;
}

/** Panels whose check needs a new take: flagged by a reviewer or weak on OpenCLIP. */
export function needsRegeneration(panel: Panel, characterId: string): boolean {
  const ch = panel.checks?.[characterId];
  return ch?.human === "issue" || bandFor(ch) === "weak";
}
