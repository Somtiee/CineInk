import { describe, expect, it } from "vitest";
import type { Character, ReferenceImage } from "./contracts";
import {
  addOutfit,
  addReference,
  commitVersion,
  publishToBible,
  removeReference,
  restoreVersion,
  setActiveOutfit,
  setAnchor,
  setLocked,
  setOutfitApproved,
  setReferenceStatus,
  unpublishedChanges,
  updateDNA,
} from "./characterOps";
import { buildLastLighthouseScreenplay } from "./demo/lastLighthouse";
import { compilePanelRender } from "./engines/compiler";

const sp0 = buildLastLighthouseScreenplay();
const nell: Character = sp0.characters.find((c) => c.id === "char-nell")!;

const ref = (id: string): ReferenceImage => ({
  id,
  kind: "turnaround",
  label: "front",
  outfitId: null,
  take: 1,
  characterVersion: 1,
  status: "pending",
  asset: { url: `/assets/${id}.png`, kind: "image", provenance: { source: "mock", provider: "mock", createdAt: "x" } },
  settings: { model: "m", ipAdapter: null, ipAdapterScale: 0, seed: 1, steps: 28, guidance: 6.5, sampler: "dpmpp_2m_karras", width: 1344, height: 768, styleId: "ink-lantern", promptHash: "0", compilerVersion: "t", referenceId: null, characterVersion: 1 },
  createdAt: "x",
});

describe("Character DNA versions & locking", () => {
  it("commits numbered snapshots that are independent of later edits", () => {
    let c = commitVersion(nell, "first look", "t1");
    expect(c.version).toBe(1);
    c = updateDNA(c, { hair: "short silver crop" });
    expect(c.versions[0].dna.hair).not.toBe("short silver crop");
    c = commitVersion(c, "", "t2");
    expect(c.versions.map((v) => v.version)).toEqual([1, 2]);
    expect(c.versions[1].note).toBe("Version 2");
  });

  it("locking requires a committed version and blocks appearance edits", () => {
    expect(() => setLocked(nell, true)).toThrow(/Commit a version/);
    const locked = setLocked(commitVersion(nell, "", "t"), true);
    expect(() => updateDNA(locked, { hair: "x" })).toThrow(/locked/);
    expect(() => restoreVersion(locked, 1)).toThrow(/locked/);
    // Unlocking is explicit and re-enables edits.
    expect(updateDNA(setLocked(locked, false), { hair: "x" }).dna.hair).toBe("x");
  });

  it("restores an older version into the draft", () => {
    let c = commitVersion(nell, "", "t1");
    c = commitVersion(updateDNA(c, { eyes: "green" }), "", "t2");
    const r = restoreVersion(c, 1);
    expect(r.dna.eyes).toBe(nell.dna.eyes);
  });
});

describe("references & anchor", () => {
  it("only approved references can become the anchor; rejecting the anchor clears it", () => {
    let c = addReference(nell, ref("r1"));
    expect(() => setAnchor(c, "r1")).toThrow(/Approve/);
    c = setAnchor(setReferenceStatus(c, "r1", "approved"), "r1");
    expect(c.anchorReferenceId).toBe("r1");
    c = setReferenceStatus(c, "r1", "rejected");
    expect(c.anchorReferenceId).toBeNull();
  });

  it("protects the anchor and version history from deletion", () => {
    let c = setAnchor(setReferenceStatus(addReference(nell, ref("r1")), "r1", "approved"), "r1");
    expect(() => removeReference(c, "r1")).toThrow(/anchor/);
    c = addReference(c, ref("r2"));
    c = setAnchor(setReferenceStatus(commitVersion(c, "", "t"), "r2", "approved"), "r2");
    expect(() => removeReference(c, "r1")).toThrow(/committed version/);
  });

  it("a locked character's anchor cannot be swapped or rejected", () => {
    const c = setLocked(commitVersion(setAnchor(setReferenceStatus(addReference(nell, ref("r1")), "r1", "approved"), "r1"), "", "t"), true);
    expect(() => setReferenceStatus(c, "r1", "rejected")).toThrow(/Unlock/);
    expect(() => setAnchor(c, "r1")).toThrow(/locked/);
  });
});

describe("outfits", () => {
  it("must be approved before becoming active; active outfit cannot be un-approved", () => {
    let c = addOutfit(nell, "Storm gear", "yellow rain cape");
    const id = c.outfits[0].id;
    expect(() => setActiveOutfit(c, id)).toThrow(/Approve/);
    c = setActiveOutfit(setOutfitApproved(c, id, true), id);
    expect(c.activeOutfitId).toBe(id);
    expect(() => setOutfitApproved(c, id, false)).toThrow(/active/);
    expect(addOutfit(c, "Storm gear", "again").outfits[1].id).not.toBe(id);
  });

  it("outfit variants can still be added while appearance is locked", () => {
    const locked = setLocked(commitVersion(nell, "", "t"), true);
    expect(addOutfit(locked, "Night watch", "dark wool cloak").outfits).toHaveLength(1);
  });
});

describe("publishing to the Production Bible", () => {
  it("draft edits do not reach renders until published", () => {
    const sp = structuredClone(sp0);
    const panelHit = sp.scenes.flatMap((s) => s.panels.map((p) => ({ s, p }))).find(({ p }) => p.characterIds.length === 1 && p.characterIds[0] === "char-nell" && p.shot !== "establishing")!;
    const draft = updateDNA(sp.characters.find((c) => c.id === "char-nell")!, { hair: "SENTINEL-HAIR" });
    const drafted = { ...sp, characters: sp.characters.map((c) => (c.id === draft.id ? draft : c)) };
    expect(unpublishedChanges(draft, drafted.bible!.characters.find((c) => c.id === draft.id))).toContain("hair");
    expect(compilePanelRender(drafted, panelHit.s, panelHit.p, { aspect: "16:9" }).request.prompt).not.toMatch(/SENTINEL-HAIR/);

    const committed = commitVersion(draft, "new hair", "t");
    const published = publishToBible({ ...drafted, characters: drafted.characters.map((c) => (c.id === draft.id ? committed : c)) }, committed);
    expect(unpublishedChanges(committed, published.bible!.characters.find((c) => c.id === draft.id))).toEqual([]);
    expect(compilePanelRender(published, panelHit.s, panelHit.p, { aspect: "16:9" }).request.prompt).toMatch(/SENTINEL-HAIR/);
  });

  it("published Bible entries are snapshots, not aliases of the draft", () => {
    const c = commitVersion(nell, "", "t");
    const pub = publishToBible(sp0, c);
    c.dna.hair = "mutated after publish";
    expect(pub.bible!.characters.find((x) => x.id === c.id)!.dna.hair).not.toBe("mutated after publish");
  });
});
