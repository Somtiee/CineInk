import { describe, expect, it } from "vitest";
import { PublicationSchema, type Publication } from "../contracts";
import { buildLastLighthouseScreenplay } from "../demo/lastLighthouse";
import { FALLBACK_FAMILIES, pageToSVG } from "./backends";
import { FORMATS, TEMPLATES, chooseTemplate, chunkPanels, pageSize, paginate, slotsOf, templateRects } from "./layout";
import { approxMeasure, balloonPath, cloudPath, fitText, tailPath, wrapText } from "./lettering";
import { coverDest, renderPublication } from "./render";

const sp = buildLastLighthouseScreenplay();
const pub = (p: Partial<Publication> = {}) => PublicationSchema.parse(p);

describe("templates", () => {
  it("tile the content box exactly, with exact gutters and no overlaps", () => {
    const box = { x: 100, y: 120, w: 1800, h: 2800 };
    for (const t of TEMPLATES) {
      const g = 38;
      const r = templateRects(t, box, g);
      expect(r).toHaveLength(slotsOf(t));
      for (const a of r) {
        expect(a.x).toBeGreaterThanOrEqual(box.x - 0.01);
        expect(a.y).toBeGreaterThanOrEqual(box.y - 0.01);
        expect(a.x + a.w).toBeLessThanOrEqual(box.x + box.w + 0.01);
        expect(a.y + a.h).toBeLessThanOrEqual(box.y + box.h + 0.01);
      }
      for (let i = 0; i < r.length; i++)
        for (let j = i + 1; j < r.length; j++) {
          const [a, b] = [r[i], r[j]];
          const overlap = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
          expect(overlap, `${t.id} ${i}/${j}`).toBe(false);
        }
      // Last row reaches the bottom of the box: no wasted space.
      expect(Math.max(...r.map((a) => a.y + a.h))).toBeCloseTo(box.y + box.h, 1);
    }
  });

  it("chooses templates by panel count and shot", () => {
    const p = sp.scenes.flatMap((s) => s.panels);
    expect(chooseTemplate([p[0]])).toBe("splash");
    expect(slotsOf(TEMPLATES.find((t) => t.id === chooseTemplate(p.slice(0, 5)))!)).toBe(5);
    expect(chooseTemplate(p.slice(0, 6))).toBe("classic-6");
  });

  it("chunks long scenes into ≤6 panels without a lonely last panel", () => {
    const p = Array.from({ length: 7 }, () => sp.scenes[0].panels[0]);
    const c = chunkPanels(p);
    expect(c.every((x) => x.length <= 6)).toBe(true);
    expect(Math.min(...c.map((x) => x.length))).toBeGreaterThanOrEqual(2);
  });
});

describe("pagination", () => {
  it("print: covers, credits, opening splash, scenes start on new pages, folios in order", () => {
    const { pages } = paginate(sp, pub());
    expect(pages[0].kind).toBe("cover-front");
    expect(pages[1].kind).toBe("credits");
    expect(pages.at(-1)!.kind).toBe("back-cover");
    expect(pages[2].templateId).toBe("splash");
    const numbers = pages.map((p) => p.number).filter((n): n is number => n != null);
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    // Every panel appears exactly once.
    const ids = pages.flatMap((p) => p.panels.map((x) => x.id));
    expect(new Set(ids).size).toBe(sp.scenes.reduce((n, s) => n + s.panels.length, 0));
    expect(ids.length).toBe(new Set(ids).size);
    // Each scene's first page carries its chapter heading.
    for (const s of sp.scenes) expect(pages.find((p) => p.scene?.id === s.id)!.chapter?.title).toBe(s.title);
  });

  it("notes when print page count isn't a multiple of 4", () => {
    const { pages, notes } = paginate(sp, pub());
    if (pages.length % 4) expect(notes.join(" ")).toMatch(/multiples of 4/);
  });

  it("honours a template override only when the slot count matches", () => {
    const first = paginate(sp, pub()).pages.find((p) => p.kind === "story" && p.panels.length === 4)!;
    const ok = paginate(sp, pub({ pageTemplates: { [first.key]: "tiers-2x2" } })).pages.find((p) => p.key === first.key)!;
    expect(ok.templateId).toBe("tiers-2x2");
    const bad = paginate(sp, pub({ pageTemplates: { [first.key]: "splash" } }));
    expect(bad.pages.find((p) => p.key === first.key)!.templateId).not.toBe("splash");
    expect(bad.notes.join(" ")).toMatch(/different number of panels/);
  });

  it("webtoon: no folios, one strip per scene, title and end strips", () => {
    const { pages } = paginate(sp, pub({ format: "webtoon" }));
    expect(pages.filter((p) => p.kind === "story")).toHaveLength(sp.scenes.length);
    expect(pages.every((p) => p.number == null)).toBe(true);
    expect(pages.some((p) => p.kind === "credits")).toBe(false);
  });

  it("print pages include 3.2 mm bleed at 300 dpi", () => {
    const { w, h, bleed } = pageSize(pub());
    expect(bleed).toBe(Math.round(3.2 * FORMATS["print-comic"].pxPerMm));
    expect(w).toBe(Math.round(168.3 * (300 / 25.4) + 2 * 3.2 * (300 / 25.4)));
    expect(h).toBeGreaterThan(w);
  });
});

