/**
 * Exports the THE LAST LIGHTHOUSE production plan for a GPU session (Prompt 7).
 *
 *   npm run plan:flagship   →  services/gpu/production/flagship.plan.json
 *
 * Every request is compiled by the real CINEINK compiler (same prompts, negatives,
 * seeds, sizes and IP-Adapter scales the studio would send). Anchors do not exist
 * until a person approves one on the GPU, so conditioned requests carry the
 * placeholder "{{anchor:<characterId>}}", resolved by services/gpu/scripts/produce.py
 * after the anchor review. Runs under Vitest only to reuse the app's TS + path aliases.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Character, Panel, ReferenceImage, RenderRequest, Scene, Screenplay } from "@/lib/contracts";
import { buildLastLighthouseScreenplay } from "@/lib/demo/lastLighthouse";
import { COMPILER_VERSION, SDXL_BUCKETS, compilePanelRender, compileReferenceRender, type CompileContext } from "@/lib/engines/compiler";
import { ART_STYLES, findStyle } from "@/lib/engines/styles";
import { hashString } from "@/lib/engines/util";

const OUT = join(__dirname, "../../../services/gpu/production/flagship.plan.json");
const CTX: CompileContext = { aspect: "page", styleId: "ink-lantern" };
const PANEL_TAKES = Number(process.env.PANEL_TAKES ?? 2);

type Item = { id: string; kind: string; target: Record<string, unknown>; take: number; request: RenderRequest; notes?: string };
type Stage = { id: string; title: string; needsAnchors: string[]; review: string; items: Item[] };

const placeholder = (id: string) => `{{anchor:${id}}}`;

/** A clone of the screenplay where every character's approved anchor is the placeholder. */
function withPlaceholderAnchors(sp: Screenplay): Screenplay {
  const next = structuredClone(sp);
  const patch = <T extends Character>(c: T): T => {
    const spec = { kind: "pose" as const, label: "standing relaxed, front view", outfitId: null };
    const settings = compileReferenceRender(sp, c, spec, CTX).settings;
    const ref = {
      id: `anchor-${c.id}`, kind: "pose", label: spec.label, outfitId: null, take: 1, characterVersion: 1, status: "approved",
      asset: { url: placeholder(c.id), kind: "image", provenance: { source: "gpu-live", provider: "diffusers", model: null, createdAt: new Date(0).toISOString() } },
      settings, createdAt: new Date(0).toISOString(),
    } as unknown as ReferenceImage;
    return { ...c, references: [ref], anchorReferenceId: ref.id };
  };
  next.characters = next.characters.map(patch);
  if (next.bible) next.bible = { ...next.bible, characters: next.bible.characters.map(patch) };
  return next;
}

function item(id: string, kind: string, target: Record<string, unknown>, take: number, request: RenderRequest, notes?: string): Item {
  return { id, kind, target, take, request, ...(notes ? { notes } : {}) };
}

