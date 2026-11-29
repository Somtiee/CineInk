/**
 * Intelligent Art Director — compatibility layer over the generation compiler
 * (engines/compiler.ts). Older call sites (Bible preview, landing page) keep this
 * shape; new code should call compilePanelRender / compileReferenceRender directly.
 */
import type { Character, Panel, RenderRequest, Scene, Screenplay } from "../contracts";
import { compilePanelRender, compileReferenceRender, estimateClipTokens, type CompileContext } from "./compiler";

/** Back-compat token estimate (Prompt 1 API). */
export function estimateTokens(s: string): number {
  return estimateClipTokens(s);
}

export interface CompiledPanel {
  request: RenderRequest;
  tokens: number;
  primaryCharacterId: string | null;
  sections: { label: string; text: string }[];
}

export function compilePanel(sp: Screenplay, scene: Scene, panel: Panel, ctx: Partial<CompileContext> = {}): CompiledPanel {
  const c = compilePanelRender(sp, scene, panel, { aspect: "page", ...ctx });
  return {
    request: c.request,
    tokens: c.tokens.prompt,
    primaryCharacterId: c.focusCharacterId,
    sections: c.sections.filter((s) => s.kept !== "dropped").map((s) => ({ label: s.label, text: s.text })),
  };
}

/** Character turnaround sheet request (Prompt 1 API). */
export function compileCharacterSheet(sp: Screenplay, c: Character, ctx: Partial<CompileContext> = {}): RenderRequest {
  return compileReferenceRender(sp, c, { kind: "turnaround", label: "front / three-quarter / back", outfitId: null }, { aspect: "page", ...ctx }).request;
}
