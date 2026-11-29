/**
 * Artwork quality gates (Prompt 5).
 *
 * Ten gates from the art-direction brief. A few can be checked automatically
 * before rendering (preflight, from the compiled request) or after (CLIP score
 * on the worker). The rest need a human reviewer — the UI says so instead of
 * pretending a machine verified anatomy or storytelling.
 */
import type { GateResult, QualityGateId } from "../contracts";
import { TEXT_INDUCING, type CompiledRender } from "./compiler";
import { TEXT_NEGATIVE } from "./styles";

export interface GateDef {
  id: QualityGateId;
  title: string;
  question: string;
  /** "auto" gates get a machine verdict; reviewers can still override. */
  check: "auto" | "reviewer";
}

export const QUALITY_GATES: GateDef[] = [
  { id: "storytelling", title: "Visual storytelling", question: "Does the image read as this beat of the story without the lettering?", check: "reviewer" },
  { id: "composition", title: "Intentional composition", question: "Clear focal point, framing matches the shot type?", check: "auto" },
  { id: "character-consistency", title: "Consistent characters", question: "Does the character match the approved reference and locked DNA?", check: "auto" },
  { id: "perspective", title: "Perspective & environment", question: "Coherent horizon, scale and setting?", check: "reviewer" },
  { id: "anatomy", title: "Anatomy & faces", question: "Clean hands, limbs and facial features?", check: "reviewer" },
  { id: "expression-pose", title: "Expression & pose", question: "Do expression and pose suit the moment?", check: "reviewer" },
  { id: "no-duplicates", title: "No duplicate characters", question: "Each character appears once (no clones or twins)?", check: "auto" },
  { id: "no-text", title: "No text or watermarks", question: "No lettering, captions, signatures or watermarks in the art?", check: "auto" },
  { id: "no-artifacts", title: "No generation artifacts", question: "No melted details, seams or noise?", check: "reviewer" },
  { id: "color", title: "Professional color", question: "Palette and lighting follow the preset and scene?", check: "reviewer" },
];

const r = (id: QualityGateId, status: GateResult["status"], note = ""): GateResult => ({ id, status, by: "auto", note });

/** Checks that can be made from the compiled request before any pixels exist. */
export function preflightGates(c: CompiledRender): GateResult[] {
  const out: GateResult[] = [];
  const shot = c.sections.find((s) => s.label === "Shot" || s.label === "Sheet");
  const comp = c.sections.find((s) => s.label === "Composition");
  out.push(
    shot && shot.kept !== "dropped"
      ? r("composition", comp && comp.kept === "dropped" ? "warn" : "pass", comp?.kept === "dropped" ? "Composition guidance dropped for token budget." : "Shot framing and composition guidance are in the prompt.")
      : r("composition", "fail", "Shot framing missing from the prompt."),
  );
  if (c.strategy === "environment") out.push(r("character-consistency", "pass", "No characters in this panel."));
  else if (c.request.ipAdapterImageUrl) out.push(r("character-consistency", "warn", "Anchored with IP-Adapter. Final verdict needs a similarity score against the reference."));
  else out.push(r("character-consistency", "warn", "Unanchored: no approved reference, identity relies on text only."));

  out.push(
    c.strategy === "distant-group"
      ? r("no-duplicates", "warn", "Group shot: check that each figure appears once.")
      : r("no-duplicates", "pass", "One identity per panel; duplicate/clone terms are in the negative prompt."),
  );

  const negHasText = TEXT_NEGATIVE.split(", ").every((t) => `${c.request.negative}, ${c.request.negative2 ?? ""}`.includes(t));
  const inducing = TEXT_INDUCING.exec(c.request.prompt)?.[0];
  out.push(
    !negHasText
      ? r("no-text", "fail", "Text exclusions missing from the negative prompt.")
      : inducing
        ? r("no-text", "warn", `Prompt mentions "${inducing}", which often carries lettering. Check for stray text.`)
        : r("no-text", "pass", "Lettering, captions and watermarks are excluded; the publishing engine adds all text."),
  );
  return out;
}

/** Merge preflight/auto results with reviewer gates into a full checklist. */
export function initialGates(c: CompiledRender): GateResult[] {
  const pre = new Map(preflightGates(c).map((g) => [g.id, g]));
  return QUALITY_GATES.map((g) => pre.get(g.id) ?? { id: g.id, status: "unchecked", by: "reviewer", note: "" });
}

/** Turn a post-render similarity score into a consistency gate result. */
export function consistencyGate(score: number, method: "openclip" | "palette-heuristic" | "mock"): GateResult {
  if (method !== "openclip") {
    return { id: "character-consistency", status: "warn", by: "auto", note: `Scored ${score.toFixed(2)} with the ${method} (not CLIP). Review by eye.` };
  }
  const status = score >= 0.8 ? "pass" : score >= 0.7 ? "warn" : "fail";
  return { id: "character-consistency", status, by: "auto", note: `OpenCLIP similarity to anchor: ${score.toFixed(3)} (pass ≥ 0.80).` };
}

export function canApprove(gates: GateResult[]): { ok: boolean; reason?: string } {
  const failed = gates.filter((g) => g.status === "fail");
  if (failed.length) return { ok: false, reason: `Failing gates: ${failed.map((g) => g.id).join(", ")}` };
  const unchecked = gates.filter((g) => g.status === "unchecked");
  if (unchecked.length) return { ok: false, reason: `${unchecked.length} gate(s) still need a reviewer decision.` };
  return { ok: true };
}