export function buildProductionPlan() {
  const sp = buildLastLighthouseScreenplay();
  const anchored = withPlaceholderAnchors(sp);
  const cast = sp.bible?.characters ?? sp.characters;
  const stages: Stage[] = [];

  // A — anchor candidates (single full-body front view: the best IP-Adapter Plus input) + model sheets.
  const a: Item[] = [];
  for (const c of cast) {
    for (let t = 1; t <= 4; t++) {
      const r = compileReferenceRender(sp, c, { kind: "pose", label: "standing relaxed, front view", outfitId: null }, { ...CTX, take: t });
      a.push(item(`anchor-${c.id}-t${t}`, "anchor-candidate", { characterId: c.id }, t, r.request, "Pick ONE per character as the IP-Adapter anchor."));
    }
    // GPU finding (2026-11-29): SDXL base does not keep one identity across a 3-view sheet;
    // the turnaround views are rendered separately in stage B, conditioned on the anchor.
  }
  stages.push({ id: "A", title: "Anchor candidates", needsAnchors: [], review: "Approve one anchor per character (produce.py anchor …): solo, full body, on-model, no text.", items: a });

  // B — expression + pose references conditioned on the approved anchor.
  const b: Item[] = [];
  const anchoredCast = anchored.bible?.characters ?? anchored.characters;
  for (const c of anchoredCast) {
    for (const e of ["determined", "joyful", "wary", "surprised"]) {
      const r = compileReferenceRender(anchored, c, { kind: "expression", label: e, outfitId: null }, CTX);
      b.push(item(`expr-${c.id}-${e}`, "expression", { characterId: c.id, label: e }, 1, r.request));
    }
    for (const p of ["three-quarter view", "back view", "walking forward", "kneeling, reaching out", "looking back over the shoulder"]) {
      const r = compileReferenceRender(anchored, c, { kind: "pose", label: p, outfitId: null }, CTX);
      b.push(item(`pose-${c.id}-${p.replace(/[^a-z]+/g, "-")}`, "pose", { characterId: c.id, label: p }, 1, r.request));
    }
  }
  stages.push({ id: "B", title: "Expression + pose references (anchor-conditioned)", needsAnchors: cast.map((c) => c.id), review: "Reject off-model faces/hair/outfit; note drift in review.csv.", items: b });

  // C — environment plates: each scene's setting with no characters.
  const c: Item[] = [];
  for (const scene of sp.scenes) {
    const base = scene.panels.find((p) => p.shot === "establishing" || p.shot === "wide") ?? scene.panels[0];
    const plate: Panel = { ...base, id: `${base.id}-env`, shot: "establishing", characterIds: [], dialogue: [], action: `${scene.location}: ${scene.summary}` };
    for (let t = 1; t <= 2; t++) {
      const r = compilePanelRender(sp, { ...scene, panels: [plate] }, plate, { ...CTX, take: t });
      // Environment plates are empty sets: drop the shot grammar's "tiny figures" and forbid people.
      const req = { ...r.request, prompt: r.request.prompt.replace(/,?\s*tiny figures/i, ""), negative: `${r.request.negative}, people, person, figure, crowd` };
      c.push(item(`env-${scene.id}-t${t}`, "environment", { sceneId: scene.id, location: scene.location }, t, req));
    }
  }
  stages.push({ id: "C", title: "Environment illustrations", needsAnchors: [], review: "Reject unwanted text, warped architecture, modern objects.", items: c });

  // C2 — environment plates written from the Production Bible (GPU finding 2026-11-29: plates built
  // from scene summaries drew modern rooms and never showed the lighthouse). Empty sets, both encoders.
  const style = findStyle(CTX.styleId);
  const negBase = compilePanelRender(sp, sp.scenes[0], sp.scenes[0].panels[0], CTX).request;
  const envs = [
    ...(sp.bible?.environments ?? []),
    { id: "env-lighthouse-exterior", name: "The Last Lighthouse, exterior", summary: "a tall black stone lighthouse on a sea cliff above a black-stone cove, shattered lamp room at the top, iron gallery rail, door hanging open, gulls wheeling", lighting: "storm light, slate sky with torn clouds and a pale break on the horizon", props: ["sea cliff", "gulls", "surf"] },
  ];
  const c2: Item[] = [];
  for (const env of envs) {
    for (let t = 1; t <= 2; t++) {
      const req: RenderRequest = {
        ...negBase,
        prompt: `establishing shot, wide angle, empty scene, no people, ${env.summary}, ${env.props.slice(0, 3).join(", ")}`,
        prompt2: `${env.name}, ${env.summary.split(",")[0]}, ${env.lighting}, ${style.medium}, ${style.paletteWords}, detailed environment, atmospheric perspective`,
        negative: `${negBase.negative}, people, person, figure, crowd, modern furniture, sofa, bed, modern interior`,
        width: SDXL_BUCKETS.wide[0], height: SDXL_BUCKETS.wide[1],
        seed: hashString(`${env.id}|plate|take${t}`) % 2_147_483_647,
        ipAdapterImageUrl: null, ipAdapterScale: 0,
      };
      c2.push(item(`plate-${env.id}-t${t}`, "environment", { environmentId: env.id, location: env.name, sceneId: env.id }, t, req));
    }
  }
  stages.push({ id: "C2", title: "Environment plates (from the Production Bible)", needsAnchors: [], review: "Empty sets; the lighthouse must read clearly; no modern objects.", items: c2 });

  // D — front cover: low-angle, both explorers, the lighthouse lit; top third kept clear for the masthead.
  const d: Item[] = [];
  const last = anchored.scenes[anchored.scenes.length - 1];
  const both = Array.from(new Set(anchored.scenes.flatMap((s) => s.panels.flatMap((p) => p.characterIds)))).slice(0, 2);
  const coverPanel: Panel = {
    ...last.panels[0], id: "cover-front", shot: "low-angle", characterIds: both, dialogue: [],
    action: "two explorers stand on wet rocks at the foot of a black lighthouse as its restored beam sweeps across a stormy sky, open empty sky in the upper third",
  };
  for (let t = 1; t <= 4; t++) {
    const r = compilePanelRender(anchored, { ...last, panels: [coverPanel] }, coverPanel, { ...CTX, take: t });
    const [w, h] = SDXL_BUCKETS.sheetPortrait; // 832×1216 ≈ the 0.65 trim ratio of the print cover
    d.push(item(`cover-t${t}`, "cover", { kind: "cover" }, t, { ...r.request, width: w, height: h }, "Masthead is set by the publisher; reject any image with lettering."));
  }
  stages.push({ id: "D", title: "Front cover", needsAnchors: both, review: "Pick one; the upper third must stay calm for the title.", items: d });

  // D2 — cover without IP-Adapter (GPU finding: the anchor pulled every cover into a single-figure
  // portrait). The explorers are small in frame, so identity comes from the text, not the adapter.
  const d2: Item[] = [];
  const lh = (sp.bible?.environments ?? []).find((e) => e.id === "env-cove-at-night");
  for (let t = 1; t <= 4; t++) {
    const base = d[0].request;
    d2.push(item(`cover2-t${t}`, "cover", { kind: "cover" }, t, {
      ...base,
      prompt: "low angle wide shot, a tall black stone lighthouse on a sea cliff with its great lamp blazing, a long golden beam across a stormy dusk sky, two small explorers on wet rocks at its foot, a wiry woman in a long olive oilskin coat with an auburn braid and a compact Black man raising a brass lantern, empty calm sky in the upper third",
      prompt2: `book cover illustration, black stone lighthouse with a blazing lamp and golden beam, two small explorers below, ${lh?.lighting ?? "amber dusk"}, ${style.medium}, ${style.paletteWords}, dramatic composition, empty sky at the top`,
      ipAdapterImageUrl: null, ipAdapterScale: 0,
      seed: hashString(`cover2|take${t}`) % 2_147_483_647,
    }, "Text-only conditioning; the publisher sets the masthead."));
  }
  stages.push({ id: "D2", title: "Front cover v2 (text-conditioned)", needsAnchors: [], review: "Lighthouse + two small explorers; calm upper third; no lettering.", items: d2 });

  // E — every story panel, N takes, anchor-conditioned (multi-character panels follow the compiler's strategy).
  const e: Item[] = [];
  for (const scene of anchored.scenes) {
    for (const p of scene.panels) {
      for (let t = 1; t <= PANEL_TAKES; t++) {
        const r = compilePanelRender(anchored, scene, p, { ...CTX, take: t });
        e.push(item(`panel-${p.id}-t${t}`, "panel", { kind: "panel", sceneId: scene.id, panelId: p.id }, t, r.request, r.warnings.join(" ") || undefined));
      }
    }
  }
  stages.push({ id: "E", title: `Story panels (${PANEL_TAKES} takes each)`, needsAnchors: cast.map((x) => x.id), review: "Accept one take per panel; flag continuity failures for regeneration.", items: e });

  // W — vertical-webtoon versions of each panel for the Reader's vertical mode (optional).
  const w: Item[] = [];
  for (const scene of anchored.scenes) {
    for (const p of scene.panels) {
      const r = compilePanelRender(anchored, scene, p, { ...CTX, aspect: "webtoon", take: 1 });
      w.push(item(`webtoon-${p.id}`, "webtoon-panel", { kind: "webtoon", sceneId: scene.id, panelId: p.id }, 1, r.request));
    }
  }
  stages.push({ id: "W", title: "Vertical webtoon panels (optional)", needsAnchors: cast.map((x) => x.id), review: "Accept for the vertical reader; same continuity bar as E.", items: w });

  // F — benchmark: baseline (text-only) vs reference-conditioned with identical settings.
  const singles = anchored.scenes.flatMap((s) => s.panels.map((p) => ({ s, p }))).filter(({ p }) => p.characterIds.length === 1);
  const pick = singles.slice(0, 3);
  const focus = pick[0]?.p.characterIds[0] ?? cast[0].id;
  const prompts = pick.map(({ s, p }) => {
    const r = compilePanelRender(anchored, s, p, CTX).request;
    return { id: p.id, prompt: r.prompt, prompt2: r.prompt2, negative2: r.negative2, characterId: p.characterIds[0], width: r.width, height: r.height, ipAdapterScale: r.ipAdapterScale };
  });
  const ref0 = compilePanelRender(anchored, pick[0].s, pick[0].p, CTX).request;
  const benchmark = {
    $comment: "Generated by apps/web/scripts/production-plan.export.ts from compiled flagship panels. anchorUrl is resolved after the anchor review.",
    anchorUrl: placeholder(focus),
    prompts: prompts.filter((x) => x.characterId === focus).length ? prompts.filter((x) => x.characterId === focus) : prompts,
    seeds: [101, 202, 303],
    ipAdapterScale: ref0.ipAdapterScale || 0.6,
    settings: { negative: ref0.negative, width: 1024, height: 1024, steps: ref0.steps, guidance: ref0.guidance, sampler: ref0.sampler },
  };

  // H — optional style examples: one establishing panel in each other preset (only if budget allows).
  const h: Item[] = [];
  const show = sp.scenes[0];
  const showPanel = show.panels[0];
  for (const st of ART_STYLES.filter((s) => s.id !== CTX.styleId)) {
    const r = compilePanelRender(sp, show, showPanel, { ...CTX, styleId: st.id });
    h.push(item(`style-${st.id}`, "style-example", { styleId: st.id, panelId: showPanel.id }, 1, r.request));
  }
  stages.push({ id: "H", title: "Style examples (optional, budget permitting)", needsAnchors: [], review: "Showcase only; never used as flagship art.", items: h });

  const all = stages.flatMap((s) => s.items);
  return {
    format: "cineink-production-plan@1",
    production: sp.title,
    compilerVersion: COMPILER_VERSION,
    styleId: CTX.styleId,
    createdAt: new Date().toISOString(),
    characters: cast.map((x) => ({ id: x.id, name: x.name, placeholder: placeholder(x.id) })),
    stages,
    benchmark,
    totals: { images: all.length + benchmark.prompts.length * benchmark.seeds.length * 2, conditioned: all.filter((i) => i.request.ipAdapterImageUrl).length },
  };
}

