"use client";
/**
 * Render job queue (Prompt 5).
 *
 * queued → running → needs-review → approved | rejected
 *                  ↘ failed (retry)          cancelled (from queued)
 *
 * Jobs run one at a time through the active provider (demo fixtures, local
 * mock worker, or the Vast GPU worker). Jobs live for the browser session;
 * what survives is the outcome: approved panel art lands on the panel, and
 * every reference render is stored on the character (pending until reviewed).
 */
import { create } from "zustand";
import type { AssetRef, GateResult, QualityGateId, RenderJob } from "./contracts";
import { compilePanelRender, compileReferenceRender, anchorFor, identitySource, type CompiledRender, type ReferenceSpec } from "./engines/compiler";
import { canApprove, consistencyGate, initialGates } from "./engines/qualityGates";
import { addReference, newReferenceId, setReferenceStatus } from "./characterOps";
import { getProvider, type RenderContext } from "./providers";
import { useStudio } from "./store";
import { nowIso } from "./engines/util";

export interface QueueJob extends RenderJob {
  label: string;
  context: RenderContext;
  compiled: CompiledRender;
  /** Reference id created on the character when a reference job succeeds. */
  refId?: string;
  score?: number;
}

interface QueueState {
  jobs: QueueJob[];
  running: boolean;
  lastError: string | null;
  enqueuePanel(sceneId: string, panelId: string): QueueJob | string;
  enqueueReference(characterId: string, spec: ReferenceSpec): QueueJob | string;
  enqueueApprovedScenes(): { queued: number; skippedScenes: number };
  cancel(id: string): void;
  retry(id: string): void;
  regenerate(id: string): QueueJob | string;
  clearFinished(): void;
  setGate(id: string, gate: QualityGateId, status: GateResult["status"], note?: string): void;
  passUnchecked(id: string): void;
  approve(id: string): string | null;
  reject(id: string): string | null;
  /** Review a reference from Character Studio (keeps any job in sync). */
  reviewReference(characterId: string, refId: string, status: "approved" | "rejected"): string | null;
  run(): Promise<void>;
}

let counter = 0;
const jobId = () => `job-${Date.now().toString(36)}-${(counter++).toString(36)}`;
const ACTIVE = new Set(["queued", "running"]);

function ctx() {
  const s = useStudio.getState();
  return { aspect: s.settings.aspect, styleId: s.settings.styleId, inference: s.settings.inference };
}

function build(base: Omit<QueueJob, "id" | "status" | "result" | "error" | "createdAt" | "updatedAt" | "request" | "settings" | "strategy" | "warnings" | "gates">): QueueJob {
  const now = nowIso();
  return {
    ...base,
    id: jobId(),
    status: "queued",
    request: base.compiled.request,
    settings: base.compiled.settings,
    strategy: base.compiled.strategy,
    warnings: base.compiled.warnings,
    gates: initialGates(base.compiled),
    result: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  };
}

function nextTakeForPanel(jobs: QueueJob[], panelId: string, existingTakes: number): number {
  const fromJobs = jobs.filter((j) => j.target.kind === "panel" && j.target.panelId === panelId).map((j) => j.take);
  return Math.max(existingTakes, ...fromJobs, 0) + 1;
}

