"use client";
/* eslint-disable @next/next/no-img-element */
import { Check, FileDown, Layers, ListChecks, Loader2, Palette, Play, RefreshCw, RotateCcw, SlidersHorizontal, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { GateResult, JobStatus } from "@/lib/contracts";
import { DEFAULT_INFERENCE, compilePanelRender } from "@/lib/engines/compiler";
import { QUALITY_GATES, canApprove } from "@/lib/engines/qualityGates";
import { ART_STYLES, findStyle } from "@/lib/engines/styles";
import { useProvider } from "@/lib/providers/useProvider";
import { GpuConnectHint } from "../connect/GpuConnectHint";
import { useRenderQueue, type QueueJob } from "@/lib/renderQueue";
import { buildRenderPlan } from "@/lib/renderPlan";
import { reviewLogCSV, reviewLogRows } from "@/lib/reviewLog";
import { useStudio } from "@/lib/store";
import { ProvenanceBadge } from "../ProvenanceBadge";
import { CompiledPreview } from "./CompiledPreview";

const STATUS_CLS: Record<JobStatus, string> = {
  queued: "bg-raised text-fg",
  running: "bg-gold-fill text-ink",
  "needs-review": "bg-gold-fill text-ink",
  approved: "bg-sage-fill text-ink",
  rejected: "bg-accent text-ivory",
  failed: "bg-accent text-ivory",
  cancelled: "bg-raised text-muted",
};
const GATE_CLS: Record<GateResult["status"], string> = {
  pass: "text-sage",
  warn: "text-gold",
  fail: "text-accent",
  unchecked: "text-muted",
};

function PresetPicker() {
  const { settings, setStyle } = useStudio();
  const active = findStyle(settings.styleId);
  return (
    <section aria-labelledby="ad-presets" className="flex flex-col gap-4">
      <h3 id="ad-presets" className="label flex items-center gap-2">
        <Palette size={13} /> Art direction preset
      </h3>
      <div role="radiogroup" aria-label="Art direction preset" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ART_STYLES.map((s) => {
          const on = s.id === active.id;
          return (
            <button
              key={s.id}
              role="radio"
              aria-checked={on}
              onClick={() => setStyle(s.id)}
              className={`flex flex-col gap-2 rounded-lg border p-3 text-left transition ${on ? "border-gold bg-raised" : "border-line hover:border-muted"}`}
            >
              <span className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
                {s.palette.map((h) => (
                  <span key={h} className="flex-1" style={{ background: h }} />
                ))}
              </span>
              <span className="font-display text-xl leading-tight">{s.name}</span>
              <span className="text-xs text-muted">{s.summary}</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{s.validated ? "Validated on GPU" : "Not yet validated on GPU"}</span>
            </button>
          );
        })}
      </div>
      <dl className="grid gap-2 rounded-lg border border-line bg-surface p-4 text-sm sm:grid-cols-2">
        {(
          [
            ["Medium", active.medium],
            ["Linework", active.linework],
            ["Texture", active.texture],
            ["Lighting", active.lighting],
            ["Palette", active.paletteWords],
            ["Background", active.background],
            ["Composition", active.composition],
            ["Avoid", active.avoid],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt className="label">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function InferenceForm() {
  const { settings, setInference } = useStudio();
  const inf = { ...DEFAULT_INFERENCE, ...(settings.inference ?? {}) };
  return (
    <section aria-labelledby="ad-inf" className="card p-4">
      <h3 id="ad-inf" className="label flex items-center gap-2">
        <SlidersHorizontal size={13} /> Inference settings
      </h3>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <label className="flex flex-col gap-1">
          <span className="label">Steps · {inf.steps}</span>
          <input type="range" min={10} max={30} value={inf.steps} onChange={(e) => setInference({ steps: Number(e.target.value) })} className="accent-accent" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">CFG · {inf.guidance.toFixed(1)}</span>
          <input type="range" min={3} max={10} step={0.5} value={inf.guidance} onChange={(e) => setInference({ guidance: Number(e.target.value) })} className="accent-accent" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">Sampler</span>
          <select className="field py-1.5" value={inf.sampler} onChange={(e) => setInference({ sampler: e.target.value as typeof inf.sampler })}>
            <option value="dpmpp_2m_karras">DPM++ 2M Karras</option>
            <option value="euler_a">Euler ancestral</option>
            <option value="ddim">DDIM</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">Takes per panel · {inf.takesPerPanel}</span>
          <input type="range" min={1} max={4} value={inf.takesPerPanel} onChange={(e) => setInference({ takesPerPanel: Number(e.target.value) })} className="accent-accent" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">IP-Adapter scale · {inf.ipAdapterScaleOverride == null ? "auto by shot" : inf.ipAdapterScaleOverride.toFixed(2)}</span>
          <span className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label="Override IP-Adapter scale"
              checked={inf.ipAdapterScaleOverride != null}
              onChange={(e) => setInference({ ipAdapterScaleOverride: e.target.checked ? 0.6 : null })}
              className="accent-accent"
            />
            <input
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              disabled={inf.ipAdapterScaleOverride == null}
              value={inf.ipAdapterScaleOverride ?? 0.6}
              onChange={(e) => setInference({ ipAdapterScaleOverride: Number(e.target.value) })}
              className="min-w-0 flex-1 accent-accent"
              aria-label="IP-Adapter scale"
            />
          </span>
        </label>
      </div>
      <p className="mt-3 text-[11px] text-muted">
        Auto IP-Adapter scale follows the shot: 0.3 establishing → 0.75 extreme close-up. Higher values copy the reference more strongly — including its style and pose — so wide shots stay low.
      </p>
    </section>
  );
}

function PreviewPicker() {
  const { screenplay: sp, settings } = useStudio();
  const [sceneId, setSceneId] = useState(sp.scenes[0]?.id ?? "");
  const scene = sp.scenes.find((s) => s.id === sceneId) ?? sp.scenes[0];
  const [panelId, setPanelId] = useState(scene?.panels[0]?.id ?? "");
  const panel = scene?.panels.find((p) => p.id === panelId) ?? scene?.panels[0];
  const compiled = useMemo(
    () => (scene && panel ? compilePanelRender(sp, scene, panel, { aspect: settings.aspect, styleId: settings.styleId, inference: settings.inference }) : null),
    [sp, scene, panel, settings],
  );
  if (!scene || !panel || !compiled) return null;
  return (
    <section aria-labelledby="ad-compile" className="card p-4">
      <h3 id="ad-compile" className="label flex items-center gap-2">
        <Layers size={13} /> Generation compiler
      </h3>
      <p className="mt-1 text-xs text-muted">Approved screenplay + Production Bible + anchor reference + environment + shot grammar + preset → one SDXL request.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="label">Scene</span>
          <select
            className="field py-1.5"
            value={scene.id}
            onChange={(e) => {
              setSceneId(e.target.value);
              setPanelId(sp.scenes.find((s) => s.id === e.target.value)?.panels[0]?.id ?? "");
            }}
          >
            {sp.scenes.map((s) => (
              <option key={s.id} value={s.id}>
                S{s.index + 1} · {s.title} {s.approved ? "" : "(not approved)"}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">Panel</span>
          <select className="field py-1.5" value={panel.id} onChange={(e) => setPanelId(e.target.value)}>
            {scene.panels.map((p) => (
              <option key={p.id} value={p.id}>
                P{p.index + 1} · {p.shot} · {p.characterIds.length} char
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4">
        <CompiledPreview c={compiled} />
      </div>
    </section>
  );
}

function Review({ job, onDecided, onNext, hasNext }: { job: QueueJob; onDecided(id: string): void; onNext(): void; hasNext: boolean }) {
  const { setGate, passUnchecked, approve, reject, regenerate } = useRenderQueue();
  const [msg, setMsg] = useState<string | null>(null);
  const verdict = canApprove(job.gates);
  const reviewable = job.status === "needs-review";
  return (
    <section aria-labelledby="ad-review" className="card p-4">
      <h3 id="ad-review" className="label flex items-center gap-2">
        <ListChecks size={13} /> Artwork review · {job.label}
      </h3>
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          {job.result ? (
            <figure className="relative">
              <img src={job.result.url} alt={`Render result for ${job.label}`} className="w-full rounded-md border border-line bg-raised object-contain" />
              <ProvenanceBadge p={job.result.provenance} className="absolute bottom-2 right-2" />
            </figure>
          ) : (
            <p className="rounded-md border border-dashed border-line p-6 text-center text-sm text-muted">No image yet ({job.status}).</p>
          )}
          {job.score != null && <p className="mt-2 font-mono text-[11px] text-muted">Similarity to anchor: {job.score.toFixed(3)}</p>}
          <div className="mt-3">
            <CompiledPreview c={job.compiled} compact />
          </div>
        </div>
        <div>
          <ul className="divide-y divide-line rounded-md border border-line">
            {QUALITY_GATES.map((g) => {
              const r = job.gates.find((x) => x.id === g.id)!;
              return (
                <li key={g.id} className="p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm">
                      {g.title} <span className="font-mono text-[10px] uppercase text-muted">· {r.by === "auto" ? "auto" : g.check === "auto" ? "auto→reviewer" : "reviewer"}</span>
                    </p>
                    <div role="radiogroup" aria-label={g.title} className="flex gap-1">
                      {(["pass", "warn", "fail"] as const).map((s) => (
                        <button
                          key={s}
                          role="radio"
                          aria-checked={r.status === s}
                          disabled={!reviewable}
                          onClick={() => setGate(job.id, g.id, s)}
                          className={`rounded-full border px-2 py-0.5 text-[11px] ${r.status === s ? "border-current " + GATE_CLS[s] : "border-line text-muted"}`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{r.note || g.question}</p>
                  <p className={`mt-0.5 font-mono text-[10px] uppercase ${GATE_CLS[r.status]}`}>{r.status}</p>
                </li>
              );
            })}
          </ul>
          {reviewable && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-ghost" onClick={() => passUnchecked(job.id)} title="Mark every gate you haven't judged as pass — only after looking at the image">
                <Check size={13} /> Unchecked → pass
              </button>
              <button
                className="btn-primary"
                disabled={!verdict.ok && job.target.kind === "panel"}
                onClick={() => {
                  const err = approve(job.id);
                  onDecided(job.id);
                  setMsg(err ?? (job.target.kind === "panel" ? "Approved — it is now the panel art." : "Reference approved."));
                }}
                title={verdict.reason}
              >
                <Check size={13} /> Approve
              </button>
              <button
                className="btn-ghost"
                onClick={() => {
                  const err = reject(job.id);
                  onDecided(job.id);
                  setMsg(err ?? "Rejected.");
                }}
              >
                <X size={13} /> Reject
              </button>
              <button className="btn-ghost" onClick={() => { const r = regenerate(job.id); setMsg(typeof r === "string" ? r : `Queued ${r.label}.`); }}>
                <RefreshCw size={13} /> New take
              </button>
            </div>
          )}
          {!verdict.ok && reviewable && job.target.kind === "panel" && <p className="mt-2 text-[11px] text-muted">{verdict.reason}</p>}
          {msg && (
            <p role="status" className="mt-2 text-xs text-gold">
              {msg}
            </p>
          )}
          {!reviewable && hasNext && (
            <button className="btn-ghost mt-3" onClick={onNext}>
              Next for review →
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function ArtDirectorModule() {
  const { screenplay, settings } = useStudio();
  const provider = useProvider();
  const { jobs, running, enqueueApprovedScenes, cancel, retry, clearFinished } = useRenderQueue();
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const job = jobs.find((j) => j.id === selected) ?? jobs.find((j) => j.status === "needs-review");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Intelligent Art Director</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl">Direct every frame</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Choose a preset, tune inference, inspect exactly what SDXL will receive, then render and review. Artwork never contains lettering — the publishing engine sets all type.
          </p>
        </div>
        <p className="rounded-full border border-line px-3 py-1 text-xs text-muted">{provider.availability.image.reason ?? provider.label}</p>
      </header>

      <GpuConnectHint feature="Rendering" />
      <PresetPicker />
      <InferenceForm />
      <PreviewPicker />

      <section aria-labelledby="ad-queue" className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="ad-queue" className="label flex items-center gap-2">
            {running ? <Loader2 size={13} className="animate-spin text-gold" /> : <Play size={13} />} Render queue · {jobs.length} job{jobs.length === 1 ? "" : "s"}
          </h3>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-primary"
              onClick={() => {
                const r = enqueueApprovedScenes();
                setMsg(`Queued ${r.queued} render${r.queued === 1 ? "" : "s"}${r.skippedScenes ? ` · skipped ${r.skippedScenes} unapproved scene${r.skippedScenes === 1 ? "" : "s"}` : ""}.`);
              }}
            >
              <Play size={13} /> Queue approved scenes
            </button>
            <button
              className="btn-ghost"
              title="Download every approved panel's compiled request. Replay with services/gpu/scripts/render_plan.py."
              onClick={() => {
                const r = buildRenderPlan(screenplay, { aspect: settings.aspect, styleId: settings.styleId, inference: settings.inference });
                if (!r.plan) return setMsg("Nothing to export: approve at least one scene first.");
                const url = URL.createObjectURL(new Blob([JSON.stringify(r.plan, null, 2)], { type: "application/json" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = `${screenplay.id}.render-plan.json`;
                a.click();
                URL.revokeObjectURL(url);
                setMsg(`Exported ${r.plan.items.length} requests${r.skippedScenes ? ` · ${r.skippedScenes} unapproved scene(s) skipped` : ""}${r.strippedAnchors ? ` · ${r.strippedAnchors} fixture anchor(s) removed (render real references on the GPU first)` : ""}.`);
              }}
            >
              <FileDown size={13} /> Export render plan
            </button>
            <button
              className="btn-ghost"
              disabled={reviewLogRows(jobs).length === 0}
              title={reviewLogRows(jobs).length === 0 ? "No accepted, rejected or failed jobs yet" : "Download accepted / rejected / failed jobs with seeds, sizes, provider and gate notes (CSV)"}
              onClick={() => {
                const url = URL.createObjectURL(new Blob([reviewLogCSV(jobs)], { type: "text/csv" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = `${screenplay.id}.review-log.csv`;
                a.click();
                URL.revokeObjectURL(url);
                setMsg(`Exported ${reviewLogRows(jobs).length} reviewed job(s).`);
              }}
            >
              <FileDown size={13} /> Export review log
            </button>
            <button className="btn-ghost" onClick={clearFinished} disabled={!jobs.some((j) => ["approved", "rejected", "failed", "cancelled"].includes(j.status))}>
              <Trash2 size={13} /> Clear finished
            </button>
          </div>
        </div>
        {msg && (
          <p role="status" className="mt-2 text-xs text-gold">
            {msg}
          </p>
        )}
        {jobs.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No jobs yet. Queue approved scenes here, a single panel from the Storyboard, or references from Character Studio.</p>
        ) : (
          <ul className="mt-3 max-h-[26rem] divide-y divide-line overflow-y-auto rounded-md border border-line" aria-label="Render jobs">
            {[...jobs].reverse().map((j) => (
              <li key={j.id} className={`flex flex-wrap items-center gap-3 px-3 py-2 ${job?.id === j.id ? "bg-raised" : ""}`}>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_CLS[j.status]}`}>{j.status}</span>
                <span className="min-w-0 flex-1 break-words font-mono text-xs sm:truncate" title={j.label}>
                  {j.label}
                </span>
                {j.warnings.length > 0 && <span className="font-mono text-[10px] text-gold">{j.warnings.length} warning{j.warnings.length === 1 ? "" : "s"}</span>}
                {j.error && <span className="w-full text-[11px] text-accent sm:w-auto">{j.error}</span>}
                <span className="flex gap-1">
                  {j.status === "queued" && (
                    <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => cancel(j.id)}>
                      Cancel
                    </button>
                  )}
                  {(j.status === "failed" || j.status === "cancelled") && (
                    <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => retry(j.id)}>
                      <RotateCcw size={12} /> Retry
                    </button>
                  )}
                  {j.result && (
                    <button className="btn-ghost min-h-8 px-2 text-xs" aria-pressed={job?.id === j.id} onClick={() => setSelected(j.id)}>
                      Review
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {job && (
        <Review
          key={job.id}
          job={job}
          onDecided={(id) => setSelected(id)}
          hasNext={jobs.some((j) => j.status === "needs-review" && j.id !== job.id)}
          onNext={() => setSelected(jobs.find((j) => j.status === "needs-review" && j.id !== job.id)?.id ?? null)}
        />
      )}
    </div>
  );
}
