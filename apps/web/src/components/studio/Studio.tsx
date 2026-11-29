"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, BookLock, BookOpen, Check, Clapperboard, CloudOff, Download, Film, LayoutDashboard, Loader2, Mic, Palette, PenLine, Save, ScanEye, ScrollText, Settings2, Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getProject, saveProject } from "@/lib/db";
import { SAMPLES } from "@/lib/samples";
import { initAutosave, useStudio, type StudioModule } from "@/lib/store";
import { CharacterStudio } from "../characters/CharacterStudio";
import { ArtDirectorModule } from "./ArtDirectorModule";
import { StoryboardStep } from "./StoryboardStep";
import { ComicPublisherModule } from "../publisher/ComicPublisherModule";
import { VoiceStudio } from "./VoiceStudio";
import { MotionStudio } from "./MotionStudio";
import { ExportStudio } from "./ExportStudio";
import { OverviewModule } from "./OverviewModule";
import { InspectorModule } from "./InspectorModule";
import { ProjectSettingsPanel } from "./ProjectSettingsPanel";
import { SceneTimeline } from "./SceneTimeline";
import { ScreenplayModule } from "./ScreenplayModule";
import { BibleModule } from "./BibleModule";

type Nav = { id: StudioModule; label: string; Icon: typeof PenLine };

const NAV: Nav[] = [
  { id: "overview", label: "Overview", Icon: LayoutDashboard },
  { id: "screenplay", label: "Screenplay", Icon: ScrollText },
  { id: "bible", label: "Production Bible", Icon: BookLock },
  { id: "characters", label: "Character Studio", Icon: Sparkles },
  { id: "artdirector", label: "Art Director", Icon: Palette },
  { id: "storyboard", label: "Storyboard", Icon: Clapperboard },
  { id: "comic", label: "Comic Publisher", Icon: BookOpen },
  { id: "inspector", label: "Consistency Inspector", Icon: ScanEye },
  { id: "voice", label: "Voice", Icon: Mic },
  { id: "motion", label: "Motion", Icon: Film },
  { id: "export", label: "Export", Icon: Download },
];

function moduleBody(m: StudioModule) {
  switch (m) {
    case "overview": return <OverviewModule />;
    case "story":
    case "screenplay":
      return <ScreenplayModule />;
    case "bible": return <BibleModule />;
    case "characters": return <CharacterStudio />;
    case "artdirector": return <ArtDirectorModule />;
    case "storyboard": return <StoryboardStep />;
    case "comic": return <ComicPublisherModule />;
    case "inspector": return <InspectorModule />;
    case "voice": return <VoiceStudio />;
    case "motion": return <MotionStudio />;
    case "export": return <ExportStudio />;
  }
}

function SaveIndicator({ status, onSave }: { status: ReturnType<typeof useStudio.getState>["saveStatus"]; onSave(): void }) {
  const text = {
    saved: "Saved to this device",
    saving: "Saving…",
    dirty: "Unsaved changes",
    error: "Save failed",
    unsaved: "Not saved (sample)",
  }[status];
  const Icon = status === "saved" ? Check : status === "saving" ? Loader2 : status === "unsaved" ? CloudOff : Save;
  return (
    <button
      onClick={onSave}
      disabled={status === "saving" || status === "saved"}
      aria-live="polite"
      className={`inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs transition hover:border-gold ${status === "error" ? "text-accent" : status === "saved" ? "text-muted" : "text-fg"}`}
      title={status === "unsaved" ? "Saves on the first save create your own copy" : status === "dirty" ? "Save now (autosave is on)" : text}
    >
      <Icon size={13} className={status === "saving" ? "animate-spin" : ""} />
      {text}
    </button>
  );
}