describe("lettering", () => {
  const font = { role: "letter" as const, size: 40, weight: 700 };

  it("wraps within the width and hard-breaks very long words", () => {
    const lines = wrapText("THE SEA KNOWS BETTER THAN CARTOGRAPHERS", 320, font, approxMeasure);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(approxMeasure(l, font)).toBeLessThanOrEqual(320);
    const hard = wrapText("SUPERCALIFRAGILISTICEXPIALIDOCIOUS", 200, font, approxMeasure);
    expect(hard.length).toBeGreaterThan(1);
    expect(hard[0].endsWith("-")).toBe(true);
  });

  it("shrinks to fit, and reports overflow instead of clipping", () => {
    const small = fitText("A SHORT LINE.", 600, 200, font, 28, approxMeasure);
    expect(small.overflow).toBe(false);
    expect(small.font.size).toBe(40);
    const tight = fitText("A RATHER LONGER SENTENCE THAT NEEDS SEVERAL LINES TO FIT", 400, 150, font, 24, approxMeasure);
    expect(tight.font.size).toBeLessThan(40);
    const huge = fitText("WORDS ".repeat(80), 200, 60, font, 30, approxMeasure);
    expect(huge.overflow).toBe(true);
  });

  it("emits valid, finite shape paths", () => {
    for (const d of [balloonPath(10, 10, 300, 90), tailPath({ x: 10, y: 10, w: 300, h: 90 }, 200, 260), cloudPath(10, 10, 300, 120)]) {
      expect(d.startsWith("M")).toBe(true);
      expect(d).not.toMatch(/NaN|Infinity|undefined/);
    }
  });
});

describe("rendered publication", () => {
  for (const format of ["print-comic", "web-page", "webtoon"] as const) {
    it(`${format}: renders every page to valid SVG with lettering and no NaN`, () => {
      const out = renderPublication(sp, pub({ format }), { measure: approxMeasure });
      expect(out.pages.length).toBeGreaterThan(3);
      for (const p of out.pages) {
        const svg = pageToSVG(p, FALLBACK_FAMILIES);
        expect(svg.startsWith("<svg")).toBe(true);
        expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      }
      const story = out.pages.filter((p) => p.kind === "story");
      // All dialogue appears as live text, never baked into the art.
      const allText = story.flatMap((p) => p.items.filter((i) => i.t === "text").map((i) => (i as { text: string }).text)).join(" ");
      expect(allText).toMatch(/EVERY CITY NEEDS|NOTHING IS EVER/);
    });
  }

  it("balloons stay inside their panel frames", () => {
    const out = renderPublication(sp, pub(), { measure: approxMeasure });
    for (const p of out.pages)
      for (const b of p.balloons) {
        const frame = p.panels.find((x) => x.panelId === b.panelId)!.rect;
        expect(b.box.x).toBeGreaterThanOrEqual(frame.x - 0.5);
        expect(b.box.y).toBeGreaterThanOrEqual(frame.y - 0.5);
        expect(b.box.x + b.box.w).toBeLessThanOrEqual(frame.x + frame.w + 0.5);
      }
  });

  it("the flagship letters without overflow errors in print", () => {
    const out = renderPublication(sp, pub(), { measure: approxMeasure });
    expect(out.issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("credits page lists contents with page numbers and an honest art provenance line", () => {
    const out = renderPublication(sp, pub(), { measure: approxMeasure });
    const credits = out.pages.find((p) => p.kind === "credits")!;
    const text = credits.items.filter((i) => i.t === "text").map((i) => (i as { text: string }).text).join(" | ");
    expect(text).toMatch(/CONTENTS/);
    expect(text).toMatch(/procedural draft frames \(not AI\)/);
  });

  it("cover-fit framing keeps the frame filled at any focal point", () => {
    for (const fx of [0, 0.5, 1])
      for (const zoom of [1, 2]) {
        const d = coverDest({ x: 0, y: 0, w: 400, h: 600 }, 1600, 900, { x: fx, y: 0.5, zoom });
        expect(d.x).toBeLessThanOrEqual(0.001);
        expect(d.y).toBeLessThanOrEqual(0.001);
        expect(d.x + d.w).toBeGreaterThanOrEqual(399.999);
        expect(d.y + d.h).toBeGreaterThanOrEqual(599.999);
      }
  });
});
