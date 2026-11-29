import { describe, expect, it } from "vitest";
import { ArtStyleSchema, type Character, type ReferenceImage, type Screenplay } from "../contracts";
import { buildLastLighthouseScreenplay } from "../demo/lastLighthouse";
import {
  SHOT_GRAMMAR,
  TOKEN_BUDGET,
  anchorFor,
  chooseStrategy,
  compilePanelRender,
  compileReferenceRender,
  estimateClipTokens,
  identityFor,
  panelSize,
} from "./compiler";
import { canApprove, initialGates, preflightGates } from "./qualityGates";
import { ART_STYLES, STYLE_ALIASES, findStyle, upgradeStyle } from "./styles";

const CTX = { aspect: "16:9" as const };

function ref(id: string, status: ReferenceImage["status"], styleId = "ink-lantern"): ReferenceImage {
  return {
    id,
    kind: "turnaround",
    label: "front",
    outfitId: null,
    take: 1,
    characterVersion: 1,
    status,
    asset: { url: `/assets/${id}.png`, kind: "image", provenance: { source: "mock", provider: "mock", createdAt: "x" } },
    settings: {
      model: "m",
      ipAdapter: null,
      ipAdapterScale: 0,
      seed: 1,
      steps: 28,
      guidance: 6.5,
      sampler: "dpmpp_2m_karras",
      width: 1344,
      height: 768,
      styleId,
      promptHash: "0",
      compilerVersion: "t",
      referenceId: null,
      characterVersion: 1,
    },
    createdAt: "x",
  };
}

/** Put a character change into both the live cast and the Bible (as a commit would). */
function withChar(sp: Screenplay, id: string, patch: Partial<Character>): Screenplay {
  return {
    ...sp,
    characters: sp.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    bible: sp.bible && { ...sp.bible, characters: sp.bible.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) },
  };
}

function findPanel(sp: Screenplay, pred: (n: number, shot: string) => boolean) {
  for (const s of sp.scenes) for (const p of s.panels) if (pred(p.characterIds.length, p.shot)) return { scene: s, panel: p };
  throw new Error("no matching panel");
}

describe("art direction presets", () => {
  it("defines six complete, valid presets", () => {
    expect(ART_STYLES.map((s) => s.id)).toEqual(["ink-lantern", "manga", "watercolor-storybook", "stylized-3d", "retro-comic", "noir"]);
    for (const s of ART_STYLES) {
      expect(ArtStyleSchema.safeParse(s).success).toBe(true);
      for (const f of ["medium", "linework", "texture", "lighting", "paletteWords", "background", "composition", "avoid"] as const) expect(s[f].length, `${s.id}.${f}`).toBeGreaterThan(8);
      expect(s.palette.length).toBeGreaterThanOrEqual(4);
      expect(s.validated).toBe(false); // honest until real GPU output is reviewed
    }
  });

  it("never references named artists or studios", () => {
    const text = ART_STYLES.map((s) => JSON.stringify(s)).join(" ").toLowerCase();
    for (const banned of ["miyazaki", "ghibli", "pixar", "disney", "marvel", "dc comics", "mignola", "toriyama", "moebius", "frank miller", "sin city", "by artist", "in the style of"]) expect(text).not.toContain(banned);
  });

  it("stylized 3D does not exclude 3d renders, while others do", () => {
    expect(findStyle("stylized-3d").avoid).not.toMatch(/3d render/);
    expect(findStyle("ink-lantern").avoid).toMatch(/3d render/);
  });

  it("maps legacy ids and upgrades old stored styles", () => {
    for (const [old, now] of Object.entries(STYLE_ALIASES)) expect(findStyle(old).id).toBe(now);
    const legacy = { id: "neon-noir", name: "Neon Noir", positive: "x", negative: "y" } as never;
    expect(upgradeStyle(ArtStyleSchema.parse(legacy)).id).toBe("noir");
    expect(findStyle("does-not-exist").id).toBe("ink-lantern");
  });
});

