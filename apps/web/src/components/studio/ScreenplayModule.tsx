"use client";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCheck,
  CircleAlert,
  Clapperboard,
  PenLine,
  PlayCircle,
  Plus,
  ScrollText,
  Trash2,
  Undo2,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ScreenplaySchema, type DialogueLine } from "@/lib/contracts";
import { useStudio } from "@/lib/store";
import { StoryInputForm } from "./StoryInputForm";

/** Per-scene reorder, inline dialogue edit, scene approval, screenplay-wide validation. */
export function ScreenplayModule() {
  const {
    screenplay: sp,
    moveScene,
    updateScene,
    setSceneApproval,
    setAllScenesApproval,
    updatePanel,
    rebuildBible,
  } = useStudio();
  const [tab, setTab] = useState<"scenes" | "manuscript">("scenes");

  const validation = useMemo(() => {
    const r = ScreenplaySchema.safeParse(sp);
    if (r.success) return { ok: true, issues: [] as string[], approved: sp.scenes.every((s) => s.approved) };
    return { ok: false, issues: r.error.issues.map((i) => `${i.path.join(".") || "screenplay"}: ${i.message}`), approved: false };
  }, [sp]);

  const totalApproved = sp.scenes.filter((s) => s.approved).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow flex items-center gap-2"><ScrollText size={13} /> Screenplay</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl">Direct the story</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            Edit the manuscript or walk through each scene. The Story Director turns prose into a structured screenplay —
            scene by scene, with shot, camera, lighting, continuity and dialogue — that you can approve for production.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn-ghost" onClick={rebuildBible} title="Re-derive the Production Bible from the current screenplay">
            <Wand2 size={13} /> Refresh Bible
          </button>
          <button className="btn-primary" disabled={!validation.ok} onClick={() => setAllScenesApproval(true)}>
            <CheckCheck size={14} /> Approve all scenes
          </button>
        </div>
      </header>

      <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-xs">
        {validation.ok ? (
          <span className="flex items-center gap-2 text-sage">
            <Check size={14} /> Validated · {totalApproved}/{sp.scenes.length} scenes approved
          </span>
        ) : (
          <span className="flex items-center gap-2 text-accent">
            <CircleAlert size={14} /> {validation.issues.slice(0, 2).join(" · ")}
            {validation.issues.length > 2 ? ` · (+${validation.issues.length - 2} more)` : ""}
          </span>
        )}
      </div>

      <div role="tablist" aria-label="Screenplay view" className="flex gap-1 border-b border-line">
        <button
          role="tab"
          aria-selected={tab === "scenes"}
          onClick={() => setTab("scenes")}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === "scenes" ? "border-gold text-fg" : "border-transparent text-muted hover:text-fg"}`}
        >
          Scenes
        </button>
        <button
          role="tab"
          aria-selected={tab === "manuscript"}
          onClick={() => setTab("manuscript")}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === "manuscript" ? "border-gold text-fg" : "border-transparent text-muted hover:text-fg"}`}
        >
          Manuscript & inputs
        </button>
      </div>

      {tab === "manuscript" ? (
        <StoryInputForm />
      ) : (
        <ol className="flex flex-col gap-4">
          {sp.scenes.map((scene) => (
            <li key={scene.id} className="card overflow-hidden">
              <header className="grid gap-2 border-b border-line px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                <span className="font-mono text-xs text-gold">S{String(scene.index + 1).padStart(2, "0")}</span>
                <div className="min-w-0">
                  <input
                    aria-label={`Scene ${scene.index + 1} title`}
                    value={scene.title}
                    onChange={(e) => updateScene(scene.id, { title: e.target.value })}
                    className="w-full bg-transparent font-display text-xl leading-tight focus:outline-none"
                  />
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                    {scene.timeOfDay} · {scene.mood} · {scene.panels.length} panels · ~{scene.estimatedDurationSec.toFixed(1)}s
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <button
                    className="btn-ghost px-2"
                    aria-label={`Move scene ${scene.index + 1} up`}
                    disabled={scene.index === 0}
                    onClick={() => moveScene(scene.id, -1)}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    className="btn-ghost px-2"
                    aria-label={`Move scene ${scene.index + 1} down`}
                    disabled={scene.index === sp.scenes.length - 1}
                    onClick={() => moveScene(scene.id, 1)}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-fg">
                    <input
                      type="checkbox"
                      className="accent-gold"
                      checked={scene.approved}
                      onChange={(e) => setSceneApproval(scene.id, e.target.checked)}
                      aria-label={`Approve scene ${scene.index + 1}`}
                    />
                    {scene.approved ? <span className="text-sage">Approved</span> : "Approve"}
                  </label>
                </div>
              </header>

              <div className="grid gap-4 border-b border-line p-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="label">Location</span>
                  <input className="field" value={scene.location} onChange={(e) => updateScene(scene.id, { location: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="label">Time of day</span>
                  <select
                    className="field"
                    value={scene.timeOfDay}
                    onChange={(e) => updateScene(scene.id, { timeOfDay: e.target.value as typeof scene.timeOfDay })}
                  >
                    {["dawn", "day", "dusk", "night"].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="label">Summary</span>
                  <textarea
                    className="field min-h-16"
                    value={scene.summary}
                    onChange={(e) => updateScene(scene.id, { summary: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="label">Environment · tells the Art Director what the place looks like</span>
                  <textarea
                    className="field min-h-14"
                    value={scene.environment}
                    onChange={(e) => updateScene(scene.id, { environment: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="label">Lighting</span>
                  <input
                    className="field"
                    value={scene.lighting}
                    onChange={(e) => updateScene(scene.id, { lighting: e.target.value })}
                  />
                </label>
                {scene.palette.length > 0 && (
                  <div className="sm:col-span-2">
                    <p className="label">Scene palette</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {scene.palette.map((h, i) => (
                        <span key={`${scene.id}-p-${i}`} className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
                          <span className="h-5 w-5 rounded border border-line" style={{ background: h }} />
                          {h}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {scene.continuity.length > 0 && (
                  <div className="sm:col-span-2">
                    <p className="label">Continuity</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">
                      {scene.continuity.map((c, i) => (
                        <li key={`${scene.id}-c-${i}`}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex flex-col divide-y divide-line">
                {scene.panels.map((panel) => (
                  <div key={panel.id} className="grid gap-3 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <span className="font-mono text-[10px] text-muted">
                      S{scene.index + 1} · P{panel.index + 1}
                    </span>
                    <div className="min-w-0">
                      <input
                        className="field"
                        value={panel.action}
                        onChange={(e) => updatePanel(panel.id, { action: e.target.value })}
                        aria-label={`Scene ${scene.index + 1} panel ${panel.index + 1} action`}
                      />
                      {panel.dialogue.length > 0 && (
                        <ul className="mt-2 grid gap-2">
                          {panel.dialogue.map((d, i) => (
                            <LineRow
                              key={`${panel.id}-d-${i}`}
                              line={d}
                              characters={sp.characters}
                              onChange={(patch) =>
                                updatePanel(panel.id, {
                                  dialogue: panel.dialogue.map((x, k) => (k === i ? { ...x, ...patch } : x)),
                                })
                              }
                              onRemove={() =>
                                updatePanel(panel.id, { dialogue: panel.dialogue.filter((_, k) => k !== i) })
                              }
                            />
                          ))}
                        </ul>
                      )}
                      <button
                        className="btn-ghost mt-2 text-xs"
                        onClick={() =>
                          updatePanel(panel.id, {
                            dialogue: [
                              ...panel.dialogue,
                              {
                                characterId: panel.characterIds[0] ?? null,
                                text: "…",
                                kind: panel.characterIds[0] ? "speech" : "caption",
                              },
                            ],
                          })
                        }
                      >
                        <Plus size={12} /> Add line
                      </button>
                    </div>
                    <div className="flex flex-col items-end gap-1 text-[10px] font-mono text-muted">
                      <span>{panel.shot}</span>
                      <span>{panel.camera}</span>
                      <span>{panel.durationSec}s</span>
                    </div>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
      <nav aria-label="Next steps" className="flex flex-wrap gap-2 border-t border-line pt-4 text-sm">
        <Link href="#" className="btn-ghost" onClick={(e) => { e.preventDefault(); useStudio.getState().setModule("bible"); }}>
          <ScrollText size={13} /> Production Bible
        </Link>
        <Link href="#" className="btn-ghost" onClick={(e) => { e.preventDefault(); useStudio.getState().setModule("storyboard"); }}>
          <Clapperboard size={13} /> Open Storyboard
        </Link>
        <Link href="#" className="btn-ghost" onClick={(e) => { e.preventDefault(); useStudio.getState().setModule("motion"); }}>
          <PlayCircle size={13} /> Preview motion
        </Link>
        <button className="btn-ghost ml-auto" onClick={() => setAllScenesApproval(false)}>
          <Undo2 size={13} /> Reset approvals
        </button>
      </nav>
    </div>
  );
}

function LineRow({
  line,
  characters,
  onChange,
  onRemove,
}: {
  line: DialogueLine;
  characters: { id: string; name: string }[];
  onChange(p: Partial<DialogueLine>): void;
  onRemove(): void;
}) {
  const speaker = line.kind === "caption" ? "__caption" : line.characterId ?? "__caption";
  return (
    <li className="flex flex-wrap items-center gap-2 sm:grid sm:grid-cols-[110px_auto_minmax(0,1fr)_auto]">
      <select
        aria-label="Speaker"
        className="field px-2 py-1"
        value={speaker}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "__caption") onChange({ characterId: null, kind: "caption" });
          else onChange({ characterId: v, kind: line.kind === "caption" ? "speech" : line.kind });
        }}
      >
        <option value="__caption">Caption</option>
        {characters.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Kind"
        className="field px-2 py-1"
        value={line.kind}
        onChange={(e) => onChange({ kind: e.target.value as DialogueLine["kind"] })}
      >
        {["speech", "thought", "caption", "sfx"].map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <input
        aria-label="Line text"
        className="field"
        value={line.text}
        onChange={(e) => onChange({ text: e.target.value })}
      />
      <button className="btn-ghost px-2" aria-label="Remove line" onClick={onRemove}>
        <Trash2 size={13} />
      </button>
    </li>
  );
}

/** Ignored (dead-strip): symbols used in the footer links above. */
const _unusedIcons = { PenLine };
void _unusedIcons;