export function Studio() {
  const router = useRouter();
  const sp = useSearchParams();
  const { module, setModule, screenplay, saveStatus, save, loadRecord, loadSample, projectId } = useStudio();
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const panels = screenplay.scenes.reduce((n, s) => n + s.panels.length, 0);
  const autosaveSub = useRef<ReturnType<typeof initAutosave> | null>(null);

  useEffect(() => {
    if (!autosaveSub.current) autosaveSub.current = initAutosave();
    return () => {
      autosaveSub.current?.();
      autosaveSub.current = null;
    };
  }, []);

  useEffect(() => {
    const id = sp.get("p");
    const sampleId = sp.get("sample");
    let stopped = false;
    (async () => {
      // Deep link (e.g. /studio?sample=sample-last-lighthouse): copy the sample into the library, like the
      // Dashboard's "Copy to library & open", then open that private copy.
      if (!id && sampleId) {
        const s = SAMPLES.find((x) => x.id === sampleId);
        if (s) {
          const rec = s.build();
          await saveProject(rec);
          if (!stopped) router.replace(`/studio?p=${encodeURIComponent(rec.id)}`);
          return;
        }
      }
      if (!id) {
        if (projectId !== null) loadSample();
        setReady(true);
        return;
      }
      if (projectId === id) {
        setReady(true);
        return;
      }
      const rec = await getProject(id);
      if (stopped) return;
      if (rec) {
        loadRecord(rec);
        setReady(true);
      } else {
        router.replace("/dashboard?missing=" + encodeURIComponent(id));
      }
    })();
    return () => {
      stopped = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  if (!ready) {
    return (
      <div className="container-cine py-16 text-center text-sm text-muted">
        <Loader2 size={18} className="mx-auto mb-2 animate-spin text-gold" />
        Opening project…
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100svh-4rem)] flex-col">
      {/* Workspace header */}
      <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2 sm:px-4">
        <Link href="/dashboard" className="btn-ghost min-h-8 px-2 py-1 text-xs" aria-label="Back to dashboard">
          <ArrowLeft size={13} /> <span className="hidden sm:inline">Dashboard</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg leading-tight sm:text-xl">{screenplay.title}</p>
          <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            {screenplay.scenes.length} scenes · {panels} panels · {screenplay.style.name}
          </p>
        </div>
        <SaveIndicator status={saveStatus} onSave={() => save().catch(() => {})} />
        <button className="btn-ghost min-h-9 px-3" onClick={() => setSettingsOpen((v) => !v)} aria-expanded={settingsOpen} aria-controls="proj-settings" aria-label="Project settings">
          <Settings2 size={14} /> <span className="hidden sm:inline">Project</span>
        </button>
      </div>

      {settingsOpen && (
        <div id="proj-settings" className="border-b border-line bg-surface px-3 py-3 sm:px-4">
          <ProjectSettingsPanel onClose={() => setSettingsOpen(false)} />
        </div>
      )}

      {/* Main body: rail + canvas */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-clip lg:flex-row">
        {/* Desktop rail */}
        <nav aria-label="Workspace modules" className="hidden shrink-0 border-r border-line bg-canvas p-2 lg:flex lg:w-16 lg:flex-col lg:gap-1">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setModule(n.id)}
              aria-current={module === n.id ? "page" : undefined}
              aria-label={n.label}
              title={n.label}
              className={`group relative flex h-12 items-center justify-center rounded-md transition ${module === n.id ? "bg-raised text-gold" : "text-muted hover:bg-raised hover:text-fg"}`}
            >
              <n.Icon size={18} />
              <span className="pointer-events-none absolute left-full z-20 ml-2 hidden whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-xs shadow-lg group-hover:block">
                {n.label}
              </span>
            </button>
          ))}
        </nav>

        {/* Mobile top tab bar */}
        <nav aria-label="Workspace modules" className="no-print min-w-0 overflow-x-auto border-b border-line lg:hidden">
          <ol className="flex min-w-max gap-0.5 px-2 py-1.5">
            {NAV.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => setModule(n.id)}
                  aria-current={module === n.id ? "page" : undefined}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition ${module === n.id ? "bg-accent text-ivory" : "text-muted hover:bg-raised hover:text-fg"}`}
                >
                  <n.Icon size={13} /> {n.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {/* Canvas */}
        <section className="flex min-w-0 flex-1 flex-col" aria-live="polite">
          <div className="flex-1 px-3 py-4 sm:px-6 sm:py-6">{moduleBody(module)}</div>
          <SceneTimeline />
        </section>
      </div>
    </div>
  );
}