export const useRenderQueue = create<QueueState>((set, get) => {
  const patch = (id: string, p: Partial<QueueJob>) =>
    set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...p, updatedAt: nowIso() } : j)) }));

  function makePanelJob(sceneId: string, panelId: string, take?: number): QueueJob | string {
    const sp = useStudio.getState().screenplay;
    const scene = sp.scenes.find((x) => x.id === sceneId);
    const panel = scene?.panels.find((x) => x.id === panelId);
    if (!scene || !panel) return "Panel not found.";
    const t = take ?? nextTakeForPanel(get().jobs, panelId, panel.takes.length);
    const compiled = compilePanelRender(sp, scene, panel, { ...ctx(), take: t });
    return build({
      target: { kind: "panel", sceneId, panelId },
      take: t,
      label: `S${scene.index + 1} · P${panel.index + 1} · take ${t}`,
      context: { target: { kind: "panel", sceneId, panelId }, fixture: { kind: "panel", scene, panel, cast: sp.characters, take: t } },
      compiled,
    });
  }

  function makeReferenceJob(characterId: string, spec: ReferenceSpec, take?: number): QueueJob | string {
    const sp = useStudio.getState().screenplay;
    // References are drawn from the *draft* character: that is what is being designed.
    const c = sp.characters.find((x) => x.id === characterId);
    if (!c) return "Character not found.";
    const prior = c.references.filter((r) => r.kind === spec.kind && r.label === spec.label && r.outfitId === spec.outfitId).map((r) => r.take);
    const queued = get().jobs.filter((j) => j.target.kind === "reference" && j.target.characterId === characterId && j.target.label === spec.label && j.target.refKind === spec.kind).map((j) => j.take);
    const t = take ?? Math.max(0, ...prior, ...queued) + 1;
    const compiled = compileReferenceRender(sp, c, spec, { ...ctx(), take: t });
    const target = { kind: "reference" as const, characterId, refKind: spec.kind, label: spec.label, outfitId: spec.outfitId };
    const outfitKey = spec.outfitId ? c.outfits.find((o) => o.id === spec.outfitId)?.description ?? spec.outfitId : null;
    return build({
      target,
      take: t,
      label: `${c.name} · ${spec.kind} · ${spec.label} · take ${t}`,
      context: { target, fixture: { kind: "reference", character: c, refKind: spec.kind, label: spec.label, outfitKey } },
      compiled,
    });
  }

  function push(job: QueueJob | string): QueueJob | string {
    if (typeof job === "string") return job;
    set((s) => ({ jobs: [...s.jobs, job] }));
    void get().run();
    return job;
  }

  return {
    jobs: [],
    running: false,
    lastError: null,

    enqueuePanel: (sceneId, panelId) => push(makePanelJob(sceneId, panelId)),
    enqueueReference: (characterId, spec) => push(makeReferenceJob(characterId, spec)),

    enqueueApprovedScenes: () => {
      const s = useStudio.getState();
      const takes = Math.max(1, Math.min(4, s.settings.inference?.takesPerPanel ?? 1));
      let queued = 0;
      let skippedScenes = 0;
      for (const scene of s.screenplay.scenes) {
        if (!scene.approved) {
          skippedScenes++;
          continue;
        }
        for (const panel of scene.panels) {
          if (panel.art && panel.art.provenance.source !== "procedural") continue;
          if (get().jobs.some((j) => j.target.kind === "panel" && j.target.panelId === panel.id && (ACTIVE.has(j.status) || j.status === "needs-review"))) continue;
          for (let k = 0; k < takes; k++) {
            const job = makePanelJob(scene.id, panel.id);
            if (typeof job !== "string") {
              set((st) => ({ jobs: [...st.jobs, job] }));
              queued++;
            }
          }
        }
      }
      void get().run();
      return { queued, skippedScenes };
    },

    cancel: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (j?.status === "queued") patch(id, { status: "cancelled" });
    },
    retry: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (j && (j.status === "failed" || j.status === "cancelled")) {
        patch(id, { status: "queued", error: null });
        void get().run();
      }
    },
    regenerate: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (!j) return "Job not found.";
      if (j.target.kind === "panel") return push(makePanelJob(j.target.sceneId, j.target.panelId));
      return push(makeReferenceJob(j.target.characterId, { kind: j.target.refKind, label: j.target.label, outfitId: j.target.outfitId }));
    },
    clearFinished: () => set((s) => ({ jobs: s.jobs.filter((j) => ACTIVE.has(j.status) || j.status === "needs-review") })),

    setGate: (id, gate, status, note) =>
      set((s) => ({
        jobs: s.jobs.map((j) =>
          j.id === id ? { ...j, gates: j.gates.map((g) => (g.id === gate ? { ...g, status, by: "reviewer", note: note ?? g.note } : g)), updatedAt: nowIso() } : j,
        ),
      })),
    passUnchecked: (id) =>
      set((s) => ({
        jobs: s.jobs.map((j) => (j.id === id ? { ...j, gates: j.gates.map((g) => (g.status === "unchecked" ? { ...g, status: "pass", by: "reviewer" } : g)) } : j)),
      })),

    approve: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (!j || j.status !== "needs-review" || !j.result) return "Nothing to approve.";
      if (j.target.kind === "panel") {
        const verdict = canApprove(j.gates);
        if (!verdict.ok) return verdict.reason ?? "Review incomplete.";
        const st = useStudio.getState();
        st.setPanelArt(j.target.panelId, j.result);
        if (j.score != null) st.updatePanel(j.target.panelId, { consistency: Math.max(0, Math.min(1, j.score)) });
      } else {
        if (j.gates.some((g) => g.status === "fail")) return "A quality gate failed; reject and regenerate instead.";
        const err = j.refId ? useStudio.getState().charOp(j.target.characterId, (c) => setReferenceStatus(c, j.refId!, "approved")) : "Reference missing.";
        if (err) return err;
      }
      patch(id, { status: "approved" });
      return null;
    },
    reject: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (!j || j.status !== "needs-review") return "Nothing to reject.";
      if (j.target.kind === "reference" && j.refId) {
        const err = useStudio.getState().charOp(j.target.characterId, (c) => setReferenceStatus(c, j.refId!, "rejected"));
        if (err) return err;
      }
      patch(id, { status: "rejected" });
      return null;
    },
    reviewReference: (characterId, refId, status) => {
      const err = useStudio.getState().charOp(characterId, (c) => setReferenceStatus(c, refId, status));
      if (err) return err;
      const j = get().jobs.find((x) => x.refId === refId);
      if (j) patch(j.id, { status });
      return null;
    },

    run: async () => {
      if (get().running) return;
      set({ running: true });
      try {
        for (;;) {
          const job = get().jobs.find((j) => j.status === "queued");
          if (!job) break;
          patch(job.id, { status: "running" });
          const st = useStudio.getState();
          const provider = getProvider(st.mode);
          let result: AssetRef;
          try {
            result = await provider.renderImage(job.request, job.context);
          } catch (e) {
            patch(job.id, { status: "failed", error: (e as Error).message });
            set({ lastError: (e as Error).message });
            continue;
          }

          const update: Partial<QueueJob> = { status: "needs-review", result };

          // Post-render consistency score against the anchor, when there is one.
          const focusId = job.compiled.focusCharacterId;
          const focus = focusId ? identitySource(useStudio.getState().screenplay, focusId) : undefined;
          const anchor = focus ? anchorFor(focus) : null;
          if (focus && anchor && job.target.kind === "panel") {
            try {
              const r = await provider.scoreConsistency(anchor.url, [result.url], focus.dna.palette);
              update.score = r.scores[0];
              update.gates = job.gates.map((g) => (g.id === "character-consistency" ? consistencyGate(r.scores[0], r.method) : g));
            } catch {
              /* scoring is best-effort; the gate stays as preflight left it */
            }
          }

          if (job.target.kind === "reference") {
            const t = job.target;
            const refId = newReferenceId(t.characterId, t.refKind, job.take);
            const c = useStudio.getState().screenplay.characters.find((x) => x.id === t.characterId);
            const err = useStudio.getState().charOp(t.characterId, (ch) =>
              addReference(ch, {
                id: refId,
                kind: t.refKind,
                label: t.label,
                outfitId: t.outfitId,
                take: job.take,
                characterVersion: c?.version ?? 1,
                status: "pending",
                asset: result,
                settings: job.settings,
                createdAt: nowIso(),
              }),
            );
            if (err) {
              patch(job.id, { status: "failed", error: err });
              continue;
            }
            update.refId = refId;
          }
          patch(job.id, update);
          await new Promise((r) => setTimeout(r, 0));
        }
      } finally {
        set({ running: false });
      }
    },
  };
});
