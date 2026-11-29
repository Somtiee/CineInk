/**
 * Render plan export (Prompt 5): every approved panel's compiled request, ready
 * to replay on any worker with services/gpu/scripts/render_plan.py.
 *
 * IP-Adapter anchors that are local fixtures (data: URLs) cannot be sent to a
 * worker; they are stripped and reported so nobody mistakes a fixture-anchored
 * plan for an identity-conditioned one.
 */
import type { RenderPlan, Screenplay } from "./contracts";
import { COMPILER_VERSION, compilePanelRender, type CompileContext } from "./engines/compiler";
import { nowIso } from "./engines/util";

export function buildRenderPlan(sp: Screenplay, ctx: CompileContext): { plan: RenderPlan | null; skippedScenes: number; strippedAnchors: number } {
  let skippedScenes = 0;
  let strippedAnchors = 0;
  const items: RenderPlan["items"] = [];
  for (const scene of sp.scenes) {
    if (!scene.approved) {
      skippedScenes++;
      continue;
    }
    for (const panel of scene.panels) {
      const c = compilePanelRender(sp, scene, panel, { ...ctx, take: 1 });
      const request = { ...c.request };
      const settings = { ...c.settings };
      if (request.ipAdapterImageUrl?.startsWith("data:")) {
        request.ipAdapterImageUrl = null;
        request.ipAdapterScale = 0;
        settings.ipAdapter = null;
        settings.ipAdapterScale = 0;
        settings.referenceId = null;
        strippedAnchors++;
      }
      items.push({ target: { kind: "panel", sceneId: scene.id, panelId: panel.id }, take: 1, request, settings });
    }
  }
  const style = items[0]?.settings.styleId ?? ctx.styleId ?? sp.style.id;
  return {
    plan: items.length ? { format: "cineink-render-plan@1", compilerVersion: COMPILER_VERSION, styleId: style, createdAt: nowIso(), items } : null,
    skippedScenes,
    strippedAnchors,
  };
}
