"use client";
/**
 * Storyboard board (Prompt 6): scenes and panels reorder by drag-and-drop
 * (mouse, touch and keyboard via dnd-kit) AND by explicit move buttons — the
 * buttons are the accessible alternative, not an afterthought.
 */
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, GripVertical, ImagePlus, Loader2 } from "lucide-react";
import type { Panel, Scene } from "@/lib/contracts";
import { useRenderQueue } from "@/lib/renderQueue";
import { useStudio } from "@/lib/store";
import { PanelArt } from "../PanelArt";

function useBoardSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}

function PanelCard({ scene, panel }: { scene: Scene; panel: Panel }) {
  const { screenplay, selectedPanelId, selectPanel, reorderPanel } = useStudio();
  const jobs = useRenderQueue((s) => s.jobs);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: panel.id });
  const active = jobs.filter((j) => j.target.kind === "panel" && j.target.panelId === panel.id && (j.status === "queued" || j.status === "running")).length;
  const review = jobs.filter((j) => j.target.kind === "panel" && j.target.panelId === panel.id && j.status === "needs-review").length;
  const selected = selectedPanelId === panel.id;
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`relative ${isDragging ? "z-10 opacity-80" : ""}`}>
      <div className={`overflow-hidden rounded-lg border-2 transition ${selected ? "border-accent" : "border-transparent hover:border-line"}`}>
        <button onClick={() => selectPanel(panel.id)} aria-pressed={selected} aria-label={`Select scene ${scene.index + 1} panel ${panel.index + 1}, ${panel.shot}`} className="block w-full text-left">
          <PanelArt scene={scene} panel={panel} cast={screenplay.characters} compact showBadge={false} className="aspect-[16/10]" />
        </button>
        <div className="flex items-center gap-1 bg-raised px-1.5 py-1 text-[11px] text-muted">
          <button
            ref={setActivatorNodeRef}
            {...listeners}
            {...attributes}
            aria-label={`Drag to reorder panel ${panel.index + 1}. Press space to pick up, arrows to move, space to drop.`}
            className="cursor-grab rounded p-0.5 hover:bg-line active:cursor-grabbing"
          >
            <GripVertical size={13} />
          </button>
          <span className="min-w-0 flex-1 truncate">
            P{panel.index + 1} · {panel.shot} · {panel.durationSec}s
          </span>
          {active > 0 && <Loader2 size={11} className="animate-spin text-gold" aria-label="rendering" />}
          {review > 0 && <span className="rounded bg-gold-fill px-1 text-[9px] font-semibold text-ink">{review} to review</span>}
          <button className="rounded p-0.5 hover:bg-line disabled:opacity-30" aria-label={`Move panel ${panel.index + 1} earlier`} disabled={panel.index === 0} onClick={() => reorderPanel(scene.id, panel.index, panel.index - 1)}>
            <ArrowLeft size={12} />
          </button>
          <button className="rounded p-0.5 hover:bg-line disabled:opacity-30" aria-label={`Move panel ${panel.index + 1} later`} disabled={panel.index === scene.panels.length - 1} onClick={() => reorderPanel(scene.id, panel.index, panel.index + 1)}>
            <ArrowRight size={12} />
          </button>
        </div>
      </div>
    </li>
  );
}

function SceneBlock({ scene, count }: { scene: Scene; count: number }) {
  const { reorderPanel, reorderScene, updateScene, settings } = useStudio();
  const { enqueuePanel } = useRenderQueue();
  const sensors = useBoardSensors();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: scene.id });

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = scene.panels.findIndex((p) => p.id === e.active.id);
    const to = scene.panels.findIndex((p) => p.id === e.over!.id);
    if (from >= 0 && to >= 0) reorderPanel(scene.id, from, to);
  }

  return (
    <section ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} aria-labelledby={`${scene.id}-h`} className={`rounded-xl border border-line p-3 ${isDragging ? "z-10 bg-surface shadow-xl" : ""}`}>
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <button ref={setActivatorNodeRef} {...listeners} {...attributes} aria-label={`Drag to reorder scene ${scene.index + 1}`} className="cursor-grab rounded p-1 text-muted hover:bg-raised active:cursor-grabbing">
          <GripVertical size={15} />
        </button>
        <h2 id={`${scene.id}-h`} className="font-display text-lg">
          {scene.index + 1}. {scene.title}
        </h2>
        <span className="text-xs text-muted">
          {scene.timeOfDay} · {scene.mood} · ~{scene.panels.reduce((n, p) => n + p.durationSec, 0).toFixed(1)}s
        </span>
        <span className="ml-auto flex items-center gap-1">
          <button className="btn-ghost min-h-8 px-2 text-xs" aria-label={`Move scene ${scene.index + 1} up`} disabled={scene.index === 0} onClick={() => reorderScene(scene.index, scene.index - 1)}>
            <ArrowUp size={12} />
          </button>
          <button className="btn-ghost min-h-8 px-2 text-xs" aria-label={`Move scene ${scene.index + 1} down`} disabled={scene.index === count - 1} onClick={() => reorderScene(scene.index, scene.index + 1)}>
            <ArrowDown size={12} />
          </button>
          <button
            className="btn-ghost min-h-8 px-3 text-xs"
            onClick={() => scene.panels.forEach((p) => enqueuePanel(scene.id, p.id))}
            title={scene.approved ? `Queue one ${settings.styleId} take for every panel` : "Scene not approved — renders are allowed but flagged"}
          >
            <ImagePlus size={12} /> Render scene
          </button>
        </span>
      </header>
      <label className="mb-3 block">
        <span className="sr-only">Scene {scene.index + 1} description</span>
        <textarea className="field min-h-12 text-xs" value={scene.summary} onChange={(e) => updateScene(scene.id, { summary: e.target.value })} aria-label={`Scene ${scene.index + 1} description`} />
      </label>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={scene.panels.map((p) => p.id)} strategy={rectSortingStrategy}>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {scene.panels.map((p) => (
              <PanelCard key={p.id} scene={scene} panel={p} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </section>
  );
}

export function StoryboardBoard() {
  const { screenplay, reorderScene } = useStudio();
  const sensors = useBoardSensors();
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = screenplay.scenes.findIndex((s) => s.id === e.active.id);
    const to = screenplay.scenes.findIndex((s) => s.id === e.over!.id);
    if (from >= 0 && to >= 0) reorderScene(from, to);
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={screenplay.scenes.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-4">
          {screenplay.scenes.map((s) => (
            <SceneBlock key={s.id} scene={s} count={screenplay.scenes.length} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
