"use client";
/* eslint-disable @next/next/no-img-element */
import { AlertTriangle, Check, Flag, Info, Loader2, RefreshCw, ScanEye } from "lucide-react";
import { useRef, useState } from "react";
import type { Box, ContinuityCheck, Panel, Scene } from "@/lib/contracts";
import { anchorFor, identitySource } from "@/lib/engines/compiler";
import { bandFor, continuityFindings, needsRegeneration, regionFor, type Band } from "@/lib/engines/regions";
import { nowIso } from "@/lib/engines/util";
import { useProvider } from "@/lib/providers/useProvider";
import { GpuConnectHint } from "../connect/GpuConnectHint";
import { useRenderQueue } from "@/lib/renderQueue";
import { useStudio } from "@/lib/store";
import { usePanelAsset } from "../PanelArt";

const BAND: Record<Band, { label: string; cls: string }> = {
  strong: { label: "high similarity", cls: "bg-sage-fill text-ink" },
  check: { label: "check by eye", cls: "bg-gold-fill text-ink" },
  weak: { label: "low similarity", cls: "bg-accent text-ivory" },
  unscored: { label: "not scored", cls: "bg-raised text-muted" },
};

/** Shows only the region of an image: background-size/position crop. */
function RegionCrop({ url, box, className = "", label }: { url: string; box: Box; className?: string; label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className={`bg-raised bg-no-repeat ${className}`}
      style={{
        backgroundImage: `url("${url.replace(/"/g, "%22")}")`,
        backgroundSize: `${100 / box.w}% ${100 / box.h}%`,
        backgroundPosition: `${box.w >= 1 ? 0 : (box.x / (1 - box.w)) * 100}% ${box.h >= 1 ? 0 : (box.y / (1 - box.h)) * 100}%`,
      }}
    />
  );
}

