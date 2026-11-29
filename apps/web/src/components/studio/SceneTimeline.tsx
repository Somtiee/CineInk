"use client";
import { useStudio } from "@/lib/store";

/** Thin bottom timeline: scenes/panels at a glance; clicking jumps into the Storyboard. */
export function SceneTimeline() {
  const { screenplay, selectedPanelId, selectPanel, setModule, module } = useStudio();
  if (module === "export" || module === "voice" || module === "comic") return null;
  const panelCount = screenplay.scenes.reduce((n, s) => n + s.panels.length, 0);

  return (
    <div className="no-print border-t border-line bg-canvas/80 backdrop-blur">
      <div className="flex items-center gap-3 overflow-x-auto px-3 py-2 sm:px-4" role="group" aria-label="Scenes and panels">
        <p className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
          {screenplay.scenes.length} scenes · {panelCount} panels
        </p>
        <ul className="flex min-w-0 shrink-0 items-stretch gap-3">
          {screenplay.scenes.map((s) => (
            <li key={s.id} className="shrink-0">
              <p className="mb-1 font-mono text-[10px] text-gold">S{String(s.index + 1).padStart(2, "0")}</p>
              <ol className="flex gap-0.5">
                {s.panels.map((p) => (
                  <li key={p.id}>
                    <button
                      onClick={() => {
                        selectPanel(p.id);
                        if (module !== "storyboard") setModule("storyboard");
                      }}
                      aria-label={`Scene ${s.index + 1} panel ${p.index + 1}`}
                      aria-current={selectedPanelId === p.id ? "true" : undefined}
                      title={`${p.shot} · ${p.camera} · ${p.durationSec}s`}
                      className={`h-6 w-3 rounded-sm transition ${selectedPanelId === p.id ? "bg-gold" : p.art ? "bg-sage" : "bg-raised hover:bg-line"}`}
                    />
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex shrink-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-raised" /> empty</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-sage" /> art</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-gold" /> selected</span>
        </div>
      </div>
    </div>
  );
}