describe("flagship production plan", () => {
  it("compiles and writes the plan", () => {
    const plan = buildProductionPlan();
    const items = plan.stages.flatMap((s) => s.items);
    // Sanity: unique ids, SDXL-safe sizes, no lettering in prompts, anchors only via placeholders.
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const i of items) {
      expect(i.request.width % 64).toBe(0);
      expect(i.request.height % 64).toBe(0);
      expect(i.request.prompt).not.toMatch(/\b(title|caption|logo|lettering)\b/i);
      if (i.request.ipAdapterImageUrl) expect(i.request.ipAdapterImageUrl).toMatch(/^\{\{anchor:[\w-]+\}\}$/);
    }
    expect(plan.stages.find((s) => s.id === "A")!.items.every((i) => !i.request.ipAdapterImageUrl)).toBe(true);
    expect(plan.stages.find((s) => s.id === "E")!.items.some((i) => i.request.ipAdapterImageUrl)).toBe(true);
    if (process.env.WRITE_PLAN === "1") {
      mkdirSync(dirname(OUT), { recursive: true });
      writeFileSync(OUT, JSON.stringify(plan, null, 2) + "\n");
      console.log(`wrote ${OUT}: ${items.length} plan images + ${plan.totals.images - items.length} benchmark renders`);
      for (const s of plan.stages) console.log(`  ${s.id} ${s.title}: ${s.items.length}`);
    }
  });
});

export type ProductionScene = Scene;
