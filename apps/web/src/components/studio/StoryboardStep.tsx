"use client";
import { ArrowDown, ArrowUp, ImagePlus, Plus, ScanEye, Trash2 } from "lucide-react";
import { useState } from "react";
import { CameraSchema, ShotSchema, type DialogueLine } from "@/lib/contracts";
import { anchorFor, compilePanelRender, identitySource } from "@/lib/engines/compiler";
import { useProvider } from "@/lib/providers/useProvider";
import { useRenderQueue } from "@/lib/renderQueue";
import { findPanel, useStudio } from "@/lib/store";
import { PanelArt, usePanelAsset } from "../PanelArt";
import { CompiledPreview } from "./CompiledPreview";
import { GpuConnectHint } from "../connect/GpuConnectHint";
import { StoryboardBoard } from "../storyboard/StoryboardBoard";
import { CharacterLinks, FramingEditor, TakesPanel } from "../storyboard/PanelExtras";

function Inspector() {
  const { screenplay, selectedPanelId, updatePanel, movePanel, mode, settings, setModule } = useStudio();
  const { jobs, enqueuePanel } = useRenderQueue();
  const provider = useProvider();
  const found = findPanel(screenplay, selectedPanelId ?? screenplay.scenes[0].panels[0].id);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const fallbackScene = screenplay.scenes[0];
  const asset = usePanelAsset(found?.scene ?? fallbackScene, found?.panel ?? fallbackScene.panels[0], screenplay.characters);
  if (!found) return <p className="text-sm text-muted">Select a panel to direct it.</p>;
  const { scene, panel } = found;
  const compiled = compilePanelRender(screenplay, scene, panel, { aspect: settings.aspect, styleId: settings.styleId, inference: settings.inference });
  const panelJobs = jobs.filter((j) => j.target.kind === "panel" && j.target.panelId === panel.id);
  const latest = panelJobs.at(-1);
  const setLine = (i: number, patch: Partial<DialogueLine>) => updatePanel(panel.id, { dialogue: panel.dialogue.map((d, k) => (k === i ? { ...d, ...patch } : d)) });

  function render() {
    setMsg(null);
    const r = enqueuePanel(scene.id, panel.id);
    setMsg(typeof r === "string" ? r : `Queued ${r.label}. Review it in the Art Director before it replaces the panel art.`);
  }

  async function inspect() {
    const c = compiled.focusCharacterId ? identitySource(screenplay, compiled.focusCharacterId) : undefined;
    if (!c) return;
    setBusy("inspect");
    setMsg(null);
    try {
      const r = await provider.scoreConsistency(anchorFor(c)?.url ?? "", [asset.url], c.dna.palette);
      updatePanel(panel.id, { consistency: r.scores[0] });
      setMsg(`${r.method === "openclip" ? "OpenCLIP similarity" : "Palette heuristic (not CLIP)"} vs ${c.name}: ${r.scores[0].toFixed(3)}`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PanelArt scene={scene} panel={panel} cast={screenplay.characters} className="aspect-[16/10] rounded-xl" />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary flex-1" onClick={render} title={provider.availability.image.reason}>
          <ImagePlus size={15} /> {mode !== "demo" || provider.availability.image.onGpu ? "Queue GPU render" : "Queue render (fixture)"}
        </button>
        <button className="btn-ghost flex-1" onClick={inspect} disabled={!!busy || !compiled.focusCharacterId} title={!compiled.focusCharacterId ? "No character in this panel" : provider.availability.consistency.reason}>
          <ScanEye size={15} /> {busy === "inspect" ? "Scoring…" : "Check consistency"}
        </button>
      </div>
      <GpuConnectHint feature="SDXL illustration" />
      {msg && (
        <p role="status" className="rounded-lg bg-raised p-2 text-xs text-gold">
          {msg}
        </p>
      )}
      {latest && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs">
          <span>
            Latest job: <span className="font-mono">{latest.label}</span> · <strong>{latest.status}</strong>
            {latest.error ? ` — ${latest.error}` : ""}
          </span>
          <button className="text-gold underline-offset-2 hover:underline" onClick={() => setModule("artdirector")}>
            Open Art Director
          </button>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="shot">
            Shot
          </label>
          <select id="shot" className="field" value={panel.shot} onChange={(e) => updatePanel(panel.id, { shot: e.target.value as typeof panel.shot })}>
            {ShotSchema.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="camera">
            Camera
          </label>
          <select id="camera" className="field" value={panel.camera} onChange={(e) => updatePanel(panel.id, { camera: e.target.value as typeof panel.camera })}>
            {CameraSchema.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="dur">
            Duration {panel.durationSec}s
          </label>
          <input id="dur" type="range" min={2} max={12} step={0.5} value={panel.durationSec} onChange={(e) => updatePanel(panel.id, { durationSec: Number(e.target.value) })} className="w-full accent-accent" />
        </div>
        <div className="flex items-end gap-2">
          <button className="btn-ghost flex-1" aria-label="Move panel earlier" disabled={panel.index === 0} onClick={() => movePanel(panel.id, -1)}>
            <ArrowUp size={14} />
          </button>
          <button className="btn-ghost flex-1" aria-label="Move panel later" disabled={panel.index === scene.panels.length - 1} onClick={() => movePanel(panel.id, 1)}>
            <ArrowDown size={14} />
          </button>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="action">
          Action
        </label>
        <textarea id="action" className="field min-h-20" value={panel.action} onChange={(e) => updatePanel(panel.id, { action: e.target.value })} />
      </div>

      <div>
        <p className="label">Lettering</p>
        <ul className="flex flex-col gap-2">
          {panel.dialogue.map((d, i) => (
            <li key={i} className="grid grid-cols-[110px_1fr_auto] gap-2">
              <select aria-label="Speaker" className="field px-2" value={d.kind === "caption" ? "__caption" : (d.characterId ?? "__caption")} onChange={(e) => setLine(i, e.target.value === "__caption" ? { characterId: null, kind: "caption" } : { characterId: e.target.value, kind: d.kind === "caption" ? "speech" : d.kind })}>
                <option value="__caption">Caption</option>
                {screenplay.characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input aria-label="Line text" className="field" value={d.text} onChange={(e) => setLine(i, { text: e.target.value })} />
              <button className="btn-ghost px-2" aria-label="Remove line" onClick={() => updatePanel(panel.id, { dialogue: panel.dialogue.filter((_, k) => k !== i) })}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
        <button className="btn-ghost mt-2 w-full text-xs" onClick={() => updatePanel(panel.id, { dialogue: [...panel.dialogue, { characterId: panel.characterIds[0] ?? null, text: "…", kind: panel.characterIds[0] ? "speech" : "caption" }] })}>
          <Plus size={14} /> Add line
        </button>
      </div>

      <CharacterLinks scene={scene} panel={panel} />
      <FramingEditor scene={scene} panel={panel} />
      <TakesPanel scene={scene} panel={panel} />

      <details className="rounded-xl border border-line p-3 text-xs">
        <summary className="cursor-pointer font-semibold">Art Director · compiled SDXL request</summary>
        <div className="mt-3">
          <CompiledPreview c={compiled} />
        </div>
      </details>
    </div>
  );
}

export function StoryboardStep() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0">
        <p className="mb-3 text-xs text-muted">Drag panels or scenes to reorder (or focus a grip and use Space + arrow keys), or use the arrow buttons. Select a panel to direct it.</p>
        <StoryboardBoard />
      </div>
      <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
        <div className="card p-4">
          <Inspector />
        </div>
      </aside>
    </div>
  );
}