describe("generation compiler", () => {
  const sp = buildLastLighthouseScreenplay();

  it("keeps both encoders within the 77-token CLIP window for every panel and preset", () => {
    for (const style of ART_STYLES)
      for (const scene of sp.scenes)
        for (const panel of scene.panels) {
          const c = compilePanelRender(sp, scene, panel, { ...CTX, styleId: style.id });
          expect(estimateClipTokens(c.request.prompt), `${style.id} ${panel.id} prompt`).toBeLessThanOrEqual(TOKEN_BUDGET);
          expect(estimateClipTokens(c.request.prompt2 ?? ""), `${style.id} ${panel.id} prompt2`).toBeLessThanOrEqual(TOKEN_BUDGET);
          expect(c.tokens.negative).toBeLessThanOrEqual(TOKEN_BUDGET);
          expect(c.tokens.negative2).toBeLessThanOrEqual(TOKEN_BUDGET);
        }
  });

  it("never asks for lettering and always excludes it", () => {
    for (const scene of sp.scenes)
      for (const panel of scene.panels) {
        const c = compilePanelRender(sp, scene, panel, CTX);
        const neg = `${c.request.negative}, ${c.request.negative2}`;
        for (const t of ["text", "speech bubble", "caption", "watermark", "signature", "logo"]) expect(neg).toContain(t);
        expect(c.request.prompt).not.toMatch(/"|“|”/); // dialogue never leaks into the image prompt
      }
  });

  it("omits character names from the prompt (the model does not know them)", () => {
    for (const scene of sp.scenes)
      for (const panel of scene.panels) {
        const c = compilePanelRender(sp, scene, panel, CTX);
        expect(c.request.prompt).not.toMatch(/\bNell\b|\bPerch\b/);
      }
  });

  it("uses SDXL ~1MP buckets by project aspect and shot distance", () => {
    expect(panelSize("16:9", "close")).toEqual([1344, 768]);
    expect(panelSize("9:16", "wide")).toEqual([768, 1344]);
    expect(panelSize("page", "establishing")).toEqual([1344, 768]);
    expect(panelSize("page", "close")).toEqual([896, 1152]);
    for (const aspect of ["page", "webtoon", "16:9", "9:16", "1:1"] as const)
      for (const shot of Object.keys(SHOT_GRAMMAR) as (keyof typeof SHOT_GRAMMAR)[]) {
        const [w, h] = panelSize(aspect, shot);
        expect(w % 64 + (h % 64)).toBe(0);
        expect(w * h).toBeGreaterThan(900_000);
      }
  });

  it("is deterministic per take, and takes change the seed only", () => {
    const { scene, panel } = findPanel(sp, (n) => n >= 1);
    const a = compilePanelRender(sp, scene, panel, { ...CTX, take: 1 });
    const b = compilePanelRender(sp, scene, panel, { ...CTX, take: 1 });
    const c2 = compilePanelRender(sp, scene, panel, { ...CTX, take: 2 });
    expect(a.request).toEqual(b.request);
    expect(a.settings.promptHash).toBe(b.settings.promptHash);
    expect(c2.request.seed).not.toBe(a.request.seed);
    expect(c2.request.prompt).toBe(a.request.prompt);
  });

  it("warns that an unanchored character relies on text only (seeds are not consistency)", () => {
    const { scene, panel } = findPanel(sp, (n) => n === 1);
    const c = compilePanelRender(sp, scene, panel, CTX);
    expect(c.request.ipAdapterImageUrl).toBeNull();
    expect(c.request.ipAdapterScale).toBe(0);
    expect(c.warnings.join(" ")).toMatch(/Seeds by themselves do not keep a character consistent/);
  });

  it("conditions on the APPROVED anchor reference with a shot-aware scale", () => {
    const { scene, panel } = findPanel(sp, (n, shot) => n === 1 && SHOT_GRAMMAR[shot as keyof typeof SHOT_GRAMMAR].distance !== "far");
    const id = panel.characterIds[0];
    const anchored = withChar(sp, id, { references: [ref("r1", "approved")], anchorReferenceId: "r1" });
    const c = compilePanelRender(anchored, scene, panel, CTX);
    expect(c.request.ipAdapterImageUrl).toBe("/assets/r1.png");
    expect(c.request.ipAdapterScale).toBe(SHOT_GRAMMAR[panel.shot].ipScale);
    expect(c.settings.referenceId).toBe("r1");

    const pendingOnly = withChar(sp, id, { references: [ref("r2", "pending")], anchorReferenceId: "r2" });
    expect(compilePanelRender(pendingOnly, scene, panel, CTX).request.ipAdapterImageUrl).toBeNull();

    const override = compilePanelRender(anchored, scene, panel, { ...CTX, inference: { ipAdapterScaleOverride: 0.42 } });
    expect(override.request.ipAdapterScale).toBe(0.42);
  });

  it("warns when the anchor was rendered in a different preset (IP-Adapter Plus transfers style)", () => {
    const { scene, panel } = findPanel(sp, (n) => n === 1);
    const anchored = withChar(sp, panel.characterIds[0], { references: [ref("r1", "approved", "noir")], anchorReferenceId: "r1" });
    const c = compilePanelRender(anchored, scene, panel, CTX);
    expect(c.warnings.join(" ")).toMatch(/Noir Illustration/);
  });

  it("applies approved per-scene outfit overrides and ignores unapproved ones", () => {
    const { scene, panel } = findPanel(sp, (n, shot) => n === 1 && SHOT_GRAMMAR[shot as keyof typeof SHOT_GRAMMAR].distance === "mid");
    const id = panel.characterIds[0];
    const outfits = [
      { id: "storm", name: "Storm gear", description: "yellow sou'wester and rain cape", approved: true },
      { id: "draft", name: "Draft", description: "purple ballgown", approved: false },
    ];
    const base = withChar(sp, id, { outfits });
    const withScene = (outfitId: string) => ({ ...base, scenes: base.scenes.map((s) => (s.id === scene.id ? { ...s, outfits: { [id]: outfitId } } : s)) });
    const sc = (x: Screenplay) => x.scenes.find((s) => s.id === scene.id)!;
    const ok = compilePanelRender(withScene("storm"), sc(withScene("storm")), panel, CTX);
    expect(ok.request.prompt).toMatch(/sou'wester/);
    const bad = compilePanelRender(withScene("draft"), sc(withScene("draft")), panel, CTX);
    expect(bad.request.prompt).not.toMatch(/ballgown/);
    expect(bad.warnings.join(" ")).toMatch(/not approved/);
  });

  it("identity text is shot-aware: faces up close, silhouettes far away", () => {
    const nell = sp.bible!.characters.find((c) => c.id === "char-nell")!;
    const near = identityFor(nell, "near", nell.dna.outfit, "calm");
    const far = identityFor(nell, "far", nell.dna.outfit);
    expect(near).toMatch(/angular face/);
    expect(near).toMatch(/storm grey eyes/);
    expect(far).not.toMatch(/storm grey eyes/);
    expect(far).toMatch(/long oilskin coat/);
  });
});

describe("multi-character strategy", () => {
  const sp = buildLastLighthouseScreenplay();
  const [nell, perch] = sp.bible!.characters;
  const base = sp.scenes[0].panels[0];

  it("single character → single; none → environment", () => {
    expect(chooseStrategy({ ...base, characterIds: [] }, []).strategy).toBe("environment");
    expect(chooseStrategy({ ...base, characterIds: [nell.id] }, [nell]).strategy).toBe("single");
  });

  it("two characters in a medium shot → render the speaker alone and suggest a split", () => {
    const panel = { ...base, shot: "medium" as const, characterIds: [nell.id, perch.id], dialogue: [{ characterId: perch.id, text: "Here.", kind: "speech" as const }] };
    const d = chooseStrategy(panel, [nell, perch]);
    expect(d.strategy).toBe("single-focus");
    expect(d.focus?.id).toBe(perch.id); // the speaker gets the identity
    expect(d.suggestSplit).toBe(true);
  });

  it("over-the-shoulder keeps the second figure as a soft foreground shoulder, no split", () => {
    const d = chooseStrategy({ ...base, shot: "over-shoulder", characterIds: [nell.id, perch.id] }, [nell, perch]);
    expect(d.strategy).toBe("single-focus");
    expect(d.suggestSplit).toBe(false);
  });

  it("two characters in an establishing shot → distant group with reduced IP-Adapter", () => {
    const panel = { ...base, shot: "establishing" as const, characterIds: [nell.id, perch.id] };
    expect(chooseStrategy(panel, [nell, perch]).strategy).toBe("distant-group");
    const anchored = withChar(sp, nell.id, { references: [ref("r1", "approved")], anchorReferenceId: "r1" });
    const c = compilePanelRender(anchored, anchored.scenes[0], panel, CTX);
    expect(c.request.ipAdapterScale).toBe(0.35);
    expect(c.request.prompt).toMatch(/two small figures/);
  });

  it("single-focus panels add 'second person' to the negative to avoid duplicates", () => {
    const panel = { ...base, shot: "medium" as const, characterIds: [nell.id, perch.id] };
    const c = compilePanelRender(sp, sp.scenes[0], panel, CTX);
    expect(c.request.negative).toMatch(/second person/);
  });
});

describe("reference compiler", () => {
  const sp = buildLastLighthouseScreenplay();
  const nell = sp.characters.find((c) => c.id === "char-nell")!;

  it("turnarounds allow multiple views and never condition on an older anchor", () => {
    const withAnchor = { ...nell, references: [ref("r1", "approved")], anchorReferenceId: "r1" };
    const c = compileReferenceRender(sp, withAnchor, { kind: "turnaround", label: "front", outfitId: null }, CTX);
    expect(c.request.prompt).toMatch(/three-quarter view/);
    expect(c.request.negative).not.toMatch(/multiple views/);
    expect(c.request.ipAdapterScale).toBe(0);
    expect([c.request.width, c.request.height]).toEqual([1344, 768]);
  });

  it("expression and pose sheets condition on the anchor; outfit sheets use a lower scale", () => {
    const withAnchor = { ...nell, references: [ref("r1", "approved")], anchorReferenceId: "r1" };
    const e = compileReferenceRender(sp, withAnchor, { kind: "expression", label: "wary", outfitId: null }, CTX);
    expect(e.request.prompt).toMatch(/wary expression/);
    expect(e.request.ipAdapterScale).toBe(0.6);
    expect(e.request.negative).toMatch(/multiple views/);
    const o = compileReferenceRender(sp, { ...withAnchor, outfits: [{ id: "o", name: "Storm", description: "yellow rain cape", approved: false }] }, { kind: "outfit", label: "Storm", outfitId: "o" }, CTX);
    expect(o.request.prompt).toMatch(/yellow rain cape/);
    expect(o.request.ipAdapterScale).toBeLessThan(e.request.ipAdapterScale);
  });

  it("warns when an expression sheet has no anchor", () => {
    const c = compileReferenceRender(sp, nell, { kind: "expression", label: "joyful", outfitId: null }, CTX);
    expect(c.warnings.join(" ")).toMatch(/approve a turnaround first/);
  });

  it("anchorFor prefers an approved reference, falls back to the legacy anchor", () => {
    expect(anchorFor({ ...nell, references: [ref("r1", "approved")], anchorReferenceId: "r1" })?.url).toBe("/assets/r1.png");
    expect(anchorFor({ ...nell, anchor: ref("x", "approved").asset })?.url).toBe("/assets/x.png");
    expect(anchorFor(nell)).toBeNull();
  });
});

describe("quality gates", () => {
  const sp = buildLastLighthouseScreenplay();
  const { scene, panel } = findPanel(sp, (n) => n === 1);

  it("preflight passes no-text and composition, warns on unanchored identity", () => {
    const g = new Map(preflightGates(compilePanelRender(sp, scene, panel, CTX)).map((x) => [x.id, x]));
    expect(g.get("no-text")?.status).toBe("pass");
    // Prompt 7: on tight close-ups the style-level composition words may be trimmed so subject and
    // setting fit both SDXL encoders (live GPU finding); shot framing is always kept, so never "fail".
    expect(["pass", "warn"]).toContain(g.get("composition")?.status);
    expect(g.get("character-consistency")?.status).toBe("warn");
  });

  it("flags text-inducing words in the prompt", () => {
    const p = { ...panel, action: "she reads a weathered sign nailed to the door of the lighthouse tower" };
    const g = preflightGates(compilePanelRender(sp, scene, p, CTX)).find((x) => x.id === "no-text");
    expect(g?.status).toBe("warn");
  });

  it("cannot approve while reviewer gates are unchecked or any gate fails", () => {
    const gates = initialGates(compilePanelRender(sp, scene, panel, CTX));
    expect(gates).toHaveLength(10);
    expect(canApprove(gates).ok).toBe(false);
    const reviewed = gates.map((x) => (x.status === "unchecked" ? { ...x, status: "pass" as const, by: "reviewer" as const } : x));
    expect(canApprove(reviewed).ok).toBe(true);
    expect(canApprove(reviewed.map((x, i) => (i === 0 ? { ...x, status: "fail" as const } : x))).ok).toBe(false);
  });
});