/** Drag to move the character box; sliders for exact size. */
function RegionEditor({ scene, panel, characterId, onClose }: { scene: Scene; panel: Panel; characterId: string; onClose(): void }) {
  const { screenplay, updatePanel } = useStudio();
  const asset = usePanelAsset(scene, panel, screenplay.characters);
  const box = regionFor(panel, characterId);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; b: Box } | null>(null);
  const set = (b: Box) => updatePanel(panel.id, { regions: { ...panel.regions, [characterId]: b } });
  const clampBox = (b: Box): Box => ({ ...b, x: Math.min(1 - b.w, Math.max(0, b.x)), y: Math.min(1 - b.h, Math.max(0, b.y)) });
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex items-center justify-between">
        <p className="label">Character region · drag the box</p>
        <button className="btn-ghost min-h-8 px-3 text-xs" onClick={onClose}>
          Done
        </button>
      </div>
      <div
        ref={ref}
        className="relative mt-2 touch-none overflow-hidden rounded border border-line"
        style={{ aspectRatio: `${asset.width ?? 16} / ${asset.height ?? 10}` }}
        onPointerMove={(e) => {
          if (!drag.current || !ref.current) return;
          const r = ref.current.getBoundingClientRect();
          set(clampBox({ ...drag.current.b, x: drag.current.b.x + (e.clientX - drag.current.x) / r.width, y: drag.current.b.y + (e.clientY - drag.current.y) / r.height }));
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <img src={asset.url} alt="" draggable={false} className="h-full w-full select-none object-cover" />
        <div
          className="absolute cursor-move border-2 border-accent bg-accent/10"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, b: box };
          }}
          role="slider"
          aria-label="Character region"
          aria-valuenow={Math.round(box.x * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={`x ${Math.round(box.x * 100)}%, y ${Math.round(box.y * 100)}%`}
          tabIndex={0}
          onKeyDown={(e) => {
            const d = e.shiftKey ? 0.05 : 0.01;
            const m: Record<string, Partial<Box>> = { ArrowLeft: { x: box.x - d }, ArrowRight: { x: box.x + d }, ArrowUp: { y: box.y - d }, ArrowDown: { y: box.y + d } };
            if (m[e.key]) {
              e.preventDefault();
              set(clampBox({ ...box, ...m[e.key] }));
            }
          }}
        />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(["w", "h"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="label">
              {k === "w" ? "Width" : "Height"} · {Math.round(box[k] * 100)}%
            </span>
            <input type="range" min={0.1} max={1} step={0.01} value={box[k]} onChange={(e) => set(clampBox({ ...box, [k]: Number(e.target.value) }))} className="accent-accent" />
          </label>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted">Starts from a shot-based estimate — there is no person detector, so check it. Arrow keys nudge the box when focused.</p>
    </div>
  );
}

function AppearanceTile({ scene, panel, characterId, selected, onSelect }: { scene: Scene; panel: Panel; characterId: string; selected: boolean; onSelect(): void }) {
  const { screenplay, updatePanel, settings } = useStudio();
  const asset = usePanelAsset(scene, panel, screenplay.characters);
  const check = panel.checks?.[characterId];
  const band = bandFor(check);
  const findings = continuityFindings(screenplay, panel, characterId, settings.styleId);
  const [note, setNote] = useState(check?.note ?? "");
  const setHuman = (human: ContinuityCheck["human"]) =>
    updatePanel(panel.id, {
      checks: {
        ...panel.checks,
        [characterId]: {
          score: check?.score ?? null,
          method: check?.method ?? "none",
          region: regionFor(panel, characterId),
          referenceId: check?.referenceId ?? null,
          artUrl: panel.art?.url ?? null,
          human,
          note,
          checkedAt: nowIso(),
        },
      },
    });
  return (
    <li className={`card flex flex-col overflow-hidden ${selected ? "ring-2 ring-accent" : ""}`}>
      <div className="grid grid-cols-2 gap-px bg-line">
        <button onClick={onSelect} className="relative block bg-raised" aria-label={`Edit region for scene ${scene.index + 1} panel ${panel.index + 1}`}>
          <img src={asset.url} alt="" className="aspect-[4/3] w-full object-cover" />
          {(() => {
            const b = regionFor(panel, characterId);
            return <span className="absolute border-2 border-accent" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} aria-hidden />;
          })()}
        </button>
        <RegionCrop url={asset.url} box={regionFor(panel, characterId)} className="aspect-[4/3] w-full" label={`Cropped character region, scene ${scene.index + 1} panel ${panel.index + 1}`} />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] text-muted">
            S{scene.index + 1}·P{panel.index + 1} · {panel.shot}
          </span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${BAND[band].cls}`}>{BAND[band].label}</span>
          {check?.score != null && (
            <span className="font-mono text-[11px]" title={`${check.method} similarity proxy`}>
              {check.score.toFixed(3)} <span className="text-muted">· {check.method}</span>
            </span>
          )}
        </div>
        {findings.length > 0 && (
          <ul className="flex flex-col gap-1 text-[11px]">
            {findings.map((f, i) => (
              <li key={i} className={`flex gap-1.5 ${f.level === "issue" ? "text-accent" : f.level === "warn" ? "text-gold" : "text-muted"}`}>
                {f.level === "info" ? <Info size={11} className="mt-0.5 shrink-0" /> : <AlertTriangle size={11} className="mt-0.5 shrink-0" />}
                {f.text}
              </li>
            ))}
          </ul>
        )}
        <label className="mt-auto">
          <span className="sr-only">Review note</span>
          <input className="field py-1 text-xs" placeholder="Note (e.g. hair parting flipped)" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => check?.human && setHuman(check.human)} />
        </label>
        <div role="radiogroup" aria-label="Human verdict" className="flex gap-1">
          <button role="radio" aria-checked={check?.human === "consistent"} onClick={() => setHuman("consistent")} className={`btn min-h-8 flex-1 border px-2 text-xs ${check?.human === "consistent" ? "border-sage bg-sage-fill text-ink" : "border-line"}`}>
            <Check size={12} /> Consistent
          </button>
          <button role="radio" aria-checked={check?.human === "issue"} onClick={() => setHuman("issue")} className={`btn min-h-8 flex-1 border px-2 text-xs ${check?.human === "issue" ? "border-accent bg-accent text-ivory" : "border-line"}`}>
            <Flag size={12} /> Issue
          </button>
        </div>
      </div>
    </li>
  );
}

export function InspectorModule() {
  const { screenplay: sp, mode, updatePanel } = useStudio();
  const provider = useProvider();
  const { enqueuePanel } = useRenderQueue();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ panelId: string; characterId: string } | null>(null);

  const cast = sp.bible?.characters ?? sp.characters;
  const groups = cast.map((c) => ({
    character: c,
    appearances: sp.scenes.flatMap((scene) => scene.panels.filter((p) => p.characterIds.includes(c.id)).map((panel) => ({ scene, panel }))),
  }));

  async function scoreAll(characterId: string) {
    const g = groups.find((x) => x.character.id === characterId);
    const c = g ? identitySource(sp, characterId) : undefined;
    if (!g || !c) return;
    const anchor = anchorFor(c);
    if (!anchor) return setMsg(`${c.name} has no approved anchor — approve and commit one in Character Studio first.`);
    const rendered = g.appearances.filter(({ panel }) => panel.art && panel.art.provenance.source !== "procedural");
    if (!rendered.length) {
      setMsg(`${c.name} has no rendered panels yet — scores on draft frames would be meaningless.`);
      return;
    }
    setBusy(characterId);
    setMsg(null);
    try {
      const boxes = rendered.map(({ panel }) => regionFor(panel, characterId));
      const r = await provider.scoreConsistency(anchor?.url ?? "", rendered.map(({ panel }) => panel.art!.url), c.dna.palette, { anchorBox: null, candidateBoxes: boxes });
      rendered.forEach(({ panel }, i) => {
        const prev = panel.checks?.[characterId];
        updatePanel(panel.id, {
          checks: {
            ...panel.checks,
            [characterId]: {
              score: r.scores[i] ?? null,
              method: r.method,
              region: boxes[i],
              referenceId: anchor?.ref?.id ?? null,
              artUrl: panel.art!.url,
              human: prev?.artUrl === panel.art!.url ? (prev?.human ?? null) : null,
              note: prev?.note ?? "",
              checkedAt: nowIso(),
            },
          },
        });
      });
      setMsg(r.method === "openclip" ? `Scored ${rendered.length} region(s) with OpenCLIP.` : `Scored ${rendered.length} region(s) with the ${r.method} (demo) — not an embedding; review by eye.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function regenerateFlagged(characterId: string) {
    const g = groups.find((x) => x.character.id === characterId)!;
    const targets = g.appearances.filter(({ panel }) => needsRegeneration(panel, characterId));
    targets.forEach(({ scene, panel }) => enqueuePanel(scene.id, panel.id));
    setMsg(targets.length ? `Queued ${targets.length} new take(s). Review them in the Art Director.` : "Nothing flagged for regeneration.");
  }

  const editingPanel = editing ? sp.scenes.flatMap((s) => s.panels.map((p) => ({ s, p }))).find((x) => x.p.id === editing.panelId) : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start gap-3">
        <ScanEye size={20} className="mt-1 text-gold" />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Visual Consistency Inspector</p>
          <h2 className="mt-1 font-display text-3xl">Same character, every panel?</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Each character&apos;s region is compared with their approved reference. The number is a <strong className="text-fg">similarity proxy</strong>: image embeddings do not prove identity and cannot guarantee continuity. Your verdict is what counts.
          </p>
        </div>
        <p className="rounded-full border border-line px-3 py-1 text-xs text-muted">{mode !== "demo" || provider.availability.consistency.onGpu ? "OpenCLIP ViT-H-14 on the region" : "Colour-histogram heuristic on the region"}</p>
      </header>
      <GpuConnectHint feature="OpenCLIP scoring" />
      {msg && (
        <p role="status" className="text-sm text-gold">
          {msg}
        </p>
      )}
      {editing && editingPanel && <RegionEditor scene={editingPanel.s} panel={editingPanel.p} characterId={editing.characterId} onClose={() => setEditing(null)} />}

      {groups.map(({ character, appearances }) => {
        const pub = identitySource(sp, character.id) ?? character;
        const anchor = anchorFor(pub);
        const flagged = appearances.filter(({ panel }) => needsRegeneration(panel, character.id)).length;
        const scorable = appearances.filter(({ panel }) => panel.art && panel.art.provenance.source !== "procedural").length;
        const reviewed = appearances.filter(({ panel }) => panel.checks?.[character.id]?.human).length;
        return (
          <section key={character.id} className="card p-4" aria-labelledby={`ins-${character.id}`}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[180px_minmax(0,1fr)]">
              {/* scorable = real renders only; procedural draft frames are never scored */}
              <div>
                <p className="label">Approved reference</p>
                {anchor ? (
                  <img src={anchor.url} alt={`${character.name} approved reference`} className="mt-1 aspect-square w-full rounded-md border border-line bg-raised object-contain" />
                ) : (
                  <div className="mt-1 flex aspect-square items-center justify-center rounded-md border border-dashed border-line p-3 text-center text-xs text-muted">No approved anchor. Approve and commit one in Character Studio.</div>
                )}
                <h3 id={`ins-${character.id}`} className="mt-2 font-display text-2xl">
                  {character.name}
                </h3>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                  v{pub.version} · {appearances.length} appearance{appearances.length === 1 ? "" : "s"} · {reviewed} reviewed
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  <button
                    className="btn-primary text-xs"
                    disabled={!!busy || !anchor || !scorable}
                    title={!anchor ? "Needs an approved anchor reference (Character Studio)" : !scorable ? "No rendered panels yet — draft frames are not scored" : "Compare each region with the approved reference"}
                    onClick={() => scoreAll(character.id)}
                  >
                    {busy === character.id ? <Loader2 size={13} className="animate-spin" /> : <ScanEye size={13} />} Score regions
                  </button>
                  <button className="btn-ghost text-xs" disabled={!flagged} onClick={() => regenerateFlagged(character.id)} title="Queue new takes only for flagged or low-similarity panels">
                    <RefreshCw size={13} /> Regenerate {flagged} flagged
                  </button>
                </div>
              </div>
              {appearances.length === 0 ? (
                <p className="text-sm text-muted">{character.name} isn&apos;t on any panel.</p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {appearances.map(({ scene, panel }) => (
                    <AppearanceTile
                      key={panel.id}
                      scene={scene}
                      panel={panel}
                      characterId={character.id}
                      selected={editing?.panelId === panel.id && editing.characterId === character.id}
                      onSelect={() => setEditing({ panelId: panel.id, characterId: character.id })}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
