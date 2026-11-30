"use client";
/* eslint-disable @next/next/no-img-element */
import { Anchor, Check, Columns2, Crop, RefreshCw, RotateCcw, Upload, Users, X } from "lucide-react";
import { useRef, useState } from "react";
import type { Panel, Scene } from "@/lib/contracts";
import { anchorFor, identitySource } from "@/lib/engines/compiler";
import { useRenderQueue } from "@/lib/renderQueue";
import { useStudio } from "@/lib/store";
import { importArtwork } from "@/lib/upload";
import { framingStyle, usePanelAsset } from "../PanelArt";
import { ProvenanceBadge } from "../ProvenanceBadge";

/** Which characters are in the panel, and which reference anchors them. */
export function CharacterLinks({ scene, panel }: { scene: Scene; panel: Panel }) {
  const { screenplay, updatePanel } = useStudio();
  const speaker = panel.dialogue.find((d) => d.kind === "speech" && d.characterId)?.characterId;
  return (
    <section aria-labelledby={`chars-${panel.id}`} className="rounded-xl border border-line p-3">
      <h3 id={`chars-${panel.id}`} className="label flex items-center gap-2">
        <Users size={13} /> Characters in this panel
      </h3>
      <ul className="mt-2 flex flex-col gap-2">
        {screenplay.characters.map((c) => {
          const on = panel.characterIds.includes(c.id);
          const pub = identitySource(screenplay, c.id) ?? c;
          const a = anchorFor(pub);
          return (
            <li key={c.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                id={`pc-${panel.id}-${c.id}`}
                checked={on}
                onChange={(e) => updatePanel(panel.id, { characterIds: e.target.checked ? [...panel.characterIds, c.id] : panel.characterIds.filter((x) => x !== c.id) })}
                className="accent-accent"
              />
              {a ? <img src={a.url} alt="" className="h-8 w-8 rounded border border-line bg-raised object-cover" /> : <span className="flex h-8 w-8 overflow-hidden rounded border border-line">{c.dna.palette.slice(0, 3).map((h) => <span key={h} className="flex-1" style={{ background: h }} />)}</span>}
              <label htmlFor={`pc-${panel.id}-${c.id}`} className="min-w-0 flex-1 text-sm">
                {c.name}
                <span className="block font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                  {a ? <><Anchor size={9} className="mr-0.5 inline" /> anchored · v{pub.version}</> : "no approved reference"}
                  {speaker === c.id ? " · speaks" : ""}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {panel.characterIds.length > 1 && <p className="mt-2 text-[11px] text-gold">Two or more characters: the Art Director renders one reliable identity and may suggest a shot / reverse-shot split.</p>}
      <p className="mt-1 text-[11px] text-muted">Scene: {scene.title}. Anchors come from the Production Bible (commit in Character Studio).</p>
    </section>
  );
}

/** Crop & position: focal point + zoom; drag the preview or use the sliders. */
export function FramingEditor({ scene, panel }: { scene: Scene; panel: Panel }) {
  const { screenplay, updatePanel } = useStudio();
  const asset = usePanelAsset(scene, panel, screenplay.characters);
  const fr = panel.framing ?? { x: 0.5, y: 0.5, zoom: 1 };
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const set = (patch: Partial<typeof fr>) => updatePanel(panel.id, { framing: { ...fr, ...patch } });
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return (
    <section aria-labelledby={`fr-${panel.id}`} className="rounded-xl border border-line p-3">
      <h3 id={`fr-${panel.id}`} className="label flex items-center gap-2">
        <Crop size={13} /> Crop & position
      </h3>
      <div
        ref={box}
        className="relative mt-2 aspect-[4/5] cursor-move touch-none overflow-hidden rounded-md border border-line bg-raised"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, fx: fr.x, fy: fr.y };
        }}
        onPointerMove={(e) => {
          if (!drag.current || !box.current) return;
          const r = box.current.getBoundingClientRect();
          // Dragging the image right moves the focal point left.
          set({ x: clamp(drag.current.fx - (e.clientX - drag.current.x) / r.width / fr.zoom), y: clamp(drag.current.fy - (e.clientY - drag.current.y) / r.height / fr.zoom) });
        }}
        onPointerUp={() => (drag.current = null)}
        aria-label="Drag to reposition the art inside a portrait frame preview"
        role="img"
      >
        <img src={asset.url} alt="" draggable={false} className="h-full w-full select-none object-cover" style={framingStyle(fr)} />
        <span className="pointer-events-none absolute inset-0 border-2 border-dashed border-ivory/50" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(
          [
            ["x", "Focus ↔", 0, 1, 0.01],
            ["y", "Focus ↕", 0, 1, 0.01],
            ["zoom", "Zoom", 1, 3, 0.05],
          ] as const
        ).map(([k, label, min, max, step]) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="label">
              {label} · {k === "zoom" ? `${fr.zoom.toFixed(2)}×` : `${Math.round(fr[k] * 100)}%`}
            </span>
            <input type="range" min={min} max={max} step={step} value={fr[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} className="accent-accent" />
          </label>
        ))}
      </div>
      <button className="btn-ghost mt-2 w-full text-xs" onClick={() => set({ x: 0.5, y: 0.5, zoom: 1 })} disabled={fr.x === 0.5 && fr.y === 0.5 && fr.zoom === 1}>
        <RotateCcw size={12} /> Reset framing
      </button>
      <p className="mt-1 text-[11px] text-muted">Applies everywhere: storyboard, published pages, reader and exports. The source image is never altered.</p>
    </section>
  );
}

/** Illustration versions: every take, side-by-side compare, choose the approved one. */
export function TakesPanel({ scene, panel }: { scene: Scene; panel: Panel }) {
  const { updatePanel, setModule, setPanelArt } = useStudio();
  const { jobs, enqueuePanel } = useRenderQueue();
  const [compare, setCompare] = useState<number[]>([]);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const takes = panel.takes;
  const pending = jobs.filter((j) => j.target.kind === "panel" && j.target.panelId === panel.id && j.status === "needs-review");
  return (
    <section aria-labelledby={`tk-${panel.id}`} className="rounded-xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`tk-${panel.id}`} className="label">
          Illustration versions · {takes.length} approved
        </h3>
        <div className="flex gap-1.5">
          <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => fileRef.current?.click()} title="Use your own illustration for this panel (PNG, JPEG or WebP). Stays on this device.">
            <Upload size={12} /> Upload art
          </button>
          <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => enqueuePanel(scene.id, panel.id)} title="Queue another take (new seed, same compiled prompt)">
            <RefreshCw size={12} /> New take
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          aria-label="Upload artwork for this panel"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              setPanelArt(panel.id, await importArtwork(f));
              setUploadMsg(`Assigned “${f.name}” to this panel. It is now the panel art and a version below.`);
            } catch (err) {
              setUploadMsg((err as Error).message);
            }
          }}
        />
      </div>
      {uploadMsg && (
        <p role="status" className="mt-2 text-xs text-gold">
          {uploadMsg}
        </p>
      )}
      {pending.length > 0 && (
        <button className="mt-2 w-full rounded-md bg-gold-fill px-2 py-1 text-left text-xs text-ink" onClick={() => setModule("artdirector")}>
          {pending.length} take{pending.length === 1 ? "" : "s"} waiting for review in the Art Director →
        </button>
      )}
      {takes.length === 0 ? (
        <p className="mt-2 text-xs text-muted">No illustration yet: the panel shows a procedural draft frame. Upload your own art, or render one.</p>
      ) : (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {takes.map((t, i) => {
            const current = panel.art?.url === t.url;
            const cmp = compare.includes(i);
            return (
              <li key={`${t.url.slice(-24)}-${i}`} className={`overflow-hidden rounded border ${current ? "border-accent" : "border-line"}`}>
                <img src={t.url} alt={`Version ${i + 1}`} className="aspect-[4/3] w-full object-cover" />
                <div className="flex gap-0.5 p-1">
                  <button className="rounded p-1 hover:bg-raised disabled:opacity-40" disabled={current} onClick={() => updatePanel(panel.id, { art: t })} aria-label={`Use version ${i + 1}`} title="Use this version">
                    <Check size={11} />
                  </button>
                  <button className={`rounded p-1 hover:bg-raised ${cmp ? "text-gold" : ""}`} aria-pressed={cmp} onClick={() => setCompare((c) => (cmp ? c.filter((x) => x !== i) : [...c.slice(-1), i]))} aria-label={`Compare version ${i + 1}`}>
                    <Columns2 size={11} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {compare.length === 2 && (
        <div className="mt-3 rounded-md border border-line p-2">
          <div className="flex items-center justify-between">
            <p className="label">Compare</p>
            <button className="rounded p-1 hover:bg-raised" onClick={() => setCompare([])} aria-label="Close comparison">
              <X size={12} />
            </button>
          </div>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {compare.map((i) => (
              <figure key={i}>
                <img src={takes[i].url} alt={`Version ${i + 1}`} className="w-full rounded border border-line" />
                <figcaption className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[10px] text-muted">
                  v{i + 1} · seed {takes[i].provenance.seed ?? "—"} <ProvenanceBadge p={takes[i].provenance} />
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
