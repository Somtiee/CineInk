// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { useRenderQueue } from "./renderQueue";
import { useStudio } from "./store";
import { buildLastLighthouseScreenplay, LAST_LIGHTHOUSE_STORY } from "./demo/lastLighthouse";
import { createFromScreenplay } from "./db";
import { RenderJobSchema } from "./contracts";

async function settle() {
  for (let i = 0; i < 50 && (useRenderQueue.getState().running || useRenderQueue.getState().jobs.some((j) => j.status === "queued")); i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

beforeEach(() => {
  const sp = buildLastLighthouseScreenplay();
  useStudio.getState().loadRecord(createFromScreenplay(LAST_LIGHTHOUSE_STORY, sp, { kind: "motion", aspect: "16:9" }));
  useStudio.setState({ mode: "demo" });
  useRenderQueue.setState({ jobs: [], running: false, lastError: null });
});

describe("render queue (demo provider = labelled fixtures)", () => {
  it("runs a panel job to needs-review with a procedural result and valid job record", async () => {
    const sp = useStudio.getState().screenplay;
    const scene = sp.scenes[0];
    const r = useRenderQueue.getState().enqueuePanel(scene.id, scene.panels[0].id);
    expect(typeof r).not.toBe("string");
    await settle();
    const job = useRenderQueue.getState().jobs[0];
    expect(job.status).toBe("needs-review");
    expect(job.result?.provenance.source).toBe("procedural"); // never claims to be AI
    expect(job.gates).toHaveLength(10);
    // zod objects ignore the session-only fields (context, compiled, label…).
    expect(RenderJobSchema.safeParse(job).success).toBe(true);
  });

  it("panel approval requires the reviewer checklist, then sets the panel art", async () => {
    const sp = useStudio.getState().screenplay;
    const scene = sp.scenes[1];
    const panel = scene.panels[0];
    useRenderQueue.getState().enqueuePanel(scene.id, panel.id);
    await settle();
    const id = useRenderQueue.getState().jobs[0].id;
    expect(useRenderQueue.getState().approve(id)).toMatch(/reviewer decision/);
    useRenderQueue.getState().passUnchecked(id);
    expect(useRenderQueue.getState().approve(id)).toBeNull();
    const after = useStudio.getState().screenplay.scenes[1].panels.find((p) => p.id === panel.id)!;
    expect(after.art?.provenance.source).toBe("procedural");
    expect(useRenderQueue.getState().jobs[0].status).toBe("approved");
  });

  it("a failing gate blocks approval", async () => {
    const scene = useStudio.getState().screenplay.scenes[0];
    useRenderQueue.getState().enqueuePanel(scene.id, scene.panels[0].id);
    await settle();
    const id = useRenderQueue.getState().jobs[0].id;
    useRenderQueue.getState().passUnchecked(id);
    useRenderQueue.getState().setGate(id, "anatomy", "fail");
    expect(useRenderQueue.getState().approve(id)).toMatch(/anatomy/);
  });

  it("regenerate queues a new take with a different seed", async () => {
    const scene = useStudio.getState().screenplay.scenes[0];
    useRenderQueue.getState().enqueuePanel(scene.id, scene.panels[0].id);
    await settle();
    const first = useRenderQueue.getState().jobs[0];
    useRenderQueue.getState().regenerate(first.id);
    await settle();
    const second = useRenderQueue.getState().jobs[1];
    expect(second.take).toBe(first.take + 1);
    expect(second.request.seed).not.toBe(first.request.seed);
  });

  it("reference jobs add a pending reference to the draft character with reproducibility settings", async () => {
    useRenderQueue.getState().enqueueReference("char-nell", { kind: "turnaround", label: "front / three-quarter / back", outfitId: null });
    await settle();
    const job = useRenderQueue.getState().jobs[0];
    expect(job.status).toBe("needs-review");
    const nell = useStudio.getState().screenplay.characters.find((c) => c.id === "char-nell")!;
    expect(nell.references).toHaveLength(1);
    const ref = nell.references[0];
    expect(ref.status).toBe("pending");
    expect(ref.asset.provenance.provider).toBe("cineink-fixture");
    expect(ref.settings.seed).toBe(job.request.seed);
    expect(ref.settings.promptHash).toBe(job.settings.promptHash);
    // Approving from Character Studio keeps the job in sync.
    expect(useRenderQueue.getState().reviewReference("char-nell", ref.id, "approved")).toBeNull();
    expect(useRenderQueue.getState().jobs[0].status).toBe("approved");
  });

  it("queues only approved scenes, with takesPerPanel takes each", async () => {
    const st = useStudio.getState();
    st.setSceneApproval(st.screenplay.scenes[0].id, false);
    st.setInference({ takesPerPanel: 2 });
    const r = useRenderQueue.getState().enqueueApprovedScenes();
    const sp = useStudio.getState().screenplay;
    const expected = sp.scenes.filter((s) => s.approved).reduce((n, s) => n + s.panels.length, 0) * 2;
    expect(r.skippedScenes).toBe(1);
    expect(r.queued).toBe(expected);
    await settle();
  });

  it("cancel and retry", () => {
    useRenderQueue.setState({ running: true }); // hold the runner so the job stays queued
    const scene = useStudio.getState().screenplay.scenes[0];
    const job = useRenderQueue.getState().enqueuePanel(scene.id, scene.panels[0].id);
    if (typeof job === "string") throw new Error(job);
    useRenderQueue.getState().cancel(job.id);
    expect(useRenderQueue.getState().jobs[0].status).toBe("cancelled");
    useRenderQueue.setState({ running: false });
    useRenderQueue.getState().retry(job.id);
    expect(["queued", "running", "needs-review"]).toContain(useRenderQueue.getState().jobs[0].status);
  });
});
